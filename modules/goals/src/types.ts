import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "goals";
export const GOAL_ENTITY = "goal";
export const PROJECT_ENTITY = "project";

export interface KeyResult {
  id: string;
  title: string;
  start: number;
  current: number;
  target: number;
  unit?: string;
}

export interface Goal extends BaseEntity {
  title: string;
  areaId: string | null;
  /** the reason behind the goal — shown to keep motivation */
  why: string;
  dueDate: string | null;
  status: "active" | "done" | "paused" | "dropped";
  keyResults: KeyResult[];
  focus: boolean;
  order: number;
}

export interface Project extends BaseEntity {
  goalId: string | null;
  title: string;
  status: "next" | "active" | "done";
  dueDate: string | null;
  order: number;
}

export const GOAL_STATUS_LABEL: Record<Goal["status"], string> = {
  active: "نشط",
  done: "مُنجز",
  paused: "متوقف مؤقتاً",
  dropped: "متروك",
};

export const PROJECT_STATUS_LABEL: Record<Project["status"], string> = {
  next: "التالي",
  active: "قيد العمل",
  done: "منجز",
};

declare module "@life-os/kernel" {
  interface KernelEvents {
    "goals.goal.progressed": { goalId: string; title: string; progress: number };
    "goals.goal.completed": { goalId: string; title: string };
  }
}
