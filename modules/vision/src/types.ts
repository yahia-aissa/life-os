import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "vision";

/* ---------------------------------------------------------------------------
 * Sheets: free-text documents with a fixed id each, so two devices never
 * create two of them (docs/specs/vision.md). All live in `vision_statements`.
 * ------------------------------------------------------------------------- */
export const STATEMENT_ID = "main";
export const FUTURE_SELF_ID = "future-self";
export const LEGACY_ID = "legacy";
export type SheetId = typeof STATEMENT_ID | typeof FUTURE_SELF_ID | typeof LEGACY_ID;

/** Values were first kept inside the statement row; they now have their own table (migrated lazily). */
export interface LifeValue {
  id: string;
  name: string;
  meaning: string;
}

export interface VisionStatement extends BaseEntity {
  /** the personal mission (main sheet only; read by the Today widget) */
  mission: string;
  /** legacy: the single "vision" text, migrated to the lifetime vision */
  vision: string;
  /** legacy: migrated to the values table */
  values: LifeValue[];
  /** the other fields of the sheet, by key (see SHEETS) */
  fields?: Record<string, string>;
}

export interface SheetField {
  key: string;
  label: string;
  placeholder: string;
  /** short guiding questions; optional, never required */
  questions: string[];
  icon: string;
}

export interface SheetDef {
  id: SheetId;
  title: string;
  /** history key, see VersionEntry.docKey */
  docKey: string;
  fields: SheetField[];
}

const f = (key: string, label: string, icon: string, placeholder: string, questions: string[]): SheetField => ({ key, label, icon, placeholder, questions });

export const MISSION_SHEET: SheetDef = {
  id: STATEMENT_ID,
  title: "الرسالة الشخصية",
  docKey: "mission",
  fields: [
    f("purpose", "الغاية الكبرى من حياتي", "telescope", "لماذا أنا هنا؟ ما الذي يجعل حياتي ذات معنى؟", ["ما الذي ستندم عليه إن لم تفعله في حياتك؟", "متى شعرت أن لحياتك معنى عميقاً؟"]),
    f("mission", "رسالتي", "compass", "جملة أو جملتان تعود إليهما كلما احترت.", ["ماذا تفعل، ولمن، ولماذا؟", "لو اختصرت حياتك في جملة واحدة، ماذا تكون؟", "ما الذي تتقنه ويحتاجه الناس منك؟"]),
    f("impact", "الأثر الذي أريد تحقيقه", "sprout", "ما الذي يتغيّر في العالم من حولي لأنني عشت؟", ["ماذا تريد أن يقول الناس عنك بعد عشرين سنة؟", "أي مشكلة تتمنى أن تكون جزءاً من حلها؟"]),
    f("forSelf", "ما أقدّمه لنفسي", "user", "كيف أعتني بروحي وجسدي وعقلي؟", ["ما الذي تحتاجه لتبقى متوازناً وقادراً على العطاء؟"]),
    f("forFamily", "ما أقدّمه لعائلتي", "home", "أي أب أو ابن أو زوج أو أخ أريد أن أكون؟", ["كيف تريد أن تتذكرك عائلتك؟"]),
    f("forCommunity", "ما أقدّمه للمجتمع", "users", "خدمتي للناس ومساهمتي في محيطي.", ["أي فئة من الناس تريد أن تخدمها؟ وكيف؟"]),
    f("principles", "المبادئ التي توجّه قراراتي", "shield", "القواعد التي أحتكم إليها حين أختار.", ["ما الخط الأحمر الذي لا تتجاوزه مهما كانت المغريات؟", "كيف تختار حين تتعارض مصلحتان؟"]),
  ],
};

export const FUTURE_SELF_SHEET: SheetDef = {
  id: FUTURE_SELF_ID,
  title: "الهوية المنشودة",
  docKey: "future-self",
  fields: [
    f("traits", "الصفات الشخصية", "heart", "صبور، كريم، هادئ، صادق…", ["ما الصفات التي تعجبك في من تقتدي بهم؟"]),
    f("abilities", "القدرات والمهارات", "brain", "ما الذي أتقنه وأستطيع فعله؟", ["ما المهارة التي لو أتقنتها لتغيّر مسارك؟"]),
    f("behaviors", "السلوكيات والمبادئ", "shield", "كيف أتصرف في يومي ومع الناس؟", ["كيف يتصرف هذا الشخص حين يغضب أو يتعب أو ينجح؟"]),
    f("lifestyle", "نمط الحياة المنشود", "sun", "يومي، بيتي، صحتي، وقتي…", ["صف يوماً عادياً في حياتك المنشودة من الصباح إلى المساء."]),
    f("roles", "الأدوار والمسؤوليات", "users", "ما الأدوار التي أؤديها وكيف أؤديها؟", ["أي دور تريد أن تتقنه أكثر من غيره؟"]),
    f("achievements", "الإنجازات والطموحات", "flag", "ما الذي حققه هذا الشخص؟", ["ما الإنجاز الذي يجعلك تقول: هذا ما كنت أطمح إليه؟"]),
  ],
};

export const LEGACY_SHEET: SheetDef = {
  id: LEGACY_ID,
  title: "الإرث والأثر",
  docKey: "legacy",
  fields: [
    f("family", "الأثر العائلي", "home", "ما الذي أتركه في أبنائي وأهلي؟", ["ما القيم التي تريد أن يحملها أبناؤك من بعدك؟"]),
    f("professional", "الأثر المهني", "work", "ما الذي يبقى من عملي؟", ["ما العمل الذي تفخر أن يحمل اسمك؟"]),
    f("community", "الأثر المجتمعي", "users", "ما الذي تغيّر في مجتمعي بفضل مساهمتي؟", ["من الناس الذين تتمنى أن تكون حياتهم أفضل بسببك؟"]),
    f("knowledge", "الأثر المعرفي", "book", "علم أنشره، كتاب أكتبه، طلاب أعلّمهم…", ["ما المعرفة التي تريد أن تنقلها لغيرك؟"]),
    f("spiritual", "الأثر الروحي والقيمي", "moon", "الصدقة الجارية، والقدوة، والقيم…", ["ما العمل الذي تتمنى أن يبقى أجره بعدك؟"]),
    f("contributions", "المشاريع والمساهمات التي أطمح أن أتركها", "sprout", "وقف، مؤسسة، مبادرة، كتاب…", ["لو امتلكت الوقت والمال، ما المشروع الذي ستبنيه للناس؟"]),
  ],
};

export const SHEETS = [MISSION_SHEET, FUTURE_SELF_SHEET, LEGACY_SHEET] as const;

/* ---------------------------------------------------------------------------
 * Visions by horizon
 * ------------------------------------------------------------------------- */
export type Horizon = "life" | "5y" | "10y" | "20y" | "custom";
/** The lifetime vision has a fixed id (the old single "vision" text migrates into it). */
export const LIFE_VISION_ID = "life";

export const HORIZONS: { value: Exclude<Horizon, "custom">; label: string; years: number | null }[] = [
  { value: "life", label: "رؤية الحياة الشاملة", years: null },
  { value: "5y", label: "بعد 5 سنوات", years: 5 },
  { value: "10y", label: "بعد 10 سنوات", years: 10 },
  { value: "20y", label: "بعد 20 سنة", years: 20 },
];

export interface Vision extends BaseEntity {
  horizon: Horizon;
  /** custom horizon: its own label, e.g. "بعد 3 سنوات" */
  label: string;
  title: string;
  description: string;
  /** YYYY-MM-DD; null for the lifetime vision */
  targetDate: string | null;
  ambitions: string[];
  /** life areas this vision covers (ids from the kernel's areas) */
  areaIds: string[];
  archivedAt: string | null;
}

/* ---------------------------------------------------------------------------
 * Values and roles
 * ------------------------------------------------------------------------- */
export interface CoreValue extends BaseEntity {
  name: string;
  icon: string;
  color: string;
  /** what this value means to me */
  definition: string;
  /** how it shows in practice */
  behaviors: string[];
  order: number;
  areaIds: string[];
  archivedAt: string | null;
}

/** Optional examples offered when adding a value; nothing is created unless the person picks one. */
export const VALUE_EXAMPLES: { name: string; icon: string; color: string }[] = [
  { name: "الإتقان", icon: "star", color: "gold" },
  { name: "الإبداع", icon: "idea", color: "violet" },
  { name: "المسؤولية", icon: "shield", color: "indigo" },
  { name: "التعلم المستمر", icon: "learning", color: "sky" },
  { name: "الأمانة", icon: "heart", color: "emerald" },
  { name: "التوازن", icon: "sun", color: "teal" },
  { name: "الانضباط", icon: "clock", color: "orange" },
];

export interface LifeRole extends BaseEntity {
  name: string;
  icon: string;
  color: string;
  description: string;
  responsibilities: string[];
  ambitions: string[];
  areaId: string | null;
  order: number;
  archivedAt: string | null;
}

export const ROLE_EXAMPLES = ["ابن", "زوج", "أب", "أخ", "صديق", "مسلم", "رائد أعمال", "متعلّم", "عضو في جمعية", "جار"];

/* ---------------------------------------------------------------------------
 * Vision board
 * ------------------------------------------------------------------------- */
export type BoardKind = "image" | "phrase" | "ambition" | "quote" | "goal" | "note";
/** s = 1×1, w = wide 2×1, t = tall 1×2, l = large 2×2 */
export type BoardSize = "s" | "w" | "t" | "l";

export const BOARD_KINDS: { value: BoardKind; label: string; icon: string }[] = [
  { value: "image", label: "صورة ملهمة", icon: "image" },
  { value: "phrase", label: "عبارة شخصية", icon: "chat" },
  { value: "ambition", label: "طموح", icon: "mountain" },
  { value: "quote", label: "اقتباس", icon: "quote" },
  { value: "goal", label: "هدف بصري", icon: "goals" },
  { value: "note", label: "ملاحظة", icon: "notebook" },
];
export const BOARD_SIZES: { value: BoardSize; label: string }[] = [
  { value: "s", label: "صغيرة" },
  { value: "w", label: "عريضة" },
  { value: "t", label: "طويلة" },
  { value: "l", label: "كبيرة" },
];

export interface BoardItem extends BaseEntity {
  kind: BoardKind;
  text: string;
  /** quote author, image caption… */
  caption: string;
  imageId: string | null;
  size: BoardSize;
  color: string;
  order: number;
  visionId: string | null;
  areaId: string | null;
}

/** Pictures live in their own table so lists stay light; a data URL, already downscaled on the device. */
export interface BoardImage extends BaseEntity {
  dataUrl: string;
  width: number;
  height: number;
}

/* ---------------------------------------------------------------------------
 * Strategic review and version history
 * ------------------------------------------------------------------------- */
export type ReviewKind = "annual" | "custom";
export const REVIEW_KIND_LABEL: Record<ReviewKind, string> = { annual: "مراجعة سنوية", custom: "مراجعة مخصصة" };

export const REVIEW_QUESTIONS: { id: string; prompt: string }[] = [
  { id: "still-true", prompt: "هل ما زالت رسالتك تعبّر عنك؟ ما الذي تغيّر فيك منذ كتبتها؟" },
  { id: "closer", prompt: "ما الذي قرّبك من رؤيتك هذه الفترة؟ وما الذي أبعدك عنها؟" },
  { id: "values-lived", prompt: "أي قيمة عشتها بصدق؟ وأي قيمة خالفتها؟ ولماذا؟" },
  { id: "roles", prompt: "أي دور من أدوارك أهملته؟ وأيها أعطيته حقه؟" },
  { id: "proud", prompt: "ما الذي تفخر به؟ وما الذي تريد أن تتوقف عنه؟" },
  { id: "next", prompt: "ما الذي يجب أن يتغيّر في الفترة القادمة ليقترب الشخص الذي تطمح إليه؟" },
];

export interface StrategicReview extends BaseEntity {
  date: string;
  kind: ReviewKind;
  title: string;
  answers: Record<string, string>;
  notes: string;
  decisions: string[];
}

/** A previous state of a document, kept instead of being overwritten. */
export interface VersionEntry extends BaseEntity {
  /** "mission" | "future-self" | "legacy" | "vision:<id>" | "value:<id>" | "role:<id>" */
  docKey: string;
  title: string;
  /** the document's fields at that time (text and lists only) */
  data: Record<string, string | string[]>;
  at: string;
  reason: "edit" | "review";
  reviewId: string | null;
}

/* ---------------------------------------------------------------------------
 * Integration: entity types other modules can link to (relation "serves")
 * ------------------------------------------------------------------------- */
export const VISION_ENTITY = "vision";
export const VALUE_ENTITY = "core-value";
export const ROLE_ENTITY = "life-role";
export const SERVES = "serves";

export type VisionTab = "home" | "mission" | "visions" | "self" | "values" | "roles" | "board" | "legacy" | "review";
export const VISION_TABS: { value: VisionTab; label: string; icon: string }[] = [
  { value: "home", label: "النظرة العامة", icon: "compass" },
  { value: "mission", label: "الرسالة الشخصية", icon: "quote" },
  { value: "visions", label: "الرؤية المستقبلية", icon: "telescope" },
  { value: "self", label: "الهوية المنشودة", icon: "user" },
  { value: "values", label: "القيم والمبادئ", icon: "star" },
  { value: "roles", label: "الأدوار الحياتية", icon: "users" },
  { value: "board", label: "لوحة الرؤية", icon: "image" },
  { value: "legacy", label: "الإرث والأثر", icon: "sprout" },
  { value: "review", label: "المراجعات الاستراتيجية", icon: "history" },
];

declare module "@life-os/kernel" {
  interface KernelEvents {
    "vision.statement.saved": { mission: string };
    "vision.review.completed": { id: string; date: string };
  }
}
