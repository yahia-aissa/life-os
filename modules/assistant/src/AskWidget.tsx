import { useNavigateTo } from "@life-os/kernel/react";
import { Button, Card, Icon } from "@life-os/ui";
import { useState, type FormEvent } from "react";

const SUGGESTIONS = ["خطّط يومي", "ما أهم شيء أفعله الآن؟", "راجع أسبوعي"];

/** Today page entry point to the assistant. */
export function AskWidget() {
  const navigate = useNavigateTo();
  const [q, setQ] = useState("");
  const go = (text: string) => navigate(`/assistant?q=${encodeURIComponent(text)}`);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) go(q.trim());
  };
  return (
    <Card className="p-3">
      <form onSubmit={submit} className="flex items-center gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"><Icon name="sparkles" className="size-4" /></span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسأل المساعد أو اطلب منه شيئاً…" aria-label="اسأل المساعد" className="h-10 min-w-0 flex-1 bg-transparent text-sm focus:outline-none" />
        <div className="hidden gap-1.5 sm:flex">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => go(s)} className="rounded-full bg-surface-2 px-3 py-1.5 text-xs text-muted hover:text-ink">{s}</button>
          ))}
        </div>
        <Button type="submit" size="icon" className="size-9" disabled={!q.trim()} aria-label="إرسال"><Icon name="send" className="size-4 -scale-x-100" /></Button>
      </form>
    </Card>
  );
}
