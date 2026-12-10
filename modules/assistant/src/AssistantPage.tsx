import { useKernel, useLiveQuery, useModuleContext, useNavigateTo, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, cn, Field, Icon, Input, Select, speak, speechOutputSupported, stopSpeaking, unlockSpeech, useDictation, useSpeaking } from "@life-os/ui";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AiError, errorText, type KeyState } from "./provider";
import { createAssistantService } from "./service";
import { MODELS, MODULE_ID, type AiAction, type ChatMessage } from "./types";

const OPEN_IN: Record<string, { path: string; label: string }> = {
  planning: { path: "/tasks", label: "المهام" },
  habits: { path: "/habits", label: "العادات" },
  calendar: { path: "/calendar", label: "التقويم" },
  goals: { path: "/goals", label: "الأهداف" },
  notes: { path: "/notes", label: "الملاحظات" },
  learning: { path: "/learning", label: "التعلم" },
};

const QUICK = ["خطّط يومي", "راجع أسبوعي", "ماذا أقرأ بعد؟", "لماذا أتأخر في أهدافي؟", "ما العادة التي تحتاج انتباهاً؟"];

export function useAssistant() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createAssistantService(ctx), [ctx]);
}

/** Minimal, safe rendering: paragraphs, bullet lines and **bold**. */
function RichText({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>));
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={`l${blocks.length}`} className="list-disc space-y-1 ps-5 marker:text-accent">{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const line of text.split("\n")) {
    const m = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) { list.push(m[1]!); continue; }
    flush();
    if (line.trim()) blocks.push(<p key={`p${blocks.length}`}>{inline(line.replace(/^#+\s*/, ""))}</p>);
  }
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

export function AssistantPage() {
  const service = useAssistant();
  const kernel = useKernel();
  const [conversationId, setConversationId] = useState<string | null>(null);
  /** the conversation waiting for "delete?" confirmation */
  const [deleting, setDeleting] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; kind?: string } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  /** null while checking; true when running on the viewer's Claude account (hosted page) */
  const [hosted, setHosted] = useState<boolean | null>(null);
  /** the account's key on the server (standalone app); null while checking or without a server */
  const [keyState, setKeyState] = useState<KeyState | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const gateway = service.gateway();

  const data = useLiveQuery(async () => {
    const [settings, conversations, memory, cost] = await Promise.all([service.getSettings(), service.conversations.list(), service.memory.list(), service.monthCost()]);
    const msgs = conversationId ? (await service.messages.list((m) => m.conversationId === conversationId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [];
    const actionIds = msgs.flatMap((m) => m.actionIds);
    const actions = (await Promise.all(actionIds.map((id) => service.actions.get(id)))).filter((a): a is AiAction => !!a);
    return { settings, conversations: conversations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), memory, cost, msgs, actions };
  }, [service, conversationId]);

  // voice: speak into the box (review, then send); replies can be read aloud
  const typedBefore = useRef("");
  const dictation = useDictation({
    onText: (finalText, interim) => setText([typedBefore.current, finalText, interim].filter(Boolean).join(" ")),
  });
  const toggleMic = () => {
    if (!dictation.listening) typedBefore.current = text.trim();
    dictation.toggle();
  };
  useEffect(() => () => stopSpeaking(), []);

  const send = async (value: string) => {
    if (!value.trim() || busy) return;
    unlockSpeech();
    if (dictation.listening) dictation.stop();
    setBusy(true);
    setError(null);
    setText("");
    try {
      const names = kernel.modules.map((m) => m.name);
      const r = await service.send(conversationId, value.trim(), kernel.aiTools(), names);
      setConversationId(r.conversationId);
      if ((await service.getSettings()).autoSpeak) {
        const reply = await service.messages.get(r.messageId);
        if (reply?.text) speak(reply.id, reply.text);
      }
    } catch (e) {
      setError({ message: errorText(e), kind: e instanceof AiError ? e.kind : undefined });
      setText(value);
      if (e instanceof AiError && (e.kind === "no-key" || e.kind === "auth")) {
        setShowSettings(true);
        if (gateway) void gateway.keyStatus().then(setKeyState, () => undefined);
      }
    } finally {
      setBusy(false);
    }
  };

  // ?q=… from the Today widget starts a conversation
  const [q, setQ] = useQueryParam("q");
  const started = useRef(false);
  useEffect(() => {
    if (q && data && !started.current) {
      started.current = true;
      setQ(null);
      void send(q);
    }
  }, [q, data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // note: scrollIntoView returns a Promise in modern browsers — never return it from an effect
    void bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [data?.msgs.length, busy]);

  useEffect(() => {
    let alive = true;
    void service.usesHostedClaude().then((h) => alive && setHosted(h));
    return () => { alive = false; };
  }, [service, data?.settings.apiKey]);

  useEffect(() => {
    if (!gateway) return;
    let alive = true;
    void gateway.keyStatus().then((k) => alive && setKeyState(k), () => alive && setKeyState({ state: "none" }));
    return () => { alive = false; };
  }, [gateway]);

  if (!data) return null;
  const noKey = !data.settings.apiKey && (gateway ? !!keyState && keyState.state !== "set" : hosted === false);

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-accent text-on-accent"><Icon name="sparkles" /></span>
          <div className="flex-1">
            <h1 className="text-lg font-bold">المساعد</h1>
            <p className="text-xs text-muted">يرى مهامك وعاداتك وأهدافك وملاحظاتك — ولا يغيّر شيئاً دون موافقتك.</p>
          </div>
          {speechOutputSupported() && (
            <Button
              variant="ghost"
              size="icon"
              className={cn("size-9", data.settings.autoSpeak && "text-accent")}
              aria-pressed={!!data.settings.autoSpeak}
              aria-label={data.settings.autoSpeak ? "قراءة الردود بصوت عالٍ: مفعّلة" : "قراءة الردود بصوت عالٍ: متوقفة"}
              title={data.settings.autoSpeak ? "الردود تُقرأ بصوت عالٍ — اضغط للإيقاف" : "اقرأ الردود بصوت عالٍ"}
              onClick={() => { unlockSpeech(); if (data.settings.autoSpeak) stopSpeaking(); void service.saveSettings({ autoSpeak: !data.settings.autoSpeak }); }}
            >
              <Icon name={data.settings.autoSpeak ? "volume" : "volume-off"} className="size-4" />
            </Button>
          )}
          {conversationId && <Button variant="ghost" size="sm" onClick={() => setConversationId(null)}><Icon name="plus" className="size-4" />محادثة جديدة</Button>}
        </div>

        <div className="flex-1 space-y-5">
          {data.msgs.length === 0 && (
            <Card className="text-center">
              <p className="mb-1 text-base font-semibold">كيف أساعدك اليوم؟</p>
              <p className="mx-auto max-w-md text-sm leading-7 text-muted">أستطيع تخطيط يومك حول مواعيدك وأوقات الصلاة، مراجعة أسبوعك، إضافة مهام وعادات، والبحث في ملاحظاتك. كل تغيير أقترحه يظهر لك لتوافق عليه أولاً.</p>
            </Card>
          )}
          {data.msgs.map((m) => (
            <MessageView key={m.id} m={m} actions={data.actions.filter((a) => m.actionIds.includes(a.id))} />
          ))}
          {busy && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl rounded-ss-md border border-line bg-surface px-4 py-3 text-sm text-muted">
                <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${i * 120}ms` }} />)}</span>
                يقرأ بياناتك ويفكر…
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">
              {error.message}
            </div>
          )}
          <div ref={bottom} />
        </div>

        <div className="sticky bottom-24 mt-6 pb-2 pt-2 md:bottom-3">
          <div className="mb-2 flex flex-wrap gap-2">
            {QUICK.map((c) => (
              <button key={c} type="button" disabled={busy} onClick={() => send(c)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent/40 hover:text-ink disabled:opacity-50">{c}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="glass flex items-end gap-2 rounded-3xl border border-line p-2 shadow-[0_20px_50px_-24px_rgb(0_0_0/0.9)] focus-within:border-accent/60">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
              rows={1}
              placeholder={noKey ? "أضف مفتاح API من الإعدادات لتبدأ…" : dictation.listening ? "أستمع إليك… تكلّم ثم اضغط إيقاف" : "اكتب أو تكلّم… «أضف عادة شرب الماء 8 أكواب يومياً»"}
              aria-label="رسالة إلى المساعد"
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-sm leading-6 focus:outline-none"
            />
            {dictation.supported && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn("size-10 shrink-0", dictation.listening && "animate-pulse bg-danger/15 text-danger hover:bg-danger/20 hover:text-danger")}
                aria-pressed={dictation.listening}
                aria-label={dictation.listening ? "إيقاف الاستماع" : "تكلّم بدل الكتابة"}
                title={dictation.listening ? "إيقاف الاستماع" : "تكلّم بدل الكتابة"}
                disabled={busy}
                onClick={toggleMic}
              >
                <Icon name={dictation.listening ? "stop" : "mic"} className="size-4" />
              </Button>
            )}
            <Button type="submit" size="icon" className="size-10" disabled={busy || !text.trim()} aria-label="إرسال"><Icon name="send" className="size-4 -scale-x-100" /></Button>
          </form>
          {dictation.error && <p role="alert" className="mt-2 px-2 text-xs text-danger">{dictation.error}</p>}
        </div>
      </div>

      <div className="space-y-4">
        {(noKey || showSettings) && <SettingsCard onDone={() => setShowSettings(false)} keyState={keyState} onKeyState={setKeyState} />}
        {hosted && !showSettings && (
          <Card className="bg-accent/5">
            <p className="text-sm font-semibold text-accent">يعمل عبر حسابك في Claude</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">لا حاجة لمفتاح API ولا تكلفة إضافية. عند أول طلب سيُطلب منك السماح للتطبيق بسؤال Claude.</p>
          </Card>
        )}
        <MemoryCard />
        <Card>
          <p className="mb-3 text-sm font-semibold">المحادثات</p>
          {data.conversations.length === 0 ? <p className="text-xs text-muted">لا محادثات بعد.</p> : (
            <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
              {data.conversations.map((c) => (
                <li key={c.id}>
                  {deleting === c.id ? (
                    <div className="flex items-center gap-2 rounded-lg bg-danger/10 px-2 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-xs" title={c.title}>حذف هذه المحادثة؟</span>
                      <Button size="sm" variant="danger" onClick={async () => {
                        await service.removeConversation(c.id);
                        if (c.id === conversationId) setConversationId(null);
                        setDeleting(null);
                      }}>حذف</Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleting(null)}>إلغاء</Button>
                    </div>
                  ) : (
                    <div className={cn("group flex items-center rounded-lg", c.id === conversationId ? "bg-accent/10" : "hover:bg-surface-2")}>
                      <button type="button" onClick={() => setConversationId(c.id)} className={cn("min-w-0 flex-1 truncate px-2 py-1.5 text-start", c.id === conversationId ? "text-accent" : "text-muted")}>{c.title}</button>
                      <button type="button" onClick={() => setDeleting(c.id)} aria-label={`حذف المحادثة: ${c.title}`} title="حذف المحادثة" className="me-1 grid size-9 shrink-0 place-items-center rounded-md md:size-7 text-muted opacity-60 transition-opacity hover:bg-danger/10 hover:text-danger hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100">
                        <Icon name="trash" className="size-3.5" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {!hosted && <Card>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">الاستهلاك هذا الشهر</p>
            {!noKey && !showSettings && <Button variant="ghost" size="sm" onClick={() => setShowSettings(true)}><Icon name="settings" className="size-3.5" /></Button>}
          </div>
          <p className="mt-1 text-2xl font-bold">{data.cost.toFixed(2)}$</p>
          <p className="text-xs text-muted">من سقف {data.settings.monthlyCap}$ · {MODELS.find((m) => m.id === data.settings.chatModel)?.label.split(" —")[0]}</p>
        </Card>}
      </div>
    </div>
  );
}

/** Reads one reply aloud, or stops it. */
function ListenButton({ id, text }: { id: string; text: string }) {
  const playing = useSpeaking() === id;
  if (!speechOutputSupported()) return null;
  return (
    <button
      type="button"
      onClick={() => (playing ? stopSpeaking() : speak(id, text))}
      className={cn("-mt-1 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-surface-2", playing ? "text-accent" : "text-muted hover:text-ink")}
    >
      <Icon name={playing ? "stop" : "volume"} className="size-3.5" />
      {playing ? "إيقاف القراءة" : "استمع"}
    </button>
  );
}

function MessageView({ m, actions }: { m: ChatMessage; actions: AiAction[] }) {
  const service = useAssistant();
  const navigate = useNavigateTo();
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-se-md bg-accent px-4 py-3 text-sm leading-7 text-on-accent">{m.text}</div>
      </div>
    );
  }
  const pending = actions.filter((a) => a.status === "pending");
  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[92%] space-y-3">
        <div className="rounded-2xl rounded-ss-md border border-line bg-surface px-4 py-3 text-sm leading-7"><RichText text={m.text} /></div>
        {m.text && <ListenButton id={m.id} text={m.text} />}
        {actions.length > 0 && (
          <Card className="border-accent/40 p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="check" className="size-4 text-accent" />تغييرات مقترحة</p>
              {pending.length > 0 ? <Badge tone="warn">بانتظار موافقتك</Badge> : <Badge tone="accent">تمت المراجعة</Badge>}
            </div>
            <ul className="space-y-2 text-sm">
              {actions.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2">
                  <span className={cn("flex-1", a.status === "rejected" && "text-faint line-through")}>{a.summary}</span>
                  {a.status === "pending" ? (
                    <span className="flex gap-1">
                      <Button size="sm" onClick={() => service.approve(a.id)}><Icon name="check" className="size-3.5" />موافقة</Button>
                      <Button size="sm" variant="ghost" onClick={() => service.reject(a.id)}>رفض</Button>
                    </span>
                  ) : (
                    <Badge tone={a.status === "approved" ? "accent" : a.status === "failed" ? "danger" : "neutral"}>{a.status === "approved" ? "نُفِّذ" : a.status === "failed" ? `فشل` : "مرفوض"}</Badge>
                  )}
                </li>
              ))}
            </ul>
            {pending.length > 1 && (
              <div className="mt-3 flex gap-2 border-t border-line pt-3">
                <Button size="sm" onClick={async () => { for (const a of pending) await service.approve(a.id); }}><Icon name="check" className="size-4" />اعتماد الكل ({pending.length})</Button>
                <Button size="sm" variant="ghost" onClick={async () => { for (const a of pending) await service.reject(a.id); }}>رفض الكل</Button>
              </div>
            )}
            {actions.some((a) => a.status === "approved") && (
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                {[...new Set(actions.filter((a) => a.status === "approved").map((a) => a.tool.split("_")[0]!))].map((mod) => {
                  const target = OPEN_IN[mod];
                  return target ? <button key={mod} type="button" className="text-accent" onClick={() => navigate(target.path)}>فتح {target.label} ←</button> : null;
                })}
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function SettingsCard({ onDone, keyState, onKeyState }: { onDone: () => void; keyState: KeyState | null; onKeyState: (k: KeyState) => void }) {
  const service = useAssistant();
  const settings = useLiveQuery(() => service.getSettings(), [service]);
  const [key, setKey] = useState<string | null>(null);
  if (!settings) return null;
  const gateway = service.gateway();
  return (
    <Card className="border-accent/40">
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon name="settings" className="size-4 text-accent" />إعداد المساعد</p>
      <div className="space-y-3">
        {gateway && !settings.apiKey ? (
          <AccountKey keyState={keyState} onKeyState={onKeyState} />
        ) : (
          <Field label="مفتاح Claude API" hint="يُحفظ على هذا الجهاز فقط ويُرسل مباشرة إلى Anthropic. أنشئه من platform.claude.com ← API Keys.">
            <Input type="password" value={key ?? settings.apiKey} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" dir="ltr" autoComplete="off" />
          </Field>
        )}
        <Field label="النموذج">
          <Select value={settings.chatModel} onChange={(e) => service.saveSettings({ chatModel: e.target.value })}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="سقف الإنفاق الشهري ($)">
          <Input type="number" min={0} step={1} value={settings.monthlyCap} onChange={(e) => service.saveSettings({ monthlyCap: Math.max(0, Number(e.target.value)) })} />
        </Field>
        <Button className="w-full" variant={gateway && !settings.apiKey ? "subtle" : "primary"} onClick={async () => { if (key !== null) await service.saveSettings({ apiKey: key.trim() }); setKey(null); onDone(); }}>
          {gateway && !settings.apiKey ? "تم" : "حفظ"}
        </Button>
      </div>
    </Card>
  );
}

/** The key kept in the user's account on the server: entered once, used on every device. */
function AccountKey({ keyState, onKeyState }: { keyState: KeyState | null; onKeyState: (k: KeyState) => void }) {
  const service = useAssistant();
  const navigate = useNavigateTo();
  const gateway = service.gateway()!;
  const [value, setValue] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: "save" | "remove") => {
    setBusy(what);
    setError(null);
    try {
      const next = what === "save" ? await gateway.saveKey(value) : await gateway.removeKey();
      onKeyState(next);
      setValue("");
      setReplacing(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  if (!keyState) return <p className="text-xs text-muted">جارٍ التحقق من مفتاح حسابك…</p>;
  if (keyState.state === "signed-out") {
    return (
      <div className="space-y-2 text-xs leading-relaxed text-muted">
        <p>سجّل الدخول إلى حسابك أولاً: يُحفظ مفتاح Claude API في حسابك مرة واحدة ويعمل على كل أجهزتك.</p>
        <Button size="sm" variant="subtle" onClick={() => navigate("/settings")}>فتح الحساب</Button>
      </div>
    );
  }
  if (keyState.state === "set" && !replacing) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium">مفتاح Claude API</p>
        <p className="flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-2 text-xs text-accent">
          <Icon name="check" className="size-4 shrink-0" />
          <span>محفوظ في حسابك ويعمل على كل أجهزتك{keyState.hint && <> (ينتهي بـ <span dir="ltr">{keyState.hint}</span>)</>}.</span>
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setReplacing(true)}>تغيير المفتاح</Button>
          <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => void run("remove")}>{busy === "remove" ? "جارٍ الحذف…" : "حذف"}</Button>
        </div>
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>
    );
  }
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) void run("save"); }}>
      <Field label="مفتاح Claude API" hint="الصقه مرة واحدة: نتحقق منه مع Anthropic ثم يُحفظ مشفّراً في حسابك ويعمل على كل أجهزتك. أنشئه من platform.claude.com ← API Keys.">
        <Input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="sk-ant-…" dir="ltr" autoComplete="off" />
      </Field>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy !== null || !value.trim()}>{busy === "save" ? "جارٍ التحقق من المفتاح…" : "حفظ في حسابي"}</Button>
        {replacing && <Button type="button" size="sm" variant="ghost" onClick={() => { setReplacing(false); setError(null); }}>إلغاء</Button>}
      </div>
    </form>
  );
}

function MemoryCard() {
  const service = useAssistant();
  const memory = useLiveQuery(() => service.memory.list(), [service]) ?? [];
  const [text, setText] = useState("");
  return (
    <Card>
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon name="brain" className="size-4 text-accent" />ما يعرفه عنك</p>
      {memory.length === 0 ? <p className="mb-2 text-xs text-muted">أخبر المساعد بتفضيلاتك (متى تركّز، أيام عطلتك…) أو أضفها هنا.</p> : (
        <ul className="mb-2 space-y-1.5 text-xs leading-relaxed text-muted">
          {memory.map((m) => (
            <li key={m.id} className="group flex items-start gap-1.5">
              <span className="mt-1.5 size-1 shrink-0 rounded-full bg-accent" />
              <span className="flex-1">{m.text}</span>
              <button type="button" aria-label="حذف" className="text-faint opacity-0 hover:text-danger group-hover:opacity-100" onClick={() => service.forget(m.id)}><Icon name="close" className="size-3" /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={async (e) => { e.preventDefault(); if (text.trim()) { await service.remember(text); setText(""); } }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="+ أضف معلومة" className="h-9 text-xs" />
      </form>
    </Card>
  );
}
