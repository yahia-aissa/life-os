import { addDays } from "@life-os/kernel";
import { khatmaProgress, union, unionSize, versesIn, TOTAL } from "./engine";
import type { Khatma, Segment, Session } from "./types";

/** The numbers every screen and tool shows — computed once, from the records. */
export function summarize(segments: Segment[], sessions: Session[], khatmas: Khatma[], today: string) {
  const iv = union(segments);
  const memorized = unionSize(iv);
  const active = khatmas.find((k) => !k.completedAt) ?? null;
  const inRange = (from: string, to: string) => sessions.filter((s) => s.date >= from && s.date <= to);
  const verses = (list: Session[], kind: Session["kind"]) => list.filter((s) => s.kind === kind).reduce((t, s) => t + versesIn(s.from, s.to), 0);
  const week = inRange(addDays(today, -6), today);
  const reviewList = segments.filter((s) => s.review).sort((a, b) => (a.mastery === "weak" ? -1 : 0) - (b.mastery === "weak" ? -1 : 0) || (a.lastReviewedAt ?? "").localeCompare(b.lastReviewedAt ?? ""));
  return {
    iv, memorized, memorizedPercent: Math.round((memorized / TOTAL) * 1000) / 10,
    active, activeProgress: active ? khatmaProgress(active.position, false) : null,
    completedKhatmas: khatmas.filter((k) => k.completedAt).length,
    todayRecited: verses(inRange(today, today), "recite"),
    week: { recited: verses(week, "recite"), memorized: verses(week, "memorize"), reviews: week.filter((s) => s.kind === "review").length, sessions: week.length },
    reviewList,
    lastSessions: sessions.slice(0, 5),
  };
}
