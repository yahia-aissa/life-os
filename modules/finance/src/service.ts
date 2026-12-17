import { localDate, type ModuleContext } from "@life-os/kernel";
import { MONEY_AREA, type Account, type AccountKind, type Budget, type Category, type CategoryKind, type FinanceSettings, type Minor, type Obligation, type ObligationDirection, type Savings, type Transaction, type TxKind } from "./types";

/** A real calendar day "YYYY-MM-DD" (rejects 2026-13-01, 2026-02-30…). */
const isDay = (d: unknown): d is string => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};
const isMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const KINDS: AccountKind[] = ["cash", "bank", "wallet"];
export const DEFAULT_SETTINGS: Omit<FinanceSettings, "id"> = { currency: "DZD", areaId: MONEY_AREA };

/* --------------------------------- money --------------------------------- */
const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
/**
 * "1 500,50", "1500.5", "١٥٠٠" → minor units (150050). Two decimals at most.
 * Returns null for anything that is not a number.
 */
export function parseAmount(input: string | number): Minor | null {
  let s = String(input).trim().replace(ARABIC_DIGITS, (d) => String(Math.max("٠١٢٣٤٥٦٧٨٩".indexOf(d), "۰۱۲۳۴۵۶۷۸۹".indexOf(d))));
  s = s.replace(/[\s\u00a0\u202f]/g, "").replace(/٫/g, ".").replace(/٬/g, "");
  // one comma and no dot: a decimal comma ("1500,50"); otherwise commas group thousands
  if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const [int, frac = ""] = s.replace("-", "").split(".");
  const v = Number(int) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(v)) return null;
  return s.startsWith("-") ? -v : v;
}
export const toMajor = (m: Minor) => m / 100;

const formats = new Map<string, Intl.NumberFormat>();
/**
 * "12,500 د.ج.", Latin digits; decimals only when there are centimes. The sign
 * comes from Intl, with the direction marks that keep it next to the digits in RTL.
 */
export function formatMoney(m: Minor, currency: string, opts: { sign?: boolean } = {}): string {
  const cents = m % 100 !== 0;
  const key = `${currency}|${cents}|${!!opts.sign}`;
  let f = formats.get(key);
  if (!f) {
    const base = { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2, signDisplay: opts.sign ? ("exceptZero" as const) : ("auto" as const) };
    try { f = new Intl.NumberFormat("ar-u-nu-latn", { ...base, style: "currency", currency }); }
    catch { f = new Intl.NumberFormat("ar-u-nu-latn", base); }
    formats.set(key, f);
  }
  return f.format(toMajor(m));
}
export function isCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try { new Intl.NumberFormat("en", { style: "currency", currency: code }); return true; } catch { return false; }
}

/* ------------------------------- the ledger ------------------------------- */
/** What one movement does to one account (+ in, − out); 0 when it does not touch it. */
export function accountEffect(t: Transaction, accountId: string): Minor {
  switch (t.kind) {
    case "income": return t.accountId === accountId ? t.amount : 0;
    case "expense": return t.accountId === accountId ? -t.amount : 0;
    case "transfer": return (t.toAccountId === accountId ? t.amount : 0) - (t.accountId === accountId ? t.amount : 0);
    case "saving":
    case "settlement": return t.accountId === accountId ? (t.direction === "in" ? t.amount : -t.amount) : 0;
  }
}

/** Balance of every account: its opening balance plus every movement that touches it. */
export function accountBalances(accounts: Account[], txs: Transaction[]): Map<string, Minor> {
  const out = new Map(accounts.map((a) => [a.id, a.opening]));
  for (const t of txs) {
    for (const id of new Set([t.accountId, t.toAccountId])) {
      if (id && out.has(id)) out.set(id, out.get(id)! + accountEffect(t, id));
    }
  }
  return out;
}

/** A savings pot's balance: money put in minus money taken out. */
export function savingsBalance(savingsId: string, txs: Transaction[]): Minor {
  // the direction is seen from the account: "out" of the account = into the pot
  return txs.filter((t) => t.kind === "saving" && t.savingsId === savingsId).reduce((s, t) => s + (t.direction === "out" ? t.amount : -t.amount), 0);
}

/** Repayments of an obligation: money coming back for a loan I gave, money going out for one I took. */
export function obligationState(o: Obligation, txs: Transaction[], today: string) {
  const repayDir = o.direction === "lent" ? "in" : "out";
  const paid = txs.filter((t) => t.kind === "settlement" && t.obligationId === o.id && t.direction === repayDir && !isDisbursement(t)).reduce((s, t) => s + t.amount, 0);
  const remaining = Math.max(0, o.amount - paid);
  const settled = !!o.closedAt || remaining === 0;
  return { paid, remaining: settled ? 0 : remaining, settled, partial: !settled && paid > 0, overdue: !settled && !!o.dueDate && o.dueDate < today };
}
/** The movement made when the obligation was created (money lent out / borrowed in) is marked in its note key. */
const DISBURSE = "__disbursement__";
const isDisbursement = (t: Transaction) => t.note === DISBURSE;
export const displayNote = (t: Transaction) => (isDisbursement(t) ? "" : t.note);

/** A month's income, spending (only those two kinds) and spending by category, largest first. */
export function monthSummary(txs: Transaction[], month: string) {
  const inMonth = txs.filter((t) => t.date.slice(0, 7) === month);
  const income = inMonth.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0);
  const expenses = inMonth.filter((t) => t.kind === "expense");
  const expense = expenses.reduce((s, t) => s + t.amount, 0);
  const byCat = new Map<string | null, Minor>();
  for (const t of expenses) byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amount);
  const byCategory = [...byCat].map(([categoryId, amount]) => ({ categoryId, amount, share: expense ? amount / expense : 0 })).sort((a, b) => b.amount - a.amount);
  return { income, expense, net: income - expense, byCategory, count: inMonth.length };
}

/** Each budget of the month against what was really spent in its category. */
export function budgetStatus(budgets: Budget[], txs: Transaction[], month: string) {
  const spent = new Map<string, Minor>();
  for (const t of txs) if (t.kind === "expense" && t.categoryId && t.date.slice(0, 7) === month) spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) + t.amount);
  const rows = budgets.filter((b) => b.month === month).map((b) => {
    const s = spent.get(b.categoryId) ?? 0;
    return { budget: b, categoryId: b.categoryId, planned: b.amount, spent: s, remaining: b.amount - s, percent: b.amount ? Math.round((s / b.amount) * 100) : null, over: s > b.amount };
  });
  const planned = rows.reduce((t, r) => t + r.planned, 0);
  const used = rows.reduce((t, r) => t + r.spent, 0);
  return { rows, planned, spent: used, over: rows.filter((r) => r.over).length };
}

export const DEFAULT_CATEGORIES: { name: string; kind: CategoryKind }[] = [
  { name: "الراتب", kind: "income" }, { name: "عمل حر", kind: "income" }, { name: "هدايا ومنح", kind: "income" },
  { name: "الطعام", kind: "expense" }, { name: "السكن", kind: "expense" }, { name: "النقل", kind: "expense" }, { name: "الفواتير", kind: "expense" },
  { name: "الصحة", kind: "expense" }, { name: "التعلم", kind: "expense" }, { name: "العائلة", kind: "expense" }, { name: "الصدقة", kind: "expense" }, { name: "الترفيه", kind: "expense" },
];

/* -------------------------------- service -------------------------------- */
export interface TxInput {
  kind: "income" | "expense" | "transfer";
  amount: Minor;
  date?: string;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  note?: string;
}

export function createFinanceService(ctx: ModuleContext) {
  const accounts = ctx.repository<Account>("accounts", "finance-account");
  const categories = ctx.repository<Category>("categories", "finance-category");
  const txs = ctx.repository<Transaction>("transactions", "finance-transaction");
  const budgets = ctx.repository<Budget>("budgets", "finance-budget");
  const savings = ctx.repository<Savings>("savings", "savings");
  const obligations = ctx.repository<Obligation>("obligations", "obligation");
  const settings = ctx.table<FinanceSettings>("settings");

  const positive = (m: Minor) => { if (!Number.isSafeInteger(m) || m <= 0) throw new Error("المبلغ يجب أن يكون أكبر من صفر"); };
  const liveAccount = async (id: string | null | undefined) => {
    const a = id ? await accounts.get(id) : undefined;
    if (!a || a.deletedAt) throw new Error("الحساب غير موجود");
    return a;
  };
  const blank = { toAccountId: null, categoryId: null, direction: null, savingsId: null, obligationId: null } as const;
  const emit = (t: Transaction) => ctx.events.emit("finance.transaction.recorded", { transactionId: t.id, kind: t.kind, amount: t.amount, date: t.date });

  const service = {
    accounts, categories, txs, budgets, savings, obligations,

    /* ------------------------------ accounts ------------------------------ */
    listAccounts: async () => (await accounts.list()).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    async saveAccount(input: { id?: string; name: string; kind: AccountKind; opening?: Minor; note?: string; archived?: boolean }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم الحساب");
      if (!KINDS.includes(input.kind)) throw new Error("نوع حساب غير صالح");
      const opening = input.opening ?? 0;
      if (!Number.isSafeInteger(opening)) throw new Error("الرصيد الافتتاحي غير صالح");
      const data = { name, kind: input.kind, opening, note: (input.note ?? "").trim(), archived: !!input.archived };
      if (input.id) return accounts.update(input.id, data);
      return accounts.create({ ...data, order: (await accounts.list()).length });
    },
    /** An account with movements is archived, never deleted (its history and the other balances depend on it). */
    async removeAccount(id: string) {
      const used = (await txs.list((t) => t.accountId === id || t.toAccountId === id)).length;
      if (used) { await accounts.update(id, { archived: true }); return "archived" as const; }
      await accounts.remove(id);
      return "removed" as const;
    },

    /* ----------------------------- categories ----------------------------- */
    listCategories: async () => (await categories.list()).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar")),
    async saveCategory(input: { id?: string; name: string; kind: CategoryKind; archived?: boolean }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم التصنيف");
      if (input.kind !== "income" && input.kind !== "expense") throw new Error("نوع تصنيف غير صالح");
      const same = (await categories.list((c) => c.kind === input.kind && c.name === name && c.id !== input.id)).length;
      if (same) throw new Error("هذا التصنيف موجود");
      if (input.id) {
        const used = (await txs.list((t) => t.categoryId === input.id)).length;
        const cur = await categories.get(input.id);
        if (used && cur && cur.kind !== input.kind) throw new Error("لا يمكن تغيير نوع تصنيف مستعمل");
        return categories.update(input.id, { name, kind: input.kind, archived: !!input.archived });
      }
      return categories.create({ name, kind: input.kind, archived: false, order: (await categories.list()).length });
    },
    /** Adds the suggested categories that are missing (by name and kind) — never duplicates. */
    async addDefaultCategories() {
      const have = await categories.list();
      let order = have.length;
      for (const c of DEFAULT_CATEGORIES) if (!have.some((h) => h.kind === c.kind && h.name === c.name)) await categories.create({ ...c, archived: false, order: order++ });
    },
    /** A used category is archived (its movements keep their meaning); an unused one is removed. */
    async removeCategory(id: string) {
      const used = (await txs.list((t) => t.categoryId === id)).length;
      if (used) { await categories.update(id, { archived: true }); return "archived" as const; }
      await categories.remove(id);
      for (const b of await budgets.list((x) => x.categoryId === id)) await budgets.remove(b.id);
      return "removed" as const;
    },

    /* ---------------------------- transactions ---------------------------- */
    listTransactions: async () => (await txs.list()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    /** Income, expense or a transfer between two accounts (a transfer is neither income nor spending). */
    async record(input: TxInput & { id?: string }) {
      positive(input.amount);
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      await liveAccount(input.accountId);
      let categoryId: string | null = null, toAccountId: string | null = null;
      if (input.kind === "transfer") {
        await liveAccount(input.toAccountId);
        if (input.toAccountId === input.accountId) throw new Error("اختر حسابين مختلفين");
        toAccountId = input.toAccountId!;
      } else if (input.kind === "income" || input.kind === "expense") {
        if (input.categoryId) {
          const c = await categories.get(input.categoryId);
          if (!c || c.deletedAt) throw new Error("التصنيف غير موجود");
          if (c.kind !== input.kind) throw new Error(input.kind === "income" ? "اختر تصنيف دخل" : "اختر تصنيف مصروف");
          categoryId = c.id;
        }
      } else throw new Error("نوع معاملة غير صالح");
      const data = { ...blank, kind: input.kind as TxKind, amount: input.amount, date, accountId: input.accountId, toAccountId, categoryId, note: (input.note ?? "").trim() };
      if (input.id) {
        const cur = await txs.get(input.id);
        if (!cur || !["income", "expense", "transfer"].includes(cur.kind)) throw new Error("هذه الحركة تُعدَّل من صفحتها (الادخار أو الالتزامات)");
        return txs.update(input.id, data);
      }
      const t = await txs.create(data);
      await emit(t);
      return t;
    },
    removeTransaction: (id: string) => txs.remove(id),

    /* ------------------------------- budgets ------------------------------- */
    /** Sets (or clears with 0) the month's budget of an expense category. */
    async setBudget(month: string, categoryId: string, amount: Minor) {
      if (!isMonth(month)) throw new Error("الشهر غير صالح");
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("مبلغ الميزانية غير صالح");
      const c = await categories.get(categoryId);
      if (!c || c.deletedAt || c.kind !== "expense") throw new Error("الميزانية لتصنيفات المصاريف فقط");
      const cur = (await budgets.list((b) => b.month === month && b.categoryId === categoryId))[0];
      if (!amount) { if (cur) await budgets.remove(cur.id); return null; }
      return cur ? budgets.update(cur.id, { amount }) : budgets.create({ month, categoryId, amount });
    },
    /** Copies a month's budgets into another month, without overwriting what is already set there. */
    async copyBudgets(from: string, to: string) {
      if (!isMonth(from) || !isMonth(to)) throw new Error("الشهر غير صالح");
      const target = await budgets.list((b) => b.month === to);
      let n = 0;
      for (const b of await budgets.list((x) => x.month === from)) {
        if (target.some((t) => t.categoryId === b.categoryId)) continue;
        await budgets.create({ month: to, categoryId: b.categoryId, amount: b.amount });
        n++;
      }
      return n;
    },

    /* ------------------------------- savings ------------------------------- */
    listSavings: async () => (await savings.list()).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    async saveSavings(input: { id?: string; name: string; target?: Minor | null; note?: string; archived?: boolean }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم الادخار");
      if (input.target != null && (!Number.isSafeInteger(input.target) || input.target <= 0)) throw new Error("المبلغ المستهدف غير صالح");
      const data = { name, target: input.target ?? null, note: (input.note ?? "").trim(), archived: !!input.archived };
      if (input.id) return savings.update(input.id, data);
      return savings.create({ ...data, order: (await savings.list()).length });
    },
    /**
     * Puts money into a pot (deposit) or takes it out (withdraw). With an
     * account, the money leaves / returns to it; it is never income or spending.
     */
    async moveSavings(input: { savingsId: string; action: "deposit" | "withdraw"; amount: Minor; accountId?: string | null; date?: string; note?: string }) {
      positive(input.amount);
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      const pot = await savings.get(input.savingsId);
      if (!pot || pot.deletedAt) throw new Error("الادخار غير موجود");
      if (input.accountId) await liveAccount(input.accountId);
      if (input.action === "withdraw" && input.amount > savingsBalance(pot.id, await txs.list())) throw new Error("المبلغ أكبر من المدخر");
      const t = await txs.create({ ...blank, kind: "saving", amount: input.amount, date, accountId: input.accountId ?? null, direction: input.action === "deposit" ? "out" : "in", savingsId: pot.id, note: (input.note ?? "").trim() });
      await emit(t);
      return t;
    },
    async savingsProgress(id: string) {
      const pot = await savings.get(id);
      if (!pot || pot.deletedAt) return null;
      const saved = savingsBalance(id, await txs.list());
      return { id, name: pot.name, saved, target: pot.target, percent: pot.target ? Math.min(100, Math.round((saved / pot.target) * 100)) : null };
    },
    /** Only an empty pot can be deleted (otherwise archive it), so no money disappears from the totals. */
    async removeSavings(id: string) {
      if (savingsBalance(id, await txs.list())) throw new Error("أفرغ الادخار أولاً (سحب)، أو أرشفه");
      for (const t of await txs.list((x) => x.savingsId === id)) await txs.remove(t.id);
      await savings.remove(id);
    },

    /* ----------------------------- obligations ----------------------------- */
    listObligations: async () => (await obligations.list()).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.date.localeCompare(a.date)),
    /**
     * Money owed to me (lent) or by me (borrowed). With an account, creating it
     * also moves the money (lent: out of the account; borrowed: into it).
     */
    async saveObligation(input: { id?: string; direction: ObligationDirection; party: string; amount: Minor; date?: string; dueDate?: string | null; note?: string; accountId?: string | null }) {
      const party = input.party.trim();
      if (!party) throw new Error("اكتب اسم الطرف الآخر");
      if (input.direction !== "lent" && input.direction !== "borrowed") throw new Error("نوع غير صالح");
      positive(input.amount);
      const date = input.date ?? localDate();
      if (!isDay(date) || (input.dueDate && !isDay(input.dueDate))) throw new Error("التاريخ غير صالح");
      if (input.dueDate && input.dueDate < date) throw new Error("موعد الاستحقاق قبل تاريخ البداية");
      const data = { direction: input.direction, party, amount: input.amount, date, dueDate: input.dueDate || null, note: (input.note ?? "").trim() };
      if (input.id) {
        const cur = await obligations.get(input.id);
        if (!cur) throw new Error("الالتزام غير موجود");
        if (cur.direction !== input.direction && (await txs.list((t) => t.obligationId === cur.id)).length) throw new Error("لا يمكن قلب نوع التزام له دفعات");
        return obligations.update(input.id, data);
      }
      if (input.accountId) await liveAccount(input.accountId);
      const o = await obligations.create({ ...data, closedAt: null });
      if (input.accountId) await txs.create({ ...blank, kind: "settlement", amount: input.amount, date, accountId: input.accountId, direction: input.direction === "lent" ? "out" : "in", obligationId: o.id, note: DISBURSE });
      return o;
    },
    /** A repayment (all or part); with an account, the money moves through it. */
    async payObligation(input: { obligationId: string; amount: Minor; accountId?: string | null; date?: string; note?: string }) {
      positive(input.amount);
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      const o = await obligations.get(input.obligationId);
      if (!o || o.deletedAt) throw new Error("الالتزام غير موجود");
      const st = obligationState(o, await txs.list(), date);
      if (st.settled) throw new Error("هذا الالتزام مسوّى");
      if (input.amount > st.remaining) throw new Error("المبلغ أكبر من المتبقي");
      if (input.accountId) await liveAccount(input.accountId);
      const t = await txs.create({ ...blank, kind: "settlement", amount: input.amount, date, accountId: input.accountId ?? null, direction: o.direction === "lent" ? "in" : "out", obligationId: o.id, note: (input.note ?? "").trim() });
      await emit(t);
      return t;
    },
    setObligationClosed: (id: string, closed: boolean) => obligations.update(id, { closedAt: closed ? localDate() : null }),
    /** Removes it with its movements, so the accounts return to what they were. */
    async removeObligation(id: string) {
      for (const t of await txs.list((x) => x.obligationId === id)) await txs.remove(t.id);
      await obligations.remove(id);
    },

    /* ------------------------------- settings ------------------------------- */
    async getSettings(): Promise<FinanceSettings> {
      return { id: "settings", ...DEFAULT_SETTINGS, ...((await settings.get("settings")) ?? {}) };
    },
    async saveSettings(patch: Partial<Omit<FinanceSettings, "id">>) {
      if (patch.currency !== undefined && !isCurrency(patch.currency)) throw new Error("رمز عملة غير صالح (مثل DZD، EUR)");
      const s = await service.getSettings();
      await settings.put({ ...s, ...patch });
    },
  };
  return service;
}
