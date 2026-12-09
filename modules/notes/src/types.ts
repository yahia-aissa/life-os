import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "notes";
export const NOTE_ENTITY = "note";

export interface Note extends BaseEntity {
  title: string;
  /** Tiptap/ProseMirror JSON document */
  content: unknown;
  /** Plain text, kept in sync for search, previews and the AI */
  text: string;
  tags: string[];
  /** Titles referenced with [[…]] in the body */
  wikiLinks: string[];
  pinned: boolean;
  /** Quick captures that haven't been processed yet */
  inbox: boolean;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "notes.note.saved": { noteId: string; title: string };
  }
}
