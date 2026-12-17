import { createKernel, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { financeModule } from "./manifest";
import { accountBalances, budgetStatus, createFinanceService, formatMoney, monthSummary, obligationState, parseAmount, savingsBalance } from "./service";

vi.mock("./FinancePage", () => ({ FinancePage: () => null, FINANCE_TABS: [{ value: "overview", label: "x" }] }));

const make = async () => {
  const kernel = await createKernel({ modules: [financeModule], dbName: `fin-${Math.random()}` });
  return { kernel, s: createFinanceService(kernel.context("finance")) };
};
const DA = (n: number) => n * 100; // whole dinars → minor units

describe("amounts", () => {
  it("parses what people type, exactly, into centimes", () => {
    expect(parseAmount("1500")).toBe(150000);
    expect(parseAmount("1500.5")).toBe(150050);
    expect(parseAmount("1500,50")).toBe(150050);
    expect(parseAmount("12,500")).toBe(1250000); // a thousands comma
    expect(parseAmount("1 250 000")).toBe(125000000);
    expect(parseAmount("١٥٠٠٫٢٥")).toBe(150025);
    expect(parseAmount("0.1")).toBe(10);
    for (const bad of ["", "abc", "1.234", "1..2", "--5"]) expect(parseAmount(bad)).toBeNull();
    // no float drift: 0.1 + 0.2 in centimes is exactly 30
    expect(parseAmount("0.1")! + parseAmount("0.2")!).toBe(30);
  });
  it("formats with Latin digits and the chosen currency", () => {
    expect(formatMoney(150000, "DZD")).toMatch(/1[,.\u066c\s\u00a0\u202f]?500/);
    expect(formatMoney(150050, "DZD")).toMatch(/50/);
    expect(formatMoney(-500, "DZD")).toMatch(/[-−]/);
    expect(formatMoney(500, "DZD", { sign: true })).toMatch(/\+/);
    expect(formatMoney(0, "DZD", { sign: true })).not.toMatch(/[+\-−]/);
    expect(formatMoney(100, "EUR")).toMatch(/€/);
  });
});

describe("finance service (ADR-0019)", () => {
  it("balances: opening + income − expense; transfers move money without being income or spending", async () => {
    const { s } = await make();
    const cash = await s.saveAccount({ name: "النقد", kind: "cash", opening: DA(10000) });
    const bank = await s.saveAccount({ name: "CCP", kind: "bank", opening: DA(50000) });
    const food = await s.saveCategory({ name: "الطعام", kind: "expense" });
    const salary = await s.saveCategory({ name: "الراتب", kind: "income" });
    await s.record({ kind: "income", amount: DA(60000), accountId: bank.id, categoryId: salary.id, date: "2026-12-01" });
    await s.record({ kind: "expense", amount: DA(2500), accountId: cash.id, categoryId: food.id, date: "2026-12-03" });
    await s.record({ kind: "transfer", amount: DA(20000), accountId: bank.id, toAccountId: cash.id, date: "2026-12-05" });
    const txs = await s.listTransactions();
    const bal = accountBalances(await s.listAccounts(), txs);
    expect(bal.get(cash.id)).toBe(DA(10000 - 2500 + 20000));
    expect(bal.get(bank.id)).toBe(DA(50000 + 60000 - 20000));
    // the total is not changed by the transfer
    expect([...bal.values()].reduce((a, b) => a + b, 0)).toBe(DA(60000 + 60000 - 2500));
    const m = monthSummary(txs, "2026-12");
    expect(m).toMatchObject({ income: DA(60000), expense: DA(2500), net: DA(57500) });
    expect(m.byCategory).toEqual([{ categoryId: food.id, amount: DA(2500), share: 1 }]);
    expect(monthSummary(txs, "2026-11").income).toBe(0);
  });

  it("validation: positive amounts, live accounts, matching category kind, two different accounts", async () => {
    const { s } = await make();
    const a = await s.saveAccount({ name: "أ", kind: "cash" });
    const inc = await s.saveCategory({ name: "منح", kind: "income" });
    await expect(s.record({ kind: "expense", amount: 0, accountId: a.id })).rejects.toThrow();
    await expect(s.record({ kind: "expense", amount: -5, accountId: a.id })).rejects.toThrow();
    await expect(s.record({ kind: "expense", amount: 100, accountId: "nope" })).rejects.toThrow();
    await expect(s.record({ kind: "expense", amount: 100, accountId: a.id, categoryId: inc.id })).rejects.toThrow(/مصروف/);
    await expect(s.record({ kind: "transfer", amount: 100, accountId: a.id, toAccountId: a.id })).rejects.toThrow();
    await expect(s.record({ kind: "income", amount: 100, accountId: a.id, date: "2026-13-01" })).rejects.toThrow();
    await expect(s.record({ kind: "income", amount: 100, accountId: a.id, date: "2026-02-30" })).rejects.toThrow();
    await expect(s.saveCategory({ name: "منح", kind: "income" })).rejects.toThrow(/موجود/);
  });

  it("budgets: actual spending per category against the month's budget; copy to the next month", async () => {
    const { s } = await make();
    const a = await s.saveAccount({ name: "أ", kind: "cash", opening: DA(100000) });
    const food = await s.saveCategory({ name: "الطعام", kind: "expense" });
    const fun = await s.saveCategory({ name: "الترفيه", kind: "expense" });
    const inc = await s.saveCategory({ name: "الراتب", kind: "income" });
    await s.setBudget("2026-12", food.id, DA(30000));
    await s.setBudget("2026-12", fun.id, DA(5000));
    await expect(s.setBudget("2026-12", inc.id, DA(100))).rejects.toThrow();
    await s.record({ kind: "expense", amount: DA(12000), accountId: a.id, categoryId: food.id, date: "2026-12-02" });
    await s.record({ kind: "expense", amount: DA(7000), accountId: a.id, categoryId: fun.id, date: "2026-12-10" });
    await s.record({ kind: "expense", amount: DA(9999), accountId: a.id, categoryId: food.id, date: "2026-11-30" }); // other month
    let st = budgetStatus(await s.budgets.list(), await s.listTransactions(), "2026-12");
    expect(st).toMatchObject({ planned: DA(35000), spent: DA(19000), over: 1 });
    expect(st.rows.find((r) => r.categoryId === food.id)).toMatchObject({ spent: DA(12000), remaining: DA(18000), percent: 40, over: false });
    expect(st.rows.find((r) => r.categoryId === fun.id)).toMatchObject({ remaining: DA(-2000), over: true });
    expect(await s.copyBudgets("2026-12", "2027-01")).toBe(2);
    expect(await s.copyBudgets("2026-12", "2027-01")).toBe(0);
    await s.setBudget("2026-12", fun.id, 0);
    st = budgetStatus(await s.budgets.list(), await s.listTransactions(), "2026-12");
    expect(st.rows).toHaveLength(1);
  });

  it("savings: deposits leave the account but are not spending; a withdrawal cannot exceed what is saved", async () => {
    const { s } = await make();
    const bank = await s.saveAccount({ name: "بنك", kind: "bank", opening: DA(100000) });
    const pot = await s.saveSavings({ name: "الطوارئ", target: DA(300000) });
    await s.moveSavings({ savingsId: pot.id, action: "deposit", amount: DA(40000), accountId: bank.id, date: "2026-12-01" });
    await s.moveSavings({ savingsId: pot.id, action: "deposit", amount: DA(5000), date: "2026-12-02" }); // money kept outside the accounts
    await s.moveSavings({ savingsId: pot.id, action: "withdraw", amount: DA(10000), accountId: bank.id, date: "2026-12-03" });
    await expect(s.moveSavings({ savingsId: pot.id, action: "withdraw", amount: DA(999999) })).rejects.toThrow(/أكبر/);
    const txs = await s.listTransactions();
    expect(savingsBalance(pot.id, txs)).toBe(DA(35000));
    expect(accountBalances(await s.listAccounts(), txs).get(bank.id)).toBe(DA(100000 - 40000 + 10000));
    expect(monthSummary(txs, "2026-12")).toMatchObject({ income: 0, expense: 0 });
    expect(await s.savingsProgress(pot.id)).toMatchObject({ saved: DA(35000), percent: 12 });
    await expect(s.removeSavings(pot.id)).rejects.toThrow();
  });

  it("obligations: lent/borrowed, partial and full repayment, overdue, money moves without income/expense", async () => {
    const { s } = await make();
    const cash = await s.saveAccount({ name: "نقد", kind: "cash", opening: DA(20000) });
    const lent = await s.saveObligation({ direction: "lent", party: "أحمد", amount: DA(8000), date: "2026-12-01", dueDate: "2026-12-10", accountId: cash.id });
    const owe = await s.saveObligation({ direction: "borrowed", party: "خالد", amount: DA(3000), date: "2026-12-01" });
    await expect(s.saveObligation({ direction: "lent", party: "x", amount: DA(1), date: "2026-12-05", dueDate: "2026-12-01" })).rejects.toThrow();
    let txs = await s.listTransactions();
    expect(accountBalances(await s.listAccounts(), txs).get(cash.id)).toBe(DA(12000));
    expect(obligationState(lent, txs, "2026-12-15")).toMatchObject({ paid: 0, remaining: DA(8000), overdue: true, settled: false });
    await s.payObligation({ obligationId: lent.id, amount: DA(5000), accountId: cash.id, date: "2026-12-16" });
    await expect(s.payObligation({ obligationId: lent.id, amount: DA(4000) })).rejects.toThrow(/المتبقي/);
    await s.payObligation({ obligationId: lent.id, amount: DA(3000), accountId: cash.id, date: "2026-12-17" });
    await s.payObligation({ obligationId: owe.id, amount: DA(1000), accountId: cash.id, date: "2026-12-17" });
    txs = await s.listTransactions();
    expect(obligationState((await s.obligations.get(lent.id))!, txs, "2026-12-20")).toMatchObject({ settled: true, remaining: 0, overdue: false });
    expect(obligationState((await s.obligations.get(owe.id))!, txs, "2026-12-20")).toMatchObject({ paid: DA(1000), remaining: DA(2000), partial: true });
    expect(accountBalances(await s.listAccounts(), txs).get(cash.id)).toBe(DA(20000 - 8000 + 5000 + 3000 - 1000));
    expect(monthSummary(txs, "2026-12")).toMatchObject({ income: 0, expense: 0 });
    await s.setObligationClosed(owe.id, true);
    expect(obligationState((await s.obligations.get(owe.id))!, txs, "2026-12-20").settled).toBe(true);
    // removing an obligation removes its movements: the account is as before it
    await s.removeObligation(lent.id);
    expect(accountBalances(await s.listAccounts(), await s.listTransactions()).get(cash.id)).toBe(DA(20000 - 1000));
  });

  it("accounts and categories in use are archived, not deleted; defaults never duplicate", async () => {
    const { s } = await make();
    const a = await s.saveAccount({ name: "أ", kind: "cash" });
    const b = await s.saveAccount({ name: "ب", kind: "wallet" });
    await s.addDefaultCategories();
    await s.addDefaultCategories();
    const cats = await s.listCategories();
    expect(cats.length).toBe(new Set(cats.map((c) => `${c.kind}:${c.name}`)).size);
    const food = cats.find((c) => c.name === "الطعام")!;
    await s.record({ kind: "expense", amount: 100, accountId: a.id, categoryId: food.id });
    expect(await s.removeAccount(a.id)).toBe("archived");
    expect(await s.removeAccount(b.id)).toBe("removed");
    expect(await s.removeCategory(food.id)).toBe("archived");
    await expect(s.saveCategory({ id: food.id, name: "الطعام", kind: "income" })).rejects.toThrow();
  });

  it("settings: DZD by default, the money area; currency validated; agenda, metrics, backup", async () => {
    const { s, kernel } = await make();
    expect(await s.getSettings()).toMatchObject({ currency: "DZD", areaId: "money" });
    await expect(s.saveSettings({ currency: "dinar" })).rejects.toThrow();
    await s.saveSettings({ currency: "EUR" });
    expect((await s.getSettings()).currency).toBe("EUR");
    const a = await s.saveAccount({ name: "أ", kind: "cash", opening: DA(1000) });
    await s.saveObligation({ direction: "borrowed", party: "سمير", amount: DA(500), date: "2026-12-01", dueDate: "2026-12-20" });
    const agenda = await kernel.agenda("2026-12-19", "2026-12-21");
    expect(agenda.find((x) => x.key.startsWith("obligation:"))).toMatchObject({ date: "2026-12-20", done: false });
    await s.record({ kind: "income", amount: DA(300), accountId: a.id, date: "2026-12-05" });
    await s.record({ kind: "transfer", amount: DA(100), accountId: a.id, toAccountId: (await s.saveAccount({ name: "ب", kind: "bank" })).id, date: "2026-12-05" });
    const { metrics } = await kernel.metrics("2026-12-01", "2026-12-31");
    expect(metrics.find((m) => m.id === "finance-income")?.value).toBe(300);
    expect(metrics.find((m) => m.id === "finance-expense")?.value).toBe(0);
    const fresh = await make();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(accountBalances(await fresh.s.listAccounts(), await fresh.s.listTransactions()).get(a.id)).toBe(DA(1200));
  });
});
