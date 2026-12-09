import { localDate } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Card, CardHeader, Icon } from "@life-os/ui";
import { MoodPicker } from "./components";
import { useJournalEntries } from "./hooks";
import { PROMPTS } from "./types";

export function TodayJournalWidget() {
  const { service, entries } = useJournalEntries();
  const today = localDate();
  if (!entries) return null;
  const entry = entries.find((e) => e.date === today);
  const prompt = PROMPTS.find((p) => !entry?.answers[p.id]?.trim());

  return (
    <Card>
      <CardHeader title="يومياتك" icon="edit" action={<AppLink to="/journal" className="text-xs text-accent">فتح</AppLink>} />
      <p className="mb-3 text-sm text-muted">كيف تشعر الآن؟</p>
      <MoodPicker value={entry?.mood ?? null} onChange={(mood) => service.save(today, { mood })} size="sm" />
      <AppLink to="/journal" className="mt-4 block rounded-xl bg-surface-2 p-3 text-sm text-muted transition-colors hover:bg-line">
        <Icon name="quote" className="mb-1 size-4 text-accent" />
        {prompt ? prompt.text : "أجبت عن كل أسئلة اليوم ✨ أضف كتابة حرة؟"}
      </AppLink>
    </Card>
  );
}
