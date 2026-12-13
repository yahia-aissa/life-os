import { defineModule } from "@life-os/kernel";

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
    { id: "today", label: "اليوم", icon: "home", path: "/", order: 0, group: "home", keywords: ["الرئيسية", "لوحة"] },
    { id: "settings", label: "الإعدادات", icon: "settings", path: "/settings", order: 90, group: "system", keywords: ["نسخ احتياطي", "استيراد", "تصدير", "الحساب", "المظهر", "الإشعارات"] },
  ],
});
