import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "vision";
/** One statement row per person; a fixed id so two devices never create two (see docs/specs/vision.md). */
export const STATEMENT_ID = "main";

export interface LifeValue {
  id: string;
  name: string;
  /** what this value means to me (optional) */
  meaning: string;
}

export interface VisionStatement extends BaseEntity {
  mission: string;
  vision: string;
  values: LifeValue[];
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "vision.statement.saved": { mission: string };
  }
}
