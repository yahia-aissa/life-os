#!/usr/bin/env python3
"""
Builds modules/adhkar/src/data/hisn.ts — adhkar and duas from «حصن المسلم» (Saʿīd ibn
ʿAlī ibn Wahf al-Qaḥṭānī). Only texts confirmed by a second, independent digitisation are
kept; everything else is left out and listed (see docs/specs/adhkar.md).

Inputs (data files only, nothing executed):
  ADH  rn0x/Adhkar-json  adhkar.json — vocalised texts and repeat counts as on hisnmuslim.com
  HISN rn0x/hisn_almuslim_json hisn_almuslim.json — a separate digitisation of the whole book
  SEEN Seen-Arabic/Morning-And-Evening-Adhkar-DB result/ar.json — morning/evening, with the
       book's takhrīj for every item
Rules
  * Texts are compared with diacritics, punctuation and letter-shape variants (أ/إ/آ/ٱ→ا…) removed.
  * Parenthesised repetition notes («(ثلاث مرات)», «(مائة مرة إذا أصبح)») are not part of the
    dhikr; they are removed before comparing and shown apart as the source's note.
  * An evening wording (SEEN type 2) is kept only when its morning wording is confirmed and the
    only differences are the morning/evening words the book itself names (أصبح/أمسى…).
  * Quranic passages are not shown as text (a reader of Warsh reads them from his muṣḥaf); they
    appear as a reference card (surah names, count, the source's note).
Usage: python3 -I build-adhkar-data.py <adhkar.json> <hisn_almuslim.json> <seen_ar.json> <out.ts>
"""
import hashlib, json, re, sys

adh_p, hisn_p, seen_p, out = sys.argv[1:5]
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
ADH = json.load(open(adh_p, encoding="utf8")); HISN = json.load(open(hisn_p, encoding="utf8")); SEEN = json.load(open(seen_p, encoding="utf8"))

HARAKAT = re.compile(r"[\u064B-\u065F\u0670\u0640]")
NOTE_WORDS = re.compile(r"مرة|مره|مرات|ثلاث|اربع|أربع|سبع|عشر|مائة|مائه|اذا اصبح|إذا أصبح|اذا امسى|إذا أمسى|بعد صلاة|بعد كل صلاة")
PAREN = re.compile(r"\(([^()]*)\)")
def _is_note(inner): return bool(NOTE_WORDS.search(HARAKAT.sub("", inner)))
def notes(s): return [HARAKAT.sub("", m).strip() if False else m.strip() for m in PAREN.findall(s.replace("((", "").replace("))", "")) if _is_note(m)]
def strip_notes(s):
    s = s.replace("((", "\u2061").replace("))", "\u2062")  # protect the book's quote marks
    s = PAREN.sub(lambda m: " " if _is_note(m.group(1)) else m.group(0), s)
    return s.replace("\u2061", "((").replace("\u2062", "))")
def norm(s):
    s = strip_notes(s)
    s = re.sub(r"[ً-ٰٟۖ-ۭـ]", "", s)
    for a, b in [("أ","ا"),("إ","ا"),("آ","ا"),("ٱ","ا"),("ى","ي"),("ة","ه"),("ؤ","و"),("ئ","ي"),("ﷺ","صلي الله عليه وسلم")]: s = s.replace(a, b)
    s = re.sub(r"[^ء-ي]", "", s)
    # repetition words written without brackets in one digitisation and with them in the other
    return re.sub(r"(ثلاثاوثلاثين|اربعاوثلاثين|ثلاثمرات|مرهواحده|ثلاثا|اربعا|سبعا|عشرا|مايهمره)", "", s)
def strip_trailing_notes(s):
    """Only notes at the end leave the text; a note in the middle (say this three times, then…) stays where the source puts it."""
    while True:
        t = s.rstrip(" .))»")
        m = re.search(r"\(([^()]*)\)\s*$", t)
        if not m or not _is_note(m.group(1)): return s
        s = t[:m.start()]
def clean(s):
    s = strip_trailing_notes(s.replace("((", "").replace("))", "")).replace("«", "").replace("»", "")
    s = re.sub(r"\s+", " ", s).strip(" .")
    if s.startswith("(") and s.count("(") > s.count(")"): s = s[1:].strip()
    if s.endswith(")") and s.count(")") > s.count("("): s = s[:-1].strip()
    if s.startswith("(") and s.endswith(")") and s.count("(") == 1: s = s[1:-1].strip()
    return s

HISN_SET = {norm(t) for v in HISN.values() for t in v["text"]}
ADH_SET = {norm(x["text"]) for c in ADH for x in c["array"]}
EVE = [("امسينا","T1"),("اصبحنا","T1"),("امسي","T2"),("اصبح","T2"),("امسيت","T3"),("اصبحت","T3"),("الليله","T4"),("اليوم","T4"),("هذه","T5"),("هذا","T5"),("بعدها","T6"),("بعده","T6"),("المصير","T7"),("النشور","T7")]
def eve_key(s):
    w = re.sub(r"[ً-ٰٟـ]", "", strip_notes(s))
    for a, b in [("أ","ا"),("إ","ا"),("آ","ا"),("ى","ي"),("ة","ه")]: w = w.replace(a, b)
    toks = re.sub(r"[^ء-ي ]", " ", w).split()
    m = dict(EVE)
    return " ".join(m.get(re.sub(r"^(و|ب|ف)", "", t), m.get(t, t)) if re.sub(r"^(و|ب|ف)", "", t) in m or t in m else t for t in toks)

items, dropped = {}, []
def add(i): items[i["id"]] = i; return i["id"]

# --- morning & evening (SEEN, with takhrij) ---
QURAN_SEEN = {2: "آية الكرسي", 3: "آخر آيتين من سورة البقرة", 4: "سورة الإخلاص", 5: "سورة الفلق", 6: "سورة الناس"}
morning, evening, verified_morning = [], [], {}
for x in sorted(SEEN, key=lambda x: x["order"]):
    o = x["order"]; base = {"count": x["count"], "takhrij": x["source"].strip(" ،\n"), "fadl": (x.get("fadl") or "").strip(), "source": "حصن المسلم — أذكار الصباح والمساء"}
    if o in QURAN_SEEN:
        it = {**base, "id": f"me-{o}", "quran": QURAN_SEEN[o], "text": "", "fadl": re.sub(r"\[[^\]]*\]\s*", "", base["fadl"])}
    else:
        n = norm(x["content"]); ok = n in ADH_SET or n in HISN_SET
        if not ok and x["type"] == 2:
            prev = next((y for y in SEEN if y["order"] == o - 1 and y["type"] == 1), None)
            ok = bool(prev and verified_morning.get(prev["order"]) and eve_key(prev["content"]) == eve_key(x["content"]))
        if not ok:
            # the book's own text ends with a repetition note: same text once the note is removed
            pool = [strip_notes(y["text"]) for y in ADH[0]["array"]]
            ok = any(norm(p) == n or norm(p).startswith(n) and len(norm(p)) - len(n) < 30 and re.search(r"(مر|مائه|عشر|ثلاث|اربع|سبع|اذا)", norm(p)[len(n):]) for p in pool)
        if not ok: dropped.append(("أذكار الصباح والمساء", x["content"][:60])); continue
        if x["type"] == 1: verified_morning[o] = True
        it = {**base, "id": f"me-{o}", "text": clean(x["content"]), "note": (x.get("count_description") or "").strip()}
    add(it)
    if x["type"] in (0, 1): morning.append(it["id"])
    if x["type"] in (0, 2): evening.append(it["id"])

# --- chapters from ADH, each item confirmed by HISN ---
QURAN_LABELS = [("قلهواللهاحد", "سورة الإخلاص والمعوذتان"), ("الحيالقيوم", "آية الكرسي"), ("امنالرسول", "آخر آيتين من سورة البقرة"), ("انفيخلق", "خواتيم سورة آل عمران"), ("المتنزيل", "سورة السجدة وسورة الملك")]
def chapter(cid, prefix, allow_quran=False):
    c = next(c for c in ADH if c["id"] == cid); name = re.sub(r"\s+", " ", c["category"]).strip().replace("ُ", ""); ids = []
    for x in c["array"]:
        raw = x["text"]; n = norm(raw)
        if "﴿" in raw:
            if not allow_quran: dropped.append((name, "(قرآن) " + raw[:40])); continue
            label = next((l for k, l in QURAN_LABELS if k in n), None)
            if not label: dropped.append((name, raw[:60])); continue
            it = {"id": f"{prefix}-{cid}-{x['id']}", "text": "", "quran": label, "count": x["count"], "note": "، ".join(notes(raw)), "source": f"حصن المسلم — {name}"}
        else:
            if n not in HISN_SET: dropped.append((name, raw[:60])); continue
            it = {"id": f"{prefix}-{cid}-{x['id']}", "text": clean(raw), "count": x["count"], "note": "، ".join(notes(raw)), "source": f"حصن المسلم — {name}"}
        ids.append(add(it))
    return name, ids

sleep = chapter(2, "a", True)[1]; waking = chapter(3, "a", True)[1]; prayer = chapter(27, "a", True)[1]
_, tasbih = chapter(130, "a")
daily = [i for i in morning if items[i]["count"] >= 10] + tasbih

COLLECTIONS = [
    ("morning", "أذكار الصباح", "sun", morning), ("evening", "أذكار المساء", "moon", evening),
    ("sleep", "أذكار النوم", "moon", sleep), ("waking", "أذكار الاستيقاظ", "sun", waking),
    ("prayer", "الأذكار بعد السلام من الصلاة", "clock", prayer), ("daily", "أذكار اليوم والليلة", "sparkles", daily),
]
TOPICS = [
    ("distress", "الهم والكرب والشدائد", [34, 35, 36, 37, 38, 39, 43, 46, 53]),
    ("faith", "الإيمان والاستغفار ووساوس الشيطان", [40, 42, 44, 45, 92, 94]),
    ("debt", "الدين والرزق", [41]),
    ("prayer", "الصلاة والقنوت", [18, 19, 20, 21, 22, 24, 25, 26, 32]),
    ("purity", "الوضوء والأذان", [6, 7, 13]),
    ("home", "البيت واللباس والخلاء", [4, 5, 8, 15, 16, 17]),
    ("food", "الطعام والصيام", [68, 69, 70, 71, 72, 73, 74, 75, 76]),
    ("travel", "السفر", [96, 97, 99, 101, 102, 103, 104, 105]),
    ("illness", "المرض والعيادة والجنائز", [49, 51, 52, 55, 56, 58, 59, 60]),
    ("nature", "المطر والريح والهلال", [61, 62, 63, 64, 65, 66, 67]),
    ("people", "المعاملة والمجالس والتهاني", [47, 77, 78, 79, 80, 82, 83, 85, 86, 87, 89, 90, 91, 93, 108, 114, 122, 123]),
    ("body", "الوجع والعين والفزع", [124, 125, 126, 128]),
    ("hajj", "الحج والعمرة", [115, 116, 121]),
]
topics = []
for tid, tname, cids in TOPICS:
    chs = [(n, ids) for n, ids in (chapter(c, "d") for c in cids) if ids]
    topics.append({"id": tid, "name": tname, "chapters": [{"name": n, "items": ids} for n, ids in chs]})

assert len(morning) >= 20 and len(evening) >= 20 and sleep and waking and prayer, "core collections incomplete"
assert all(items[i]["text"] or items[i].get("quran") for i in items)

ts = f"""/* GENERATED by modules/adhkar/scripts/build-adhkar-data.py — do not edit by hand.
 *
 * «حصن المسلم من أذكار الكتاب والسنة» — سعيد بن علي بن وهف القحطاني.
 * Texts as published on hisnmuslim.com (vocalised); each kept text matches a second, independent
 * digitisation (the whole book, or the morning/evening database with the book's takhrīj).
 * Quranic passages are references, not text. {len(dropped)} unconfirmed items were left out.
 * ADH  rn0x/Adhkar-json adhkar.json                              sha256 {sha(adh_p)}
 * HISN rn0x/hisn_almuslim_json hisn_almuslim.json                sha256 {sha(hisn_p)}
 * SEEN Seen-Arabic/Morning-And-Evening-Adhkar-DB result/ar.json  sha256 {sha(seen_p)}
 */
export interface Dhikr {{
  id: string;
  /** the text (empty for a Quranic passage) */
  text: string;
  /** a Quranic passage: read from the muṣḥaf */
  quran?: string;
  count: number;
  /** the source's own note (repetitions, when to say it) */
  note?: string;
  /** book and chapter */
  source: string;
  /** the book's takhrīj (morning/evening) */
  takhrij?: string;
  /** the virtue stated in the source */
  fadl?: string;
}}
export const BOOK = "حصن المسلم من أذكار الكتاب والسنة — سعيد بن علي بن وهف القحطاني";
export const ITEMS: Record<string, Dhikr> = {json.dumps(items, ensure_ascii=False, indent=0)};
export const COLLECTIONS: {{ id: string; name: string; icon: string; items: string[] }}[] = {json.dumps([{"id": i, "name": n, "icon": ic, "items": ids} for i, n, ic, ids in COLLECTIONS], ensure_ascii=False)};
export const TOPICS: {{ id: string; name: string; chapters: {{ name: string; items: string[] }}[] }}[] = {json.dumps(topics, ensure_ascii=False)};
"""
open(out, "w", encoding="utf8").write(ts)
open(out.replace(".ts", ".dropped.txt"), "w", encoding="utf8").write("\n".join(f"{a} | {b}" for a, b in dropped))
print("items", len(items), "| morning", len(morning), "evening", len(evening), "sleep", len(sleep), "waking", len(waking), "prayer", len(prayer), "daily", len(daily), "| topics", sum(len(c["items"]) for t in topics for c in t["chapters"]), "| dropped", len(dropped))
