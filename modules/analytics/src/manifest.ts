import { defineModule } from "@life-os/kernel";
import { AnalyticsPage } from "./AnalyticsPage";

/**
 * Analytics owns no data: everything comes from other modules through
 * `kernel.metrics()`. A new module that reports metrics shows up here
 * automatically.
 */
export const analyticsModule = defineModule({
  id: "analytics",
  name: "التحليلات",
  version: "0.1.0",
  description: "قياس التقدم عبر كل الوحدات",
  nav: [{ label: "التحليلات", icon: "chart", path: "/analytics", order: 20, group: "insights", keywords: ["إحصاءات", "تقارير"] }],
  routes: [{ path: "/analytics", component: AnalyticsPage }],
});
