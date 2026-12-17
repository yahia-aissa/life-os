import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "vocal";
/** The training program as one item: calendar blocks and the timer point to it. */
export const PROGRAM_ENTITY = "vocal-program";
export const PROGRAM_ID = "program";
export const PIECE_ENTITY = "nasheed";
export const EXERCISE_ENTITY = "vocal-exercise";
/** One audio/file is at most this many bytes (stored on the device, ADR-0018). */
export const MAX_MEDIA_BYTES = 15 * 1024 * 1024;

export type ExerciseCategory = "voice" | "breath" | "solfege" | "maqam" | "rhythm";
export const EXERCISE_CATEGORIES: { id: ExerciseCategory; label: string; icon: string }[] = [
  { id: "voice", label: "تمارين الصوت", icon: "mic" },
  { id: "breath", label: "التنفس", icon: "wind" },
  { id: "solfege", label: "الصولفاج", icon: "music" },
  { id: "maqam", label: "المقامات", icon: "waves" },
  { id: "rhythm", label: "الإيقاع", icon: "drum" },
];
export const CATEGORY_LABEL = Object.fromEntries(EXERCISE_CATEGORIES.map((c) => [c.id, c.label])) as Record<ExerciseCategory, string>;

/** An exercise of the training program. Its skill is a `practice` link to a learning skill (ADR-0017). */
export interface Exercise extends BaseEntity {
  title: string;
  category: ExerciseCategory;
  description: string;
  /** suggested minutes */
  minutes: number;
  /** in the current program (false = kept aside) */
  active: boolean;
}

export type PieceStatus = "planned" | "learning" | "mastered";
export const PIECE_STATUS_LABEL: Record<PieceStatus, string> = { planned: "مخطط لتعلمه", learning: "قيد التعلم", mastered: "متقن" };

/** A file kept with a nasheed (a reference recording, sheet, lyrics…): the bytes are a media row. */
export interface Attachment { id: string; name: string; mime: string; size: number; mediaId: string }
export interface PieceLink { id: string; title: string; url: string }

export interface Piece extends BaseEntity {
  title: string;
  /** poet / composer / performer, free text */
  author: string;
  maqam: string;
  /** character: حماسي، وجداني، مديح… */
  mood: string;
  status: PieceStatus;
  lyrics: string;
  note: string;
  attachments: Attachment[];
  links: PieceLink[];
}

/** A practice session: minutes, what was practiced, notes; `entryId` = its one calendar time entry. */
export interface PracticeSession extends BaseEntity {
  date: string;
  minutes: number;
  exerciseIds: string[];
  pieceIds: string[];
  note: string;
  entryId: string | null;
}

export type RecordingKind = "performance" | "exercise";
export const RECORDING_KIND_LABEL: Record<RecordingKind, string> = { performance: "أداء", exercise: "تمرين" };

/** A personal recording on a day, to follow progress over time. */
export interface Recording extends BaseEntity {
  date: string;
  title: string;
  kind: RecordingKind;
  pieceId: string | null;
  mediaId: string;
  mime: string;
  size: number;
  /** seconds, when known */
  duration: number | null;
  note: string;
}

/** Audio/file bytes as a data URL. Device-only table (not synced; in backups). */
export interface Media extends BaseEntity {
  data: string;
  mime: string;
  size: number;
}

export interface VocalSettings {
  id: "settings";
  /** life area (default: the built-in «المواهب والهوايات») */
  areaId: string | null;
  habitId: string | null;
  /** artistic skills in the learning module (references) */
  skillIds: string[];
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "vocal.session.logged": { sessionId: string; minutes: number; date: string };
    "calendar.time.tracked": { entryId: string; minutes: number; ref: { type: string; id: string } | null };
  }
}
