import { describe, expect, it } from "vitest";
import { arrange, cleanLayout, EMPTY_TAB, move, setVisible, widgetKey } from "./homeLayout";

const w = (moduleId: string, id: string, order: number, defaultHidden = false) => ({ moduleId, id, order, defaultHidden });
const keys = (l: ReturnType<typeof arrange>) => l.map((x) => x.key);
const visible = (l: ReturnType<typeof arrange>) => l.filter((x) => x.visible).map((x) => x.key);

describe("home layout (ADR-0022)", () => {
  const ws = [w("planning", "tasks", 10), w("calendar", "schedule", 15), w("habits", "habits", 20), w("core", "summary", 50, true)];

  it("default order and visibility come from the widgets", () => {
    const l = arrange(ws, EMPTY_TAB);
    expect(keys(l)).toEqual(["planning:tasks", "calendar:schedule", "habits:habits", "core:summary"]);
    expect(visible(l)).not.toContain("core:summary");
  });

  it("moves, hides and shows; a hidden-by-default widget can be turned on", () => {
    let layout = move(EMPTY_TAB, keys(arrange(ws, EMPTY_TAB)), "habits:habits", -1);
    expect(keys(arrange(ws, layout))).toEqual(["planning:tasks", "habits:habits", "calendar:schedule", "core:summary"]);
    layout = setVisible(layout, "planning:tasks", false);
    layout = setVisible(layout, "core:summary", true);
    expect(visible(arrange(ws, layout))).toEqual(["habits:habits", "calendar:schedule", "core:summary"]);
    layout = setVisible(layout, "planning:tasks", true);
    expect(visible(arrange(ws, layout))).toContain("planning:tasks");
    expect(move(layout, keys(arrange(ws, layout)), "planning:tasks", -1)).toBe(layout); // already first
  });

  it("a new module's widget takes its natural place; unknown keys are ignored", () => {
    const layout = { order: ["habits:habits", "gone:widget", "planning:tasks", "calendar:schedule", "core:summary"], hidden: [], shown: [] };
    const withNew = [...ws, w("quran", "today", 19)];
    expect(keys(arrange(withNew, layout))).toEqual(["habits:habits", "planning:tasks", "calendar:schedule", "quran:today", "core:summary"]);
    expect(widgetKey({ moduleId: "a", id: "b" })).toBe("a:b");
  });

  it("only a well-formed layout is accepted (synced from another device)", () => {
    expect(cleanLayout({ today: { order: ["a", 3], hidden: "x" } })).toEqual({ today: { order: ["a"], hidden: [], shown: [] }, overview: { order: [], hidden: [], shown: [] } });
    expect(cleanLayout(null).overview).toEqual(EMPTY_TAB);
  });
});
