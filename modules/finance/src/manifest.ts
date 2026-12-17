import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { FINANCE_TABS, FinancePage } from "./FinancePage";
import { accountBalances, createFinanceService, formatMoney, monthSummary, obligationState, parseAmount, savingsBalance, toMajor } from "./service";
import { ACCOUNT_ENTITY, ACCOUNT_KIND_LABEL, MODULE_ID, OBLIGATION_ENTITY, OBLIGATION_LABEL, SAVINGS_ENTITY, type Account, type Obligation, type Savings } from "./types";

/**
 * Personal finance (ADR-0019) — a specialized module (no sidebar heading):
 * accounts, transactions, categories, monthly budgets, savings pots, money owed
 * to/by the person, and a dashboard. Personal money only: workspaces and
 * projects (Bakka Creative, associations) are not part of it.
 */
export const financeModule = defineModule({
  id: MODULE_ID,
  name: "المالية الشخصية",
  version: "0.1.0",
  description: "الحسابات والمعاملات والميزانية والادخار والالتزامات",

  storage: {
    tables: {
      accounts: "id",
      categories: "id, kind",
      transactions: "id, date, kind, accountId, toAccountId, categoryId, savingsId, obligationId",
      budgets: "id, month, categoryId",
      savings: "id",
      obligations: "id, dueDate",
      settings: "id",
    },
  },

  nav: [{
    label: "المالية الشخصية", icon: "wallet", path: "/finance", order: 14, sidebar: false,
    keywords: ["مال", "مالية", "مصاريف", "مداخيل", "دخل", "مصروف", "ميزانية", "ادخار", "حساب", "دين", "ديون", "رصيد", "دينار"],
    children: FINANCE_TABS.map((t) => ({ id: t.value, label: t.label, path: t.value === "overview" ? "/finance" : `/finance?tab=${t.value}` })),
  }],
  routes: [{ path: "/finance", component: FinancePage }],

  areaItems: (ctx) => {
    const service = createFinanceService(ctx);
    return {
      items: async () => {
        const s = await service.getSettings();
        if (!s.areaId) return [];
        const [accounts, txs, pots] = await Promise.all([service.listAccounts(), service.listTransactions(), service.listSavings()]);
        const total = [...accountBalances(accounts, txs).values()].reduce((a, b) => a + b, 0);
        return [
          { areaId: s.areaId, type: "page", id: "finance", title: "المالية الشخصية", icon: "wallet", path: "/finance", subtitle: `الأرصدة ${formatMoney(total, s.currency)}`, status: "active" },
          ...pots.filter((p) => !p.archived).map((p) => {
            const saved = savingsBalance(p.id, txs);
            return { areaId: s.areaId!, type: SAVINGS_ENTITY, id: p.id, title: p.name, icon: "piggy", path: "/finance?tab=savings", subtitle: `مدخر ${formatMoney(saved, s.currency)}`, status: "active", progress: p.target ? Math.min(100, Math.round((saved / p.target) * 100)) : null };
          }),
        ];
      },
    };
  },

  /* due dates of what is owed appear in the calendar and Today (no copy) */
  agenda: (ctx) => {
    const service = createFinanceService(ctx);
    return {
      items: async (from, to) => {
        const [list, txs, s] = await Promise.all([service.listObligations(), service.listTransactions(), service.getSettings()]);
        const today = localDate();
        return list.filter((o) => o.dueDate && o.dueDate >= from && o.dueDate <= to).map((o) => {
          const st = obligationState(o, txs, today);
          return { key: `obligation:${o.id}`, date: o.dueDate!, title: `${o.direction === "lent" ? "استحقاق لك" : "استحقاق عليك"}: ${o.party} — ${formatMoney(st.settled ? o.amount : st.remaining, s.currency)}`, icon: "hand-coins", path: "/finance?tab=obligations", done: st.settled, ref: { type: OBLIGATION_ENTITY, id: o.id } };
        });
      },
    };
  },

  /* reviews and analytics: income and spending only (transfers, savings and debts are not counted) */
  metrics: (ctx) => {
    const service = createFinanceService(ctx);
    return metricsProvider(
      async () => ({ txs: await service.listTransactions(), currency: (await service.getSettings()).currency }),
      ({ txs, currency }, from, to) => {
        const list = txs.filter((t) => t.date >= from && t.date <= to && (t.kind === "income" || t.kind === "expense"));
        if (!list.length) return { metrics: [] };
        const income = list.filter((t) => t.kind === "income").reduce((s, t) => s + t.amount, 0);
        const expense = list.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
        return {
          metrics: [
            { id: "finance-income", label: `المداخيل (${currency})`, icon: "income", value: toMajor(income), format: "count" as const },
            { id: "finance-expense", label: `المصاريف (${currency})`, icon: "expense", value: toMajor(expense), format: "count" as const, higherIsBetter: false },
            { id: "finance-net", label: `الصافي (${currency})`, icon: "wallet", value: toMajor(income - expense), format: "count" as const },
          ],
        };
      },
    );
  },

  entities: (ctx) => {
    const service = createFinanceService(ctx);
    const accountInfo = (a: Account) => ({ type: ACCOUNT_ENTITY, id: a.id, title: a.name, icon: ACCOUNT_KIND_LABEL[a.kind].icon, path: "/finance?tab=accounts", subtitle: `حساب · ${ACCOUNT_KIND_LABEL[a.kind].label}` });
    const savingsInfo = (p: Savings) => ({ type: SAVINGS_ENTITY, id: p.id, title: p.name, icon: "piggy", path: "/finance?tab=savings", subtitle: "ادخار" });
    const obligationInfo = (o: Obligation) => ({ type: OBLIGATION_ENTITY, id: o.id, title: `${o.party}`, icon: "hand-coins", path: "/finance?tab=obligations", subtitle: OBLIGATION_LABEL[o.direction] });
    return [
      { type: ACCOUNT_ENTITY, label: "حساب مالي", plural: "الحسابات المالية", icon: "wallet",
        get: async (id) => { const a = await service.accounts.get(id); return a && !a.deletedAt ? accountInfo(a) : undefined; },
        search: async (q, limit) => (await service.listAccounts()).filter((a) => matchesSearch(a.name, q)).slice(0, limit).map(accountInfo) },
      { type: SAVINGS_ENTITY, label: "ادخار", plural: "الادخار", icon: "piggy",
        get: async (id) => { const p = await service.savings.get(id); return p && !p.deletedAt ? savingsInfo(p) : undefined; },
        search: async (q, limit) => (await service.listSavings()).filter((p) => matchesSearch(`${p.name} ادخار`, q)).slice(0, limit).map(savingsInfo) },
      { type: OBLIGATION_ENTITY, label: "التزام مالي", plural: "الالتزامات المالية", icon: "hand-coins",
        get: async (id) => { const o = await service.obligations.get(id); return o && !o.deletedAt ? obligationInfo(o) : undefined; },
        search: async (q, limit) => (await service.listObligations()).filter((o) => matchesSearch(`${o.party} ${o.note} دين`, q)).slice(0, limit).map(obligationInfo) },
    ];
  },

  aiTools: (ctx) => {
    const service = createFinanceService(ctx);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    return [
      {
        name: "finance_overview",
        description: "المالية الشخصية: أرصدة الحسابات، مداخيل ومصاريف الشهر وتوزيعها، الادخار، الالتزامات المفتوحة. المبالغ بالعملة المختارة (افتراضياً الدينار الجزائري)",
        mutates: false,
        input: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
        execute: async (input) => {
          const month = (input as { month?: string }).month ?? localDate().slice(0, 7);
          const [accounts, txs, cats, pots, obs, s] = await Promise.all([service.listAccounts(), service.listTransactions(), service.listCategories(), service.listSavings(), service.listObligations(), service.getSettings()]);
          const bal = accountBalances(accounts, txs);
          const m = monthSummary(txs, month);
          const today = localDate();
          return {
            currency: s.currency, month,
            accounts: accounts.filter((a) => !a.archived).map((a) => ({ name: a.name, kind: ACCOUNT_KIND_LABEL[a.kind].label, balance: toMajor(bal.get(a.id) ?? 0) })),
            income: toMajor(m.income), expense: toMajor(m.expense), net: toMajor(m.net),
            expenseByCategory: m.byCategory.map((c) => ({ category: cats.find((x) => x.id === c.categoryId)?.name ?? "بلا تصنيف", amount: toMajor(c.amount) })),
            savings: pots.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, saved: toMajor(savingsBalance(p.id, txs)), target: p.target === null ? null : toMajor(p.target) })),
            obligations: obs.map((o) => ({ o, st: obligationState(o, txs, today) })).filter(({ st }) => !st.settled).map(({ o, st }) => ({ party: o.party, type: OBLIGATION_LABEL[o.direction], remaining: toMajor(st.remaining), dueDate: o.dueDate, overdue: st.overdue })),
          };
        },
      },
      {
        name: "finance_record",
        description: "تسجيل دخل أو مصروف في حساب (المبلغ بالعملة، مثل 1500 أو 1500.50)، مع التصنيف والتاريخ والملاحظة اختيارياً",
        mutates: true,
        input: z.object({ kind: z.enum(["income", "expense"]), amount: z.union([z.number().positive(), z.string()]), accountId: z.string(), categoryId: z.string().optional(), date: day.optional(), note: z.string().max(500).optional() }),
        execute: async (input) => {
          const i = input as { kind: "income" | "expense"; amount: number | string; accountId: string; categoryId?: string; date?: string; note?: string };
          const amount = parseAmount(i.amount);
          if (amount === null) throw new Error("مبلغ غير صالح");
          return service.record({ ...i, amount });
        },
      },
      {
        name: "finance_savings_progress",
        description: "المبلغ المدخر في ادخار معيّن ومستهدفه (لقياس هدف مالي مرتبط به)",
        mutates: false,
        input: z.object({ id: z.string() }),
        execute: async (input) => {
          const p = await service.savingsProgress((input as { id: string }).id);
          return p && { ...p, saved: toMajor(p.saved), target: p.target === null ? null : toMajor(p.target) };
        },
      },
    ];
  },
});
