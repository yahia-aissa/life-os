import { createKernel, type Kernel } from "@life-os/kernel";
import { KernelProvider, type Navigation } from "@life-os/kernel/react";
import {
  createHashHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { startCloudMirror } from "./cloudMirror";
import { setupDesktopWindow } from "./desktop";
import { installedModules } from "./modules";
import { HOSTED, PWA } from "./platform";
import { startCloud } from "./cloud";
import { startReminders } from "./notifications";
import { Shell } from "./Shell";
import "./styles.css";
import { applyTheme } from "./theme";
import { SettingsPage } from "./SettingsPage";
import { TodayPage } from "./TodayPage";

function buildRouter(kernel: Kernel) {
  const rootRoute = createRootRoute({ component: Shell });
  const todayRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: TodayPage });

  const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: "/settings", component: SettingsPage });

  // Every module route is registered from its manifest — no edits here when adding modules.
  const moduleRoutes = kernel.routes.map((r) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: r.path,
      component: r.component as () => ReactNode,
    }),
  );

  return createRouter({
    routeTree: rootRoute.addChildren([todayRoute, settingsRoute, ...moduleRoutes]),
    // Hosted inside a sandboxed frame the address bar isn't ours: keep routes in memory.
    // The standalone build lives on a static host: hash routes need no server rules.
    history: HOSTED ? createMemoryHistory({ initialEntries: ["/"] }) : PWA ? createHashHistory() : undefined,
  });
}


function navigationFor(router: ReturnType<typeof buildRouter>): Navigation {
  const href = () => `${router.history.location.pathname}${router.history.location.search}`;
  return {
    navigate: (to) => router.history.push(to),
    href,
    replace: (to) => router.history.replace(to),
    subscribe: (listener) => router.history.subscribe(listener),
  };
}

applyTheme();

async function boot() {
  const root = createRoot(document.getElementById("root")!);
  try {
    const kernel = await createKernel({ modules: installedModules });
    const router = buildRouter(kernel);
    if (HOSTED) {
      void startCloudMirror(kernel);
      void setupDesktopWindow();
    }
    if (PWA) startCloud(kernel);
    const navigation = navigationFor(router);
    startReminders(kernel, navigation.navigate);
    root.render(
      <StrictMode>
        <KernelProvider kernel={kernel} navigation={navigation}>
          <RouterProvider router={router} />
        </KernelProvider>
      </StrictMode>,
    );
  } catch (error) {
    console.error(error);
    root.render(
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-lg font-bold">تعذّر تشغيل النظام</p>
          <p className="mt-2 text-sm text-muted">{String(error)}</p>
        </div>
      </div>,
    );
  }
}

void boot();
