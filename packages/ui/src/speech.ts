import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/*
 * Voice in and out with the browser's own speech services (no cost, no key).
 * Dictation: SpeechRecognition (Chrome/Edge; Safari where available).
 * Reading aloud: speechSynthesis with the device's Arabic voices.
 * Pure helpers are exported for tests; hooks wrap the browser APIs.
 */

/* ------------------------------- pure helpers ------------------------------ */

/** Markdown and symbols removed, so the voice reads words rather than "asterisk". */
export function speakableText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+•]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\|/g, "، ")
    .replace(/[←→↑↓✓✔️⚠️•·]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Short pieces, split at sentence ends: some browsers stop a long utterance
 * after ~15 seconds, and short pieces let "stop" act at once.
 */
export function speechChunks(text: string, max = 180): string[] {
  const out: string[] = [];
  for (const line of speakableText(text).split("\n")) {
    const sentences = line.match(/[^.!?؟؛\n]+[.!?؟؛]*/g) ?? [];
    let cur = "";
    for (const raw of sentences) {
      const s = raw.trim();
      if (!s) continue;
      if ((cur + " " + s).trim().length <= max) {
        cur = (cur + " " + s).trim();
        continue;
      }
      if (cur) out.push(cur);
      if (s.length <= max) {
        cur = s;
        continue;
      }
      // a very long sentence: split at commas or spaces
      cur = "";
      for (const word of s.split(/(?<=[،,])\s+|\s+/)) {
        if ((cur + " " + word).trim().length > max && cur) {
          out.push(cur);
          cur = word;
        } else cur = (cur + " " + word).trim();
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

interface VoiceLike { lang: string; name: string; localService?: boolean; default?: boolean }

/** The best Arabic voice: the wanted region first, natural/neural voices before robotic ones. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang = "ar"): V | null {
  const base = lang.slice(0, 2).toLowerCase();
  const arabic = voices.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(base));
  if (!arabic.length) return null;
  const score = (v: V) =>
    (v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase() ? 4 : 0) +
    (/natural|neural|online|premium|enhanced|siri/i.test(v.name) ? 3 : 0) +
    (/google/i.test(v.name) ? 1 : 0) +
    (v.default ? 1 : 0);
  return [...arabic].sort((a, b) => score(b) - score(a))[0]!;
}

/* -------------------------------- dictation -------------------------------- */

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const dictationSupported = () => !!recognitionCtor();

const DICTATION_ERRORS: Record<string, string> = {
  "not-allowed": "لم يُسمح باستعمال الميكروفون. اسمح به من إعدادات المتصفح ثم أعد المحاولة.",
  "service-not-allowed": "التعرف على الصوت غير متاح في هذا المتصفح. جرّب Chrome أو Edge، أو ميكروفون لوحة المفاتيح.",
  "audio-capture": "لم يُعثر على ميكروفون يعمل.",
  network: "التعرف على الصوت يحتاج اتصالاً بالإنترنت.",
  "language-not-supported": "العربية غير مدعومة للتعرف على الصوت في هذا المتصفح.",
};

/**
 * Speak into a text field. `onText(final, interim)` is called as words come;
 * the field shows interim words greyed until they settle.
 */
export function useDictation({ lang = "ar-DZ", onText }: { lang?: string; onText: (finalText: string, interim: string) => void }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const supported = dictationSupported();

  const stop = useCallback(() => rec.current?.stop(), []);

  const start = useCallback(
    (tryLang = lang) => {
      const Ctor = recognitionCtor();
      if (!Ctor) return;
      unlockSpeech(); // a user gesture: lets replies be read aloud later on iOS
      rec.current?.abort();
      const r = new Ctor();
      r.lang = tryLang;
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 1;
      let finalText = "";
      let retried = false;
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]!;
          if (res.isFinal) finalText += res[0]!.transcript;
          else interim += res[0]!.transcript;
        }
        onTextRef.current(finalText.trim(), interim.trim());
      };
      r.onerror = (e) => {
        if (e.error === "language-not-supported" && tryLang !== "ar-SA") {
          retried = true; // e.g. Safari knows ar-SA but not ar-DZ
          setTimeout(() => start("ar-SA"), 0);
          return;
        }
        if (e.error !== "no-speech" && e.error !== "aborted") setError(DICTATION_ERRORS[e.error] ?? "تعذر التعرف على الصوت. أعد المحاولة.");
      };
      r.onend = () => {
        if (rec.current === r) rec.current = null;
        if (!retried) setListening(false);
      };
      rec.current = r;
      setError(null);
      try {
        r.start();
        setListening(true);
      } catch {
        setError("تعذر تشغيل الميكروفون. أعد المحاولة.");
      }
    },
    [lang],
  );

  useEffect(() => () => rec.current?.abort(), []);
  return { supported, listening, error, start: () => start(), stop, toggle: () => (listening ? stop() : start()) };
}

/* ------------------------------ reading aloud ------------------------------ */

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
export const speechOutputSupported = () => !!synth();

let speakingId: string | null = null;
const listeners = new Set<() => void>();
const setSpeaking = (id: string | null) => {
  speakingId = id;
  listeners.forEach((l) => l());
};
let unlocked = false;

/** iOS reads aloud only after a first utterance started by a tap; call from a tap handler. */
export function unlockSpeech() {
  const s = synth();
  if (!s || unlocked) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  s.speak(u);
}

function voices(): SpeechSynthesisVoice[] {
  return synth()?.getVoices() ?? [];
}
if (typeof window !== "undefined" && synth()) {
  synth()!.addEventListener?.("voiceschanged", () => void 0); // makes Chrome load the list early
}

/** Reads `text` aloud; `id` names what is playing (one thing at a time). */
export function speak(id: string, text: string, lang = "ar-SA") {
  const s = synth();
  if (!s) return;
  s.cancel();
  const parts = speechChunks(text);
  if (!parts.length) return setSpeaking(null);
  const voice = pickVoice(voices(), lang);
  setSpeaking(id);
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = voice?.lang ?? lang;
    if (voice) u.voice = voice;
    u.rate = 1;
    if (i === parts.length - 1) u.onend = () => speakingId === id && setSpeaking(null);
    u.onerror = () => speakingId === id && setSpeaking(null);
    s.speak(u);
  });
}

export function stopSpeaking() {
  synth()?.cancel();
  setSpeaking(null);
}

/** The id of what is being read aloud now, or null. */
export function useSpeaking(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => speakingId,
    () => null,
  );
}
