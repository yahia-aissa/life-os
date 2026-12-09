import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./quick-add";

// Wednesday 9 December 2026, local time
const NOW = new Date(2026, 11, 9, 10, 0, 0);

describe("parseQuickAdd", () => {
  it("keeps plain titles untouched", () => {
    expect(parseQuickAdd("قراءة الفصل الثالث", NOW)).toEqual({
      title: "قراءة الفصل الثالث",
      dueDate: null,
      priority: 4,
      tags: [],
    });
  });

  it("understands اليوم / غداً / بعد غد", () => {
    expect(parseQuickAdd("مراجعة البريد اليوم", NOW).dueDate).toBe("2026-12-09");
    expect(parseQuickAdd("اتصل بأحمد غداً", NOW)).toMatchObject({ title: "اتصل بأحمد", dueDate: "2026-12-10" });
    expect(parseQuickAdd("اتصل بأحمد غدا", NOW).dueDate).toBe("2026-12-10");
    expect(parseQuickAdd("موعد الطبيب بعد غد", NOW)).toMatchObject({ title: "موعد الطبيب", dueDate: "2026-12-11" });
  });

  it("understands weekdays, always in the future", () => {
    expect(parseQuickAdd("اجتماع الفريق يوم الخميس", NOW)).toMatchObject({ title: "اجتماع الفريق", dueDate: "2026-12-10" });
    expect(parseQuickAdd("تسوق السبت", NOW).dueDate).toBe("2026-12-12");
    // today is Wednesday → next Wednesday
    expect(parseQuickAdd("درس الأربعاء", NOW).dueDate).toBe("2026-12-16");
  });

  it("extracts priority and tags", () => {
    expect(parseQuickAdd("إرسال التقرير !1 #عمل #مشروع_ألف", NOW)).toEqual({
      title: "إرسال التقرير",
      dueDate: null,
      priority: 1,
      tags: ["عمل", "مشروع_ألف"],
    });
    expect(parseQuickAdd("دفع الفاتورة !عاجل غداً", NOW)).toMatchObject({ priority: 1, dueDate: "2026-12-10" });
    expect(parseQuickAdd("تجديد الاشتراك !مهم", NOW).priority).toBe(2);
  });

  it("only takes the first date expression", () => {
    expect(parseQuickAdd("تحضير عرض اليوم الخميس", NOW)).toMatchObject({
      title: "تحضير عرض الخميس",
      dueDate: "2026-12-09",
    });
  });
});
