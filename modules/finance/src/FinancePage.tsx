import { formatDay, localDate, matchesSearch } from "@life-os/kernel";
import { AppLink, AreaOptions, useKernel, useLiveQuery, useModuleContext, usePin, useQueryParam, useSharedLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, EntityPicker, Field, Icon, Input, PageHeader, PinToggle, Progress, Select, Stat, SwitchField, Tabs, type PickableItem } from "@life-os/ui";
import { useMemo, useState } from "react";
import { accountBalances, budgetStatus, createFinanceService, displayNote, formatMoney, monthSummary, obligationState, parseAmount, savingsBalance, toMajor } from "./service";
import { ACCOUNT_KIND_LABEL, MODULE_ID, OBLIGATION_LABEL, SAVINGS_ENTITY, type Account, type AccountKind, type Category, type CategoryKind, type Minor, type Obligation, type ObligationDirection, type Savings, type Transaction } from "./types";

export type FinanceTab = "overview" | "transactions" | "accounts" | "budget" | "savings" | "obligations" | "categories";
export const FINANCE_TABS: { value: FinanceTab; label: string }[] = [
  { value: "overview", label: "لوحة القيادة" },
  { value: "transactions", label: "المعاملات" },
  { value: "accounts", label: "الحسابات" },
  { value: "budget", label: "الميزانية" },
  { value: "savings", label: "الادخار" },
  { value: "obligations", label: "الالتزامات" },
  { value: "categories", label: "التصنيفات" },
];
const CURRENCIES = ["DZD", "EUR", "USD", "SAR", "AED", "MAD", "TND", "GBP"];
const monthLabel = (m: string) => new Intl.DateTimeFormat("ar-u-nu-latn", { month: "long", year: "numeric" }).format(new Date(`${m}-15T12:00:00`));
const shiftMonth = (m: string, n: number) => { const d = new Date(`${m}-15T12:00:00`); d.setMonth(d.getMonth() + n); return localDate(d).slice(0, 7); };
const KIND_TX: Record<"income" | "expense" | "transfer", { label: string; icon: string }> = { income: { label: "دخل", icon: "income" }, expense: { label: "مصروف", icon: "expense" }, transfer: { label: "تحويل", icon: "transfer" } };

function useFinance() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createFinanceService(ctx), [ctx]);
  // one query for every tab and dialog (CLAUDE.md rule 14)
  const data = useSharedLiveQuery(ctx, "finance", async () => {
    const [accounts, categories, txs, budgets, savings, obligations, settings] = await Promise.all([
      service.listAccounts(), service.listCategories(), service.listTransactions(), service.budgets.list(), service.listSavings(), service.listObligations(), service.getSettings(),
    ]);
    return { accounts, categories, txs, budgets, savings, obligations, settings, balances: accountBalances(accounts, txs) };
  });
  return { service, data };
}
type FData = NonNullable<ReturnType<typeof useFinance>["data"]>;
type Service = ReturnType<typeof createFinanceService>;
type Open = { type: "tx"; tx?: Transaction; kind?: "income" | "expense" | "transfer" } | { type: "account"; account?: Account } | { type: "savings"; pot?: Savings } | { type: "move"; pot: Savings; action: "deposit" | "withdraw" } | { type: "obligation"; ob?: Obligation; direction?: ObligationDirection } | { type: "pay"; ob: Obligation } | { type: "settings" } | null;

/** Amount typed as text (Arabic or Latin digits, comma or dot), parsed when saved. */
function AmountField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const bad = value.trim() !== "" && parseAmount(value) === null;
  return (
    <Field label={label} hint={bad ? "اكتب رقماً، مثل 1500 أو 1500.50" : hint}>
      <Input inputMode="decimal" dir="ltr" className={cn("text-end tabular-nums", bad && "border-danger")} value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" />
    </Field>
  );
}
const minorText = (m: Minor | null | undefined) => (m === null || m === undefined ? "" : String(toMajor(m)));

export function FinancePage() {
  const { service, data } = useFinance();
  const [tabParam, setTab] = useQueryParam("tab");
  const [open, setOpen] = useState<Open>(null);
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const pin = usePin({ type: "page", id: "finance" });
  const tab: FinanceTab = FINANCE_TABS.some((t) => t.value === tabParam) ? (tabParam as FinanceTab) : "overview";
  if (!data) return <div className="mx-auto h-40 max-w-5xl animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  const cur = data.settings.currency;
  const money = (m: Minor, o?: { sign?: boolean }) => formatMoney(m, cur, o);
  const props = { data, service, setOpen, money, month, setMonth };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="المالية الشخصية"
        subtitle={`مالك الشخصي فقط · العملة ${cur}`}
        action={
          <div className="flex flex-wrap gap-2">
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label="المالية الشخصية" />
            <Button variant="ghost" onClick={() => setOpen({ type: "settings" })}><Icon name="settings" className="size-4" />الإعدادات</Button>
            <Button disabled={!data.accounts.some((a) => !a.archived)} onClick={() => setOpen({ type: "tx" })}><Icon name="plus" className="size-4" />معاملة</Button>
          </div>
        }
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => setTab(v === "overview" ? null : v)} items={FINANCE_TABS} /></div>
      {tab === "overview" && <Overview {...props} setTab={setTab} />}
      {tab === "transactions" && <Transactions {...props} />}
      {tab === "accounts" && <Accounts {...props} />}
      {tab === "budget" && <BudgetView {...props} />}
      {tab === "savings" && <SavingsView {...props} />}
      {tab === "obligations" && <Obligations {...props} />}
      {tab === "categories" && <Categories {...props} />}

      {open?.type === "tx" && <TxDialog data={data} service={service} tx={open.tx} kind={open.kind} onClose={() => setOpen(null)} />}
      {open?.type === "account" && <AccountDialog data={data} service={service} account={open.account} onClose={() => setOpen(null)} />}
      {open?.type === "savings" && <SavingsDialog service={service} pot={open.pot} onClose={() => setOpen(null)} />}
      {open?.type === "move" && <MoveDialog data={data} service={service} pot={open.pot} action={open.action} money={money} onClose={() => setOpen(null)} />}
      {open?.type === "obligation" && <ObligationDialog data={data} service={service} ob={open.ob} direction={open.direction} onClose={() => setOpen(null)} />}
      {open?.type === "pay" && <PayDialog data={data} service={service} ob={open.ob} money={money} onClose={() => setOpen(null)} />}
      {open?.type === "settings" && <SettingsDialog data={data} service={service} onClose={() => setOpen(null)} />}
    </div>
  );
}

type ViewProps = { data: FData; service: Service; setOpen: (o: Open) => void; money: (m: Minor, o?: { sign?: boolean }) => string; month: string; setMonth: (m: string) => void };

function MonthPicker({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="ghost" className="size-8" aria-label="الشهر السابق" onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="chevron-start" className="size-4" /></Button>
      <span className="min-w-28 text-center text-sm font-semibold">{monthLabel(month)}</span>
      <Button size="icon" variant="ghost" className="size-8" aria-label="الشهر التالي" onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="chevron-end" className="size-4" /></Button>
    </div>
  );
}

/* -------------------------------- overview ------------------------------- */
function Overview({ data, setOpen, money, month, setMonth, setTab, service }: ViewProps & { setTab: (t: string | null) => void }) {
  const kernel = useKernel();
  const today = localDate();
  const sum = monthSummary(data.txs, month);
  const total = data.accounts.reduce((t, a) => t + (data.balances.get(a.id) ?? 0), 0);
  const saved = data.savings.reduce((t, p) => t + savingsBalance(p.id, data.txs), 0);
  const obs = data.obligations.map((o) => ({ o, st: obligationState(o, data.txs, today) })).filter(({ st }) => !st.settled);
  const owedToMe = obs.filter(({ o }) => o.direction === "lent").reduce((t, x) => t + x.st.remaining, 0);
  const iOwe = obs.filter(({ o }) => o.direction === "borrowed").reduce((t, x) => t + x.st.remaining, 0);
  const budget = budgetStatus(data.budgets, data.txs, month);
  const catName = (id: string | null) => (id ? data.categories.find((c) => c.id === id)?.name ?? "تصنيف محذوف" : "بلا تصنيف");
  const area = useLiveQuery(async () => (data.settings.areaId ? (await kernel.areas.list()).find((a) => a.id === data.settings.areaId) ?? null : null), [kernel, data.settings.areaId]);
  const max = sum.byCategory[0]?.amount ?? 0;
  if (!data.accounts.length) {
    return (
      <Card>
        <EmptyState icon="wallet" title="ابدأ بحساباتك" hint="أضف ما تملكه الآن: النقد، الحساب البنكي أو البريدي، المحفظة الإلكترونية — برصيدها الحالي. ثم سجّل مداخيلك ومصاريفك." />
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => setOpen({ type: "account" })}><Icon name="plus" className="size-4" />أضف حساباً</Button>
          {!data.categories.length && <Button variant="subtle" onClick={() => service.addDefaultCategories()}><Icon name="tags" className="size-4" />أضف تصنيفات مقترحة</Button>}
        </div>
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthPicker month={month} setMonth={setMonth} />
        <div className="flex gap-2">
          <Button size="sm" variant="subtle" onClick={() => setOpen({ type: "tx", kind: "expense" })}><Icon name="expense" className="size-3.5" />مصروف</Button>
          <Button size="sm" variant="subtle" onClick={() => setOpen({ type: "tx", kind: "income" })}><Icon name="income" className="size-3.5" />دخل</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen({ type: "tx", kind: "transfer" })}><Icon name="transfer" className="size-3.5" />تحويل</Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon="wallet" label="إجمالي الأرصدة" value={money(total)} delta={saved ? `والادخار: ${money(saved)}` : `${data.accounts.filter((a) => !a.archived).length} حسابات`} />
        <Stat icon="income" label="المداخيل" value={money(sum.income)} delta={monthLabel(month)} />
        <Stat icon="expense" label="المصاريف" value={money(sum.expense)} delta={budget.planned ? `من ميزانية ${money(budget.planned)}` : monthLabel(month)} />
        <Stat icon="chart" label="الصافي" value={money(sum.net, { sign: true })} delta="الدخل ناقص المصروف (دون التحويلات)" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="توزيع المصاريف" icon="chart" />
          {sum.byCategory.length ? (
            <ul className="space-y-2.5" aria-label={`توزيع مصاريف ${monthLabel(month)}`}>
              {sum.byCategory.map((c) => (
                <li key={c.categoryId ?? "none"} title={`${catName(c.categoryId)}: ${money(c.amount)} (${Math.round(c.share * 100)}%)`}>
                  <div className="mb-1 flex justify-between gap-2 text-sm"><span>{catName(c.categoryId)}</span><span className="tabular-nums text-muted">{money(c.amount)} · {Math.round(c.share * 100)}%</span></div>
                  <div className="h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-accent" style={{ width: `${max ? Math.max(2, (c.amount / max) * 100) : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-muted">لا مصاريف مسجلة في {monthLabel(month)}.</p>}
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="الحسابات" icon="landmark" action={<Button size="sm" variant="ghost" onClick={() => setTab("accounts")}>الكل</Button>} />
            <ul className="space-y-1.5 text-sm">{data.accounts.filter((a) => !a.archived).map((a) => (
              <li key={a.id} className="flex items-center gap-2"><Icon name={ACCOUNT_KIND_LABEL[a.kind].icon} className="size-4 text-muted" /><span className="flex-1">{a.name}</span><span className={cn("tabular-nums", (data.balances.get(a.id) ?? 0) < 0 && "text-danger")}>{money(data.balances.get(a.id) ?? 0)}</span></li>
            ))}</ul>
          </Card>
          <Card>
            <CardHeader title="الميزانية" icon="receipt" action={<Button size="sm" variant="ghost" onClick={() => setTab("budget")}>التفاصيل</Button>} />
            {budget.rows.length ? (
              <>
                <div className="mb-1 flex justify-between text-sm"><span>{money(budget.spent)} من {money(budget.planned)}</span>{budget.over > 0 && <Badge tone="warn">تجاوز في {budget.over}</Badge>}</div>
                <Progress value={budget.planned ? Math.min(100, (budget.spent / budget.planned) * 100) : 0} />
              </>
            ) : <p className="text-xs text-muted">لم تحدد ميزانية لهذا الشهر.</p>}
          </Card>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="آخر المعاملات" icon="history" action={<Button size="sm" variant="ghost" onClick={() => setTab("transactions")}>الكل</Button>} />
          <TxList txs={data.txs.slice(0, 6)} data={data} money={money} setOpen={setOpen} />
        </Card>
        <Card>
          <CardHeader title="الالتزامات المفتوحة" icon="hand-coins" action={<Button size="sm" variant="ghost" onClick={() => setTab("obligations")}>الكل</Button>} />
          {obs.length ? (
            <>
              <p className="mb-2 text-xs text-muted">لك: <b className="text-ink">{money(owedToMe)}</b> · عليك: <b className="text-ink">{money(iOwe)}</b></p>
              <ul className="space-y-1.5 text-sm">{obs.slice(0, 5).map(({ o, st }) => (
                <li key={o.id} className="flex items-center gap-2">
                  <Badge tone={o.direction === "lent" ? "accent" : "neutral"}>{o.direction === "lent" ? "لك" : "عليك"}</Badge>
                  <span className="flex-1 truncate">{o.party}</span>
                  {o.dueDate && <span className={cn("text-xs", st.overdue ? "text-warn" : "text-muted")}>{st.overdue ? "متأخر · " : ""}{formatDay(o.dueDate)}</span>}
                  <span className="tabular-nums">{money(st.remaining)}</span>
                </li>
              ))}</ul>
            </>
          ) : <p className="text-xs text-muted">لا التزامات مفتوحة.</p>}
        </Card>
      </div>
      {area === null && data.settings.areaId ? (
        <p className="text-center text-xs text-muted">المجال المرتبط غير موجود؛ اختر مجالاً من <button type="button" className="text-accent" onClick={() => setOpen({ type: "settings" })}>الإعدادات</button>.</p>
      ) : area ? <p className="text-center text-xs text-muted">مرتبطة بمجال «{area.name}» وتظهر في صفحته. مالية مساحات العمل والمشاريع خارج هذه الصفحة.</p> : null}
    </div>
  );
}

function TxList({ txs, data, money, setOpen }: { txs: Transaction[]; data: FData; money: ViewProps["money"]; setOpen: (o: Open) => void }) {
  const acc = (id: string | null) => (id ? data.accounts.find((a) => a.id === id)?.name ?? "حساب محذوف" : "");
  const cat = (id: string | null) => (id ? data.categories.find((c) => c.id === id)?.name : undefined);
  if (!txs.length) return <p className="text-xs text-muted">لا معاملات.</p>;
  return (
    <ul className="divide-y divide-line/60">{txs.map((t) => {
      const sign = t.kind === "income" || ((t.kind === "saving" || t.kind === "settlement") && t.direction === "in") ? 1 : t.kind === "transfer" ? 0 : -1;
      const title = t.kind === "income" || t.kind === "expense" ? cat(t.categoryId) ?? (t.kind === "income" ? "دخل" : "مصروف")
        : t.kind === "transfer" ? `تحويل: ${acc(t.accountId)} ← ${acc(t.toAccountId)}`
        : t.kind === "saving" ? `${t.direction === "out" ? "إيداع في" : "سحب من"} «${data.savings.find((p) => p.id === t.savingsId)?.name ?? "ادخار"}»`
        : `${data.obligations.find((o) => o.id === t.obligationId)?.party ?? "التزام"} (${t.direction === "in" ? "وارد" : "صادر"})`;
      const editable = t.kind === "income" || t.kind === "expense" || t.kind === "transfer";
      const Row = editable ? "button" : "div";
      return (
        <li key={t.id}>
          <Row {...(editable ? { type: "button" as const, onClick: () => setOpen({ type: "tx", tx: t }) } : {})} className="flex w-full items-center gap-3 py-2 text-start text-sm">
            <Icon name={t.kind === "income" ? "income" : t.kind === "expense" ? "expense" : t.kind === "transfer" ? "transfer" : t.kind === "saving" ? "piggy" : "hand-coins"} className="size-4 text-muted" />
            <span className="min-w-0 flex-1"><span className="block truncate">{title}</span><span className="block truncate text-[11px] text-muted">{[formatDay(t.date), t.kind !== "transfer" ? acc(t.accountId) : "", displayNote(t)].filter(Boolean).join(" · ")}</span></span>
            <span className={cn("tabular-nums", sign > 0 && "text-accent")}>{money(sign < 0 ? -t.amount : t.amount, { sign: sign !== 0 })}</span>
          </Row>
        </li>
      );
    })}</ul>
  );
}

/* ------------------------------ transactions ------------------------------ */
function Transactions({ data, setOpen, money, month, setMonth }: ViewProps) {
  const [kind, setKind] = useState("");
  const [account, setAccount] = useState("");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const list = data.txs.filter((t) => t.date.slice(0, 7) === month && (!kind || t.kind === kind) && (!account || t.accountId === account || t.toAccountId === account) && (!category || t.categoryId === category) && (!q || matchesSearch(`${displayNote(t)} ${data.categories.find((c) => c.id === t.categoryId)?.name ?? ""}`, q)));
  const sum = monthSummary(list, month);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker month={month} setMonth={setMonth} />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في الملاحظات والتصنيفات…" aria-label="بحث في المعاملات" className="min-w-40 flex-1" />
        <Select aria-label="النوع" value={kind} onChange={(e) => setKind(e.target.value)} className="w-32"><option value="">كل الأنواع</option><option value="income">دخل</option><option value="expense">مصروف</option><option value="transfer">تحويل</option><option value="saving">ادخار</option><option value="settlement">التزامات</option></Select>
        <Select aria-label="الحساب" value={account} onChange={(e) => setAccount(e.target.value)} className="w-36"><option value="">كل الحسابات</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select aria-label="التصنيف" value={category} onChange={(e) => setCategory(e.target.value)} className="w-36"><option value="">كل التصنيفات</option>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
      </div>
      <Card>
        <p className="mb-2 text-xs text-muted">{list.length} معاملة · دخل {money(sum.income)} · مصروف {money(sum.expense)}</p>
        <TxList txs={list} data={data} money={money} setOpen={setOpen} />
      </Card>
    </div>
  );
}

/* -------------------------------- accounts -------------------------------- */
function Accounts({ data, setOpen, money }: ViewProps) {
  const [archived, setArchived] = useState(false);
  const list = data.accounts.filter((a) => archived || !a.archived);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SwitchField checked={archived} onChange={setArchived} label="إظهار المؤرشفة" className="flex-1" />
        <Button onClick={() => setOpen({ type: "account" })}><Icon name="plus" className="size-4" />حساب</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((a) => (
          <Card key={a.id} className={cn(a.archived && "opacity-60")}>
            <button type="button" className="flex w-full items-center gap-3 text-start" onClick={() => setOpen({ type: "account", account: a })}>
              <Icon name={ACCOUNT_KIND_LABEL[a.kind].icon} className="size-6 text-muted" />
              <span className="min-w-0 flex-1"><span className="block font-semibold">{a.name}</span><span className="block text-xs text-muted">{ACCOUNT_KIND_LABEL[a.kind].label}{a.archived ? " · مؤرشف" : ""}{a.note ? ` · ${a.note}` : ""}</span></span>
              <span className={cn("text-lg font-semibold tabular-nums", (data.balances.get(a.id) ?? 0) < 0 && "text-danger")}>{money(data.balances.get(a.id) ?? 0)}</span>
            </button>
          </Card>
        ))}
      </div>
      {!list.length && <Card><EmptyState icon="wallet" title="لا حسابات" hint="أضف النقد والحسابات البنكية والمحافظ برصيدها الحالي." /></Card>}
    </div>
  );
}

/* --------------------------------- budget --------------------------------- */
function BudgetView({ data, service, money, month, setMonth }: ViewProps) {
  const st = budgetStatus(data.budgets, data.txs, month);
  const expenseCats = data.categories.filter((c) => c.kind === "expense" && (!c.archived || st.rows.some((r) => r.categoryId === c.id)));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const save = async (c: Category) => {
    const v = draft[c.id];
    if (v === undefined) return;
    const amount = v.trim() === "" ? 0 : parseAmount(v);
    if (amount === null || amount < 0) { setMsg("مبلغ غير صالح"); return; }
    setMsg("");
    await service.setBudget(month, c.id, amount);
    setDraft((d) => { const n = { ...d }; delete n[c.id]; return n; });
  };
  const prev = shiftMonth(month, -1);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker month={month} setMonth={setMonth} />
        <p className="flex-1 text-sm text-muted">{st.rows.length ? `المصروف ${money(st.spent)} من ميزانية ${money(st.planned)}` : "حدد مبلغاً شهرياً لكل تصنيف مصروف."}</p>
        <Button size="sm" variant="ghost" disabled={!data.budgets.some((b) => b.month === prev)} onClick={async () => { const n = await service.copyBudgets(prev, month); setMsg(n ? `نُسخت ${n} ميزانيات من ${monthLabel(prev)}` : "لا شيء جديد لنسخه"); }}><Icon name="copy" className="size-3.5" />نسخ من {monthLabel(prev)}</Button>
      </div>
      {msg && <p role="status" className="text-xs text-muted">{msg}</p>}
      {!expenseCats.length ? <Card><EmptyState icon="tags" title="لا تصنيفات مصاريف" hint="أضف تصنيفات من تبويب «التصنيفات» ثم حدد ميزانية كل منها." /></Card> : (
        <Card>
          <ul className="divide-y divide-line/60">{expenseCats.map((c) => {
            const r = st.rows.find((x) => x.categoryId === c.id);
            const spent = r?.spent ?? monthSummary(data.txs, month).byCategory.find((x) => x.categoryId === c.id)?.amount ?? 0;
            return (
              <li key={c.id} className="grid gap-2 py-3 sm:grid-cols-[10rem_9rem_1fr] sm:items-center">
                <span className="text-sm font-medium">{c.name}</span>
                <Input inputMode="decimal" dir="ltr" aria-label={`ميزانية ${c.name}`} className="h-9 text-end tabular-nums" placeholder="بلا ميزانية" value={draft[c.id] ?? minorText(r?.planned)} onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))} onBlur={() => save(c)} onKeyDown={(e) => { if (e.key === "Enter") void save(c); }} />
                <div>
                  <div className="mb-1 flex justify-between gap-2 text-xs"><span className="tabular-nums">صُرف {money(spent)}</span>{r && (r.over ? <span className="flex items-center gap-1 text-warn"><Icon name="alert" className="size-3.5" />تجاوز بـ {money(-r.remaining)}</span> : <span className="text-muted">بقي {money(r.remaining)}</span>)}</div>
                  {r && <div className="h-2 rounded-full bg-surface-2"><div className={cn("h-2 rounded-full", r.over ? "bg-warn" : "bg-accent")} style={{ width: `${Math.min(100, r.percent ?? 0)}%` }} /></div>}
                </div>
              </li>
            );
          })}</ul>
        </Card>
      )}
    </div>
  );
}

/* --------------------------------- savings -------------------------------- */
function SavingsView({ data, setOpen, money }: ViewProps) {
  const kernel = useKernel();
  const [linking, setLinking] = useState<Savings | null>(null);
  const goals = useLiveQuery(async () => {
    // a pot points to the goals it serves (savings → goal); a handful of pots, one read each
    const from = (await Promise.all(data.savings.map(async (p) => (await kernel.links.from({ type: SAVINGS_ENTITY, id: p.id }, "serves")).map((l) => ({ pot: p.id, link: l }))))).flat();
    const infos = new Map((await kernel.entities.resolveMany("goal", from.map((x) => x.link.targetId))).map((g) => [g.id, g]));
    return from.map((x) => ({ pot: x.pot, linkId: x.link.id, goal: infos.get(x.link.targetId) })).filter((x) => x.goal);
  }, [kernel, data.savings]);
  const list = data.savings.filter((p) => !p.archived);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm text-muted">الإيداع من حساب ينقل المال إليه ولا يُحسب مصروفاً. اربط الادخار بهدف مالي ليأخذ الهدف قيمته منه.</p>
        <Button onClick={() => setOpen({ type: "savings" })}><Icon name="plus" className="size-4" />ادخار</Button>
      </div>
      {!list.length ? <Card><EmptyState icon="piggy" title="لا ادخار بعد" hint="صندوق طوارئ، الحج، شراء حاسوب… لكل ادخار مبلغه المستهدف وما جُمع فيه." /></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((p) => {
            const saved = savingsBalance(p.id, data.txs);
            const pct = p.target ? Math.min(100, Math.round((saved / p.target) * 100)) : null;
            return (
              <Card key={p.id}>
                <div className="mb-2 flex items-start gap-2">
                  <Icon name="piggy" className="size-5 text-muted" />
                  <button type="button" className="flex-1 text-start font-semibold hover:text-accent" onClick={() => setOpen({ type: "savings", pot: p })}>{p.name}</button>
                  {pct !== null && <span className="text-sm tabular-nums text-muted">{pct}%</span>}
                </div>
                <p className="mb-1 text-lg font-semibold tabular-nums">{money(saved)}{p.target ? <span className="text-sm font-normal text-muted"> / {money(p.target)}</span> : null}</p>
                {pct !== null && <Progress value={pct} />}
                <ul className="mt-2 space-y-1">{goals?.filter((g) => g.pot === p.id).map((g) => (
                  <li key={g.linkId} className="flex items-center gap-2 text-xs"><Icon name="goals" className="size-3.5 text-muted" /><AppLink to={g.goal!.path} className="flex-1 truncate hover:text-accent">{g.goal!.title}</AppLink><button type="button" aria-label={`إزالة ربط ${g.goal!.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(g.linkId)}><Icon name="close" className="size-3" /></button></li>
                ))}</ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setOpen({ type: "move", pot: p, action: "deposit" })}><Icon name="plus" className="size-3.5" />إيداع</Button>
                  <Button size="sm" variant="subtle" disabled={saved <= 0} onClick={() => setOpen({ type: "move", pot: p, action: "withdraw" })}>سحب</Button>
                  <Button size="sm" variant="ghost" onClick={() => setLinking(p)}><Icon name="goals" className="size-3.5" />ربط بهدف</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {linking && <EntityPicker title="اختر هدفاً مالياً" onClose={() => setLinking(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === "goal")} onPick={(g) => kernel.links.link({ type: SAVINGS_ENTITY, id: linking.id }, { type: "goal", id: g.id }, "serves")} />}
      <p className="text-[11px] text-muted">ليأخذ الهدف قيمته الحالية من المبلغ المدخر: في نافذة الهدف اختر «مصدر القيمة: من ادخار».</p>
    </div>
  );
}

/* ------------------------------- obligations ------------------------------ */
function Obligations({ data, service, setOpen, money }: ViewProps) {
  const today = localDate();
  const [showSettled, setShowSettled] = useState(false);
  const rows = data.obligations.map((o) => ({ o, st: obligationState(o, data.txs, today) })).filter(({ st }) => showSettled || !st.settled);
  const section = (dir: ObligationDirection) => {
    const list = rows.filter(({ o }) => o.direction === dir);
    const total = list.reduce((t, x) => t + x.st.remaining, 0);
    return (
      <Card>
        <CardHeader title={`${OBLIGATION_LABEL[dir]} · ${money(total)}`} icon="hand-coins" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "obligation", direction: dir })}><Icon name="plus" className="size-3.5" />إضافة</Button>} />
        {list.length ? (
          <ul className="space-y-3">{list.map(({ o, st }) => (
            <li key={o.id} className={cn("rounded-2xl border border-line p-3", st.settled && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="flex-1 text-start font-medium hover:text-accent" onClick={() => setOpen({ type: "obligation", ob: o })}>{o.party}</button>
                <Badge tone={st.settled ? "neutral" : st.overdue ? "warn" : "accent"}>{st.settled ? "مسوّى" : st.overdue ? "متأخر" : st.partial ? "مسدد جزئياً" : "مفتوح"}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted">{money(o.amount)} منذ {formatDay(o.date)}{o.dueDate ? ` · الاستحقاق ${formatDay(o.dueDate, { year: true })}` : ""}{o.note ? ` · ${o.note}` : ""}</p>
              {!st.settled && <><div className="mt-2 flex justify-between text-xs"><span>سُدد {money(st.paid)}</span><span>بقي {money(st.remaining)}</span></div><Progress value={(st.paid / o.amount) * 100} /></>}
              <div className="mt-2 flex flex-wrap gap-2">
                {!st.settled && <Button size="sm" variant="subtle" onClick={() => setOpen({ type: "pay", ob: o })}>{dir === "lent" ? "استلمت دفعة" : "سددت دفعة"}</Button>}
                {(o.closedAt || !st.settled) && <Button size="sm" variant="ghost" onClick={() => service.setObligationClosed(o.id, !o.closedAt)}>{o.closedAt ? "إعادة فتح" : "اعتباره مسوّى"}</Button>}
              </div>
            </li>
          ))}</ul>
        ) : <p className="text-xs text-muted">{dir === "lent" ? "مبالغ أقرضتها أو تنتظر استلامها." : "ديون أو مبالغ عليك دفعها."}</p>}
      </Card>
    );
  };
  return (
    <div className="space-y-3">
      <SwitchField checked={showSettled} onChange={setShowSettled} label="إظهار المسوّاة" />
      <div className="grid gap-4 md:grid-cols-2">{section("lent")}{section("borrowed")}</div>
      <p className="text-[11px] text-muted">مواعيد الاستحقاق تظهر في التقويم وصفحة اليوم. الدفعات ليست دخلاً ولا مصروفاً.</p>
    </div>
  );
}

/* ------------------------------- categories ------------------------------- */
function Categories({ data, service }: ViewProps) {
  const [name, setName] = useState({ income: "", expense: "" });
  const [error, setError] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const add = async (kind: CategoryKind) => {
    setError("");
    try { await service.saveCategory({ name: name[kind], kind }); setName((n) => ({ ...n, [kind]: "" })); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const col = (kind: CategoryKind) => (
    <Card>
      <CardHeader title={kind === "income" ? "تصنيفات المداخيل" : "تصنيفات المصاريف"} icon={kind === "income" ? "income" : "expense"} />
      <ul className="mb-3 space-y-1.5">{data.categories.filter((c) => c.kind === kind && (showArchived || !c.archived)).map((c) => <CategoryRow key={c.id} c={c} service={service} onError={setError} />)}</ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(kind); }}>
        <Input value={name[kind]} onChange={(e) => setName((n) => ({ ...n, [kind]: e.target.value }))} placeholder="تصنيف جديد" aria-label={kind === "income" ? "تصنيف دخل جديد" : "تصنيف مصروف جديد"} className="h-9 flex-1" />
        <Button size="sm" type="submit" disabled={!name[kind].trim()}>إضافة</Button>
      </form>
    </Card>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SwitchField checked={showArchived} onChange={setShowArchived} label="إظهار المؤرشفة" className="flex-1" />
        <Button size="sm" variant="subtle" onClick={() => service.addDefaultCategories()}><Icon name="tags" className="size-3.5" />أضف التصنيفات المقترحة الناقصة</Button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">{col("expense")}{col("income")}</div>
      <p className="text-[11px] text-muted">التصنيف المستعمل في معاملات يُؤرشف بدل حذفه، فتبقى معاملاته السابقة كما هي.</p>
    </div>
  );
}

function CategoryRow({ c, service, onError }: { c: Category; service: Service; onError: (m: string) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <li className={cn("flex items-center gap-2 text-sm", c.archived && "opacity-60")}>
      {edit !== null ? (
        <form className="flex flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); try { await service.saveCategory({ id: c.id, name: edit, kind: c.kind, archived: c.archived }); setEdit(null); } catch (err) { onError(err instanceof Error ? err.message : String(err)); } }}>
          <Input autoFocus value={edit} onChange={(e) => setEdit(e.target.value)} aria-label={`اسم ${c.name}`} className="h-8 flex-1" />
          <Button size="sm" type="submit">حفظ</Button>
        </form>
      ) : <button type="button" className="flex-1 text-start hover:text-accent" onClick={() => setEdit(c.name)}>{c.name}{c.archived ? " (مؤرشف)" : ""}</button>}
      {c.archived
        ? <Button size="sm" variant="ghost" onClick={() => service.saveCategory({ id: c.id, name: c.name, kind: c.kind, archived: false })}>استعادة</Button>
        : <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف ${c.name}`} onClick={() => service.removeCategory(c.id)}><Icon name="trash" className="size-3.5" /></Button>}
    </li>
  );
}

/* --------------------------------- dialogs -------------------------------- */
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));

function TxDialog({ data, service, tx, kind: k0, onClose }: { data: FData; service: Service; tx?: Transaction; kind?: "income" | "expense" | "transfer"; onClose: () => void }) {
  const accounts = data.accounts.filter((a) => !a.archived || a.id === tx?.accountId || a.id === tx?.toAccountId);
  const [kind, setKind] = useState<"income" | "expense" | "transfer">((tx?.kind as "income") ?? k0 ?? "expense");
  const [amount, setAmount] = useState(minorText(tx?.amount));
  const [accountId, setAccountId] = useState(tx?.accountId ?? accounts[0]?.id ?? "");
  const [toAccountId, setTo] = useState(tx?.toAccountId ?? accounts.find((a) => a.id !== accountId)?.id ?? "");
  const [categoryId, setCategoryId] = useState(tx?.categoryId ?? "");
  const [date, setDate] = useState(tx?.date ?? localDate());
  const [note, setNote] = useState(tx?.note ?? "");
  const [error, setError] = useState("");
  const cats = data.categories.filter((c) => c.kind === kind && (!c.archived || c.id === categoryId));
  const save = async () => {
    const m = parseAmount(amount);
    if (m === null) { setError("اكتب المبلغ"); return; }
    try { await service.record({ id: tx?.id, kind, amount: m, accountId, toAccountId: kind === "transfer" ? toAccountId : null, categoryId: kind === "transfer" ? null : categoryId || null, date, note }); onClose(); } catch (e) { setError(err(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={tx ? "تعديل المعاملة" : "معاملة جديدة"} footer={<>
      {tx && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeTransaction(tx.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={kind} onChange={(v) => { setKind(v); setCategoryId(""); }} items={(Object.keys(KIND_TX) as (keyof typeof KIND_TX)[]).map((x) => ({ value: x, label: KIND_TX[x].label }))} />
        <div className="grid grid-cols-2 gap-3">
          <AmountField label={`المبلغ (${data.settings.currency})`} value={amount} onChange={setAmount} />
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={kind === "income" ? "إلى الحساب" : "من الحساب"}><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          {kind === "transfer"
            ? <Field label="إلى الحساب"><Select value={toAccountId} onChange={(e) => setTo(e.target.value)}>{accounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            : <Field label="التصنيف"><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">بلا تصنيف</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
        </div>
        <Field label="ملاحظة (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {kind === "transfer" && <p className="text-[11px] text-muted">التحويل بين حساباتك لا يُحسب دخلاً ولا مصروفاً.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function AccountDialog({ data, service, account, onClose }: { data: FData; service: Service; account?: Account; onClose: () => void }) {
  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? "cash");
  const [opening, setOpening] = useState(minorText(account?.opening ?? 0));
  const [note, setNote] = useState(account?.note ?? "");
  const [error, setError] = useState("");
  const used = account ? data.txs.some((t) => t.accountId === account.id || t.toAccountId === account.id) : false;
  return (
    <Dialog open onClose={onClose} title={account ? "تعديل الحساب" : "حساب جديد"} footer={<>
      {account && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeAccount(account.id); onClose(); }}><Icon name={used ? "archive" : "trash"} className="size-4" />{used ? "أرشفة" : "حذف"}</Button>}
      {account?.archived && <Button variant="ghost" onClick={async () => { await service.saveAccount({ ...account, archived: false }); onClose(); }}>إلغاء الأرشفة</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button disabled={!name.trim()} onClick={async () => { const o = opening.trim() === "" ? 0 : parseAmount(opening); if (o === null) { setError("رصيد غير صالح"); return; } try { await service.saveAccount({ id: account?.id, name, kind, opening: o, note, archived: account?.archived }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="اسم الحساب"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="النقد، بريد الجزائر CCP، بنك…" /></Field>
        <ChoiceChips value={kind} onChange={setKind} items={(Object.keys(ACCOUNT_KIND_LABEL) as AccountKind[]).map((k) => ({ value: k, label: ACCOUNT_KIND_LABEL[k].label }))} />
        <AmountField label={`الرصيد الافتتاحي (${data.settings.currency})`} value={opening} onChange={setOpening} hint="ما في الحساب الآن، قبل تسجيل أي معاملة" />
        <Field label="ملاحظة (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {used && <p className="text-[11px] text-muted">للحساب معاملات، فيُؤرشف بدل حذفه ليبقى سجله صحيحاً.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function SavingsDialog({ service, pot, onClose }: { service: Service; pot?: Savings; onClose: () => void }) {
  const [name, setName] = useState(pot?.name ?? "");
  const [target, setTarget] = useState(minorText(pot?.target));
  const [note, setNote] = useState(pot?.note ?? "");
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={pot ? "تعديل الادخار" : "ادخار جديد"} footer={<>
      {pot && <Button variant="danger" className="me-auto" onClick={async () => { try { await service.removeSavings(pot.id); onClose(); } catch (e) { setError(err(e)); } }}><Icon name="trash" className="size-4" />حذف</Button>}
      {pot && <Button variant="ghost" onClick={async () => { await service.saveSavings({ ...pot, archived: !pot.archived }); onClose(); }}>{pot.archived ? "إلغاء الأرشفة" : "أرشفة"}</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button disabled={!name.trim()} onClick={async () => { const t = target.trim() === "" ? null : parseAmount(target); if (target.trim() && t === null) { setError("مبلغ غير صالح"); return; } try { await service.saveSavings({ id: pot?.id, name, target: t, note, archived: pot?.archived }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="الاسم"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="صندوق الطوارئ، الحج…" /></Field>
        <AmountField label="المبلغ المستهدف (اختياري)" value={target} onChange={setTarget} />
        <Field label="ملاحظة (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function MoveDialog({ data, service, pot, action, money, onClose }: { data: FData; service: Service; pot: Savings; action: "deposit" | "withdraw"; money: ViewProps["money"]; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(data.accounts.find((a) => !a.archived)?.id ?? "");
  const [date, setDate] = useState(localDate());
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={`${action === "deposit" ? "إيداع في" : "سحب من"} «${pot.name}»`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { const m = parseAmount(amount); if (m === null) { setError("اكتب المبلغ"); return; } try { await service.moveSavings({ savingsId: pot.id, action, amount: m, accountId: accountId || null, date }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <p className="text-xs text-muted">المدخر الآن: {money(savingsBalance(pot.id, data.txs))}</p>
        <div className="grid grid-cols-2 gap-3">
          <AmountField label="المبلغ" value={amount} onChange={setAmount} />
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        <Field label={action === "deposit" ? "من الحساب" : "إلى الحساب"} hint="«بدون»: مال ادخرته خارج حساباتك المسجلة">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">بدون</option>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ObligationDialog({ data, service, ob, direction, onClose }: { data: FData; service: Service; ob?: Obligation; direction?: ObligationDirection; onClose: () => void }) {
  const [dir, setDir] = useState<ObligationDirection>(ob?.direction ?? direction ?? "lent");
  const [party, setParty] = useState(ob?.party ?? "");
  const [amount, setAmount] = useState(minorText(ob?.amount));
  const [date, setDate] = useState(ob?.date ?? localDate());
  const [due, setDue] = useState(ob?.dueDate ?? "");
  const [note, setNote] = useState(ob?.note ?? "");
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={ob ? "تعديل الالتزام" : "التزام مالي"} footer={<>
      {ob && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeObligation(ob.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button disabled={!party.trim()} onClick={async () => { const m = parseAmount(amount); if (m === null) { setError("اكتب المبلغ"); return; } try { await service.saveObligation({ id: ob?.id, direction: dir, party, amount: m, date, dueDate: due || null, note, accountId: accountId || null }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={dir} onChange={setDir} items={[{ value: "lent" as const, label: "مستحق لي (أقرضت)" }, { value: "borrowed" as const, label: "مستحق عليّ (اقترضت)" }]} />
        <Field label="الطرف الآخر"><Input autoFocus value={party} onChange={(e) => setParty(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <AmountField label="المبلغ" value={amount} onChange={setAmount} />
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        <Field label="موعد الاستحقاق (اختياري)" hint="يظهر في التقويم وصفحة اليوم"><Input type="date" value={due} min={date} onChange={(e) => setDue(e.target.value)} /></Field>
        {!ob && (
          <Field label={dir === "lent" ? "خرج المال من حساب (اختياري)" : "دخل المال إلى حساب (اختياري)"} hint="ليس دخلاً ولا مصروفاً؛ يحرّك رصيد الحساب فقط">
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">بدون</option>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          </Field>
        )}
        <Field label="ملاحظة (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function PayDialog({ data, service, ob, money, onClose }: { data: FData; service: Service; ob: Obligation; money: ViewProps["money"]; onClose: () => void }) {
  const st = obligationState(ob, data.txs, localDate());
  const [amount, setAmount] = useState(minorText(st.remaining));
  const [accountId, setAccountId] = useState(data.accounts.find((a) => !a.archived)?.id ?? "");
  const [date, setDate] = useState(localDate());
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={`${ob.direction === "lent" ? "دفعة مستلمة من" : "دفعة مسددة إلى"} ${ob.party}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { const m = parseAmount(amount); if (m === null) { setError("اكتب المبلغ"); return; } try { await service.payObligation({ obligationId: ob.id, amount: m, accountId: accountId || null, date }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <p className="text-xs text-muted">المتبقي: {money(st.remaining)}</p>
        <div className="grid grid-cols-2 gap-3">
          <AmountField label="المبلغ" value={amount} onChange={setAmount} />
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        <Field label={ob.direction === "lent" ? "إلى الحساب" : "من الحساب"}><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">بدون</option>{data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function SettingsDialog({ data, service, onClose }: { data: FData; service: Service; onClose: () => void }) {
  const [currency, setCurrency] = useState(data.settings.currency);
  const [areaId, setAreaId] = useState(data.settings.areaId ?? "");
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title="إعدادات المالية" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { await service.saveSettings({ currency: currency.trim().toUpperCase(), areaId: areaId || null }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="العملة" hint="تغيير العملة يغيّر رمزها فقط ولا يحوّل المبالغ المسجلة">
          <Input list="finance-currencies" dir="ltr" value={currency} onChange={(e) => setCurrency(e.target.value)} />
        </Field>
        <datalist id="finance-currencies">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
        <Field label="مجال الحياة" hint="تظهر المالية وادخارك في صفحة هذا المجال"><Select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">بدون</option><AreaOptions value={areaId || null} /></Select></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
