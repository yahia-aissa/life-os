import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "planning";
export const TASK_ENTITY = "task";

/** 1 = عاجل, 2 = مهم, 3 = عادي, 4 = بدون أولوية */
export type Priority = 1 | 2 | 3 | 4;

export interface Task extends BaseEntity {
  title: string;
  notes?: string;
  status: "todo" | "done";
  priority: Priority;
  /** Local calendar date YYYY-MM-DD, or null for "someday" */
  dueDate: string | null;
  completedAt: string | null;
  tags: string[];
}

// Events this module publishes (see the Module Contract in docs/ARCHITECTURE.md)
declare module "@life-os/kernel" {
  interface KernelEvents {
    "planning.task.completed": { taskId: string; title: string; tags: string[] };
    "planning.task.reopened": { taskId: string };
  }
}
