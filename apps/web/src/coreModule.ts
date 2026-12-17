import { defineModule } from "@life-os/kernel";
import { DaySummaryWidget, ElsewhereWidget, ModulesSummaryWidget, PeriodProgressWidget, PulseWidget, QuickActionsWidget, UpcomingWidget } from "./HomeWidgets";

/**
 * The app's own pages in the navigation registry: Today and Settings.
 * Their routes are built in main.tsx; declaring them here means the sidebar,
 * the phone menu, the search and the shortcuts all read one list.
 */
export const coreModule = defineModule({
  id: "core-pages",
  name: "الصفحات الأساسية",
  version: "1.0.0",
  nav: [
    {
      id: "today", label: "اليوم", icon: "home", path: "/", order: 0, group: "home", keywords: ["الرئيسية", "لوحة", "مركز القيادة"],
      children: [
        { id: "day", label: "اليوم", path: "/" },
        { id: "overview", label: "النظرة الشاملة", path: "/?tab=overview", icon: "layers", keywords: ["نظرة عامة", "ملخص", "تقدم"] },
      ],
    },
    { id: "settings", label: "الإعدادات", icon: "settings", path: "/settings", order: 90, group: "system", keywords: ["نسخ احتياطي", "استيراد", "تصدير", "الحساب", "المظهر", "الإشعارات"] },
  ],
  /* the home page's own widgets (ADR-0022): they read the modules through the kernel and compute nothing */
  widgets: [
    { id: "pulse", title: "أرقام اليوم", slots: ["today"], size: "full", order: 2, anyDay: true, component: PulseWidget },
    { id: "quick-actions", title: "إضافة سريعة", slots: ["today"], size: "md", order: 8, component: QuickActionsWidget },
    { id: "elsewhere", title: "من وحداتك", slots: ["today"], size: "md", order: 22, anyDay: true, component: ElsewhereWidget },
    { id: "day-summary", title: "حصيلة اليوم", slots: ["today"], size: "md", order: 60, anyDay: true, defaultHidden: true, component: DaySummaryWidget },
    { id: "period-progress", title: "تقدم الأهداف والعادات", slots: ["overview"], size: "md", order: 20, component: PeriodProgressWidget },
    { id: "upcoming", title: "القادم خلال أسبوعين", slots: ["overview"], size: "md", order: 40, component: UpcomingWidget },
    { id: "modules-summary", title: "نشاط الوحدات", slots: ["overview"], size: "full", order: 50, component: ModulesSummaryWidget },
  ],
});
