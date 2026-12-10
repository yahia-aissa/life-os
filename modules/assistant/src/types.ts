import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "assistant";

/** Anthropic Messages API content blocks we use. */
export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

export interface ApiMessage {
  role: "user" | "assistant";
  content: string | ContentBlock[];
}

export interface Conversation extends BaseEntity {
  title: string;
}

export interface ChatMessage extends BaseEntity {
  conversationId: string;
  role: "user" | "assistant";
  /** visible text */
  text: string;
  /** full API messages produced in this turn (for replaying context) */
  api: ApiMessage[];
  actionIds: string[];
}

export interface AiAction extends BaseEntity {
  conversationId: string;
  tool: string;
  input: unknown;
  /** Arabic one-liner shown on the approval card */
  summary: string;
  status: "pending" | "approved" | "rejected" | "failed";
  error?: string;
}

export interface MemoryItem extends BaseEntity {
  text: string;
}

export interface UsageRecord extends BaseEntity {
  date: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cost: number;
  purpose: "chat" | "review" | "capture";
}

export interface AssistantSettings {
  id: "settings";
  apiKey: string;
  chatModel: string;
  quickModel: string;
  /** USD per calendar month; requests stop when reached */
  monthlyCap: number;
  /** read each new reply aloud (this device) */
  autoSpeak?: boolean;
}

export const MODELS = [
  { id: "claude-haiku-5-5", label: "Haiku 5.5 — الأسرع والأرخص" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 — متوازن (مقترح)" },
  { id: "claude-opus-5-5", label: "Opus 5.5 — الأعمق" },
];

declare module "@life-os/kernel" {
  interface KernelEvents {
    "assistant.action.approved": { actionId: string; tool: string };
  }
}
