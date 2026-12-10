import { describe, expect, it } from "vitest";
import { pickVoice, speakableText, speechChunks } from "./speech";

describe("speech helpers", () => {
  it("reads words, not markdown", () => {
    const md = "## خطة اليوم\n\n- **صلاة الفجر** 06:17\n- راجع [المهام](/tasks)\n\n```js\ncode()\n```\n> ملاحظة";
    expect(speakableText(md)).toBe("خطة اليوم\nصلاة الفجر 06:17\nراجع المهام\nملاحظة");
  });

  it("splits long replies into short sentence pieces", () => {
    const text = "الجملة الأولى قصيرة. " + "كلمة ".repeat(80) + "نهاية؟ وجملة أخيرة.";
    const parts = speechChunks(text, 120);
    expect(parts.every((p) => p.length <= 120)).toBe(true);
    expect(parts[0]).toBe("الجملة الأولى قصيرة.");
    expect(parts.join(" ").replace(/\s+/g, " ")).toContain("وجملة أخيرة.");
    expect(speechChunks("   ")).toEqual([]);
  });

  it("prefers a natural Arabic voice in the wanted region", () => {
    const voices = [
      { lang: "en-US", name: "Samantha" },
      { lang: "ar-SA", name: "Maged" },
      { lang: "ar-EG", name: "Microsoft Salma Online (Natural) - Arabic (Egypt)" },
      { lang: "ar-SA", name: "Microsoft Hamed Online (Natural) - Arabic (Saudi Arabia)" },
    ];
    expect(pickVoice(voices, "ar-SA")?.name).toContain("Hamed");
    expect(pickVoice(voices, "ar-DZ")?.name).toMatch(/Natural/);
    expect(pickVoice([{ lang: "en-US", name: "x" }], "ar-SA")).toBeNull();
  });
});
