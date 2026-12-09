/**
 * Life areas — the shared backbone for goals, habits and analytics.
 * Modules reference areas by id (`areaId`), never by name.
 */
export interface LifeArea {
  id: string;
  name: string;
  icon: string;
}

export const LIFE_AREAS: readonly LifeArea[] = [
  { id: "faith", name: "الإيمان والروح", icon: "heart" },
  { id: "health", name: "الصحة", icon: "zap" },
  { id: "work", name: "العمل", icon: "work" },
  { id: "family", name: "الأسرة", icon: "users" },
  { id: "money", name: "المال", icon: "wallet" },
  { id: "learning", name: "التعلم", icon: "learning" },
];

export function areaById(id: string | null | undefined): LifeArea | undefined {
  return LIFE_AREAS.find((a) => a.id === id);
}
