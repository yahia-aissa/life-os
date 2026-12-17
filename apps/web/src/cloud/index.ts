import type { Kernel } from "@life-os/kernel";
import { registerAiGateway } from "@life-os/module-assistant";
import { getReminderPrefs, onReminderPrefsChange, registerPushChannel, reminderPrefsSetting } from "../notifications";
import { homeLayoutSetting } from "../homeLayout";
import { accountAiGateway } from "./ai";
import { watchAccount } from "./client";
import { CLOUD } from "./config";
import { enablePush, pushState, sendTestPush, startScheduleUpload } from "./push";
import { registerSyncedSetting, startSync } from "./sync";

export { CLOUD } from "./config";

/** Standalone build: offline cache, cloud sync and server push. */
export function startCloud(kernel: Kernel) {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("[pwa] service worker", e));
  }
  if (!CLOUD) return;

  registerSyncedSetting(reminderPrefsSetting);
  registerSyncedSetting(homeLayoutSetting);
  startSync(kernel);
  registerAiGateway(accountAiGateway());

  let signedIn = false;
  let pushOn = false;
  void watchAccount((a) => { signedIn = !!a; });
  registerPushChannel({
    state: async () => {
      const s = await pushState();
      pushOn = s === "on";
      return s;
    },
    enable: async () => {
      if (!signedIn) throw new Error("not signed in");
      pushOn = (await enablePush()) === "on";
    },
    test: sendTestPush,
    delivering: () => signedIn && pushOn,
  });
  startScheduleUpload(kernel, getReminderPrefs, onReminderPrefsChange);
}
