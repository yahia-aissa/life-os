import { cn } from "@life-os/ui";
import { MOODS } from "./types";

export function MoodPicker({ value, onChange, size = "md" }: { value: number | null; onChange: (v: number | null) => void; size?: "sm" | "md" }) {
  return (
    <div className="flex justify-between gap-1" role="radiogroup" aria-label="المزاج">
      {MOODS.map((m) => {
        const on = value === m.value;
        return (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={m.label}
            title={m.label}
            onClick={() => onChange(on ? null : m.value)}
            className={cn(
              "grid place-items-center rounded-xl transition-all",
              size === "md" ? "size-11 text-2xl" : "size-10 text-xl",
              on ? "bg-accent/15 ring-2 ring-accent" : value === null ? "bg-surface-2 hover:bg-line" : "bg-surface-2 opacity-45 hover:opacity-100",
            )}
          >
            {m.emoji}
          </button>
        );
      })}
    </div>
  );
}

export function EnergyPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex h-11 items-end gap-1.5" role="radiogroup" aria-label="الطاقة">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`الطاقة ${n} من 5`}
          onClick={() => onChange(value === n ? null : n)}
          className={cn("flex-1 rounded-md transition-colors", value !== null && n <= value ? "bg-accent" : "bg-surface-2 hover:bg-line")}
          style={{ height: `${30 + n * 14}%` }}
        />
      ))}
    </div>
  );
}

/** Mood over time. Time flows right → left (RTL): the newest point is on the left. */
export function MoodChart({ series }: { series: { date: string; mood: number | null }[] }) {
  const w = 280, h = 90;
  const x = (i: number) => w - (i / Math.max(1, series.length - 1)) * w;
  const y = (m: number) => h - ((m - 1) / 4) * (h - 14) - 7;
  const segments: string[] = [];
  let current = "";
  series.forEach((p, i) => {
    if (p.mood === null) {
      if (current) segments.push(current);
      current = "";
      return;
    }
    current += `${current ? "L" : "M"}${x(i).toFixed(1)},${y(p.mood).toFixed(1)} `;
  });
  if (current) segments.push(current);
  const lastIdx = series.map((p) => p.mood !== null).lastIndexOf(true);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible" role="img" aria-label="المزاج خلال آخر 14 يوماً">
      {[1, 3, 5].map((v) => (
        <g key={v}>
          <line x1={0} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
          <text x={w + 4} y={y(v) + 4} fontSize={12}>{MOODS[v - 1]!.emoji}</text>
        </g>
      ))}
      {segments.map((d) => (
        <path key={d} d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {series.map((p, i) => p.mood !== null && (
        <circle key={p.date} cx={x(i)} cy={y(p.mood)} r={i === lastIdx ? 4.5 : 2.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={i === lastIdx ? 2 : 0}>
          <title>{`${p.date}: ${MOODS[p.mood - 1]!.label}`}</title>
        </circle>
      ))}
    </svg>
  );
}
