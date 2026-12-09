import type { ModuleManifest } from "@life-os/kernel";
import { habitsModule } from "@life-os/module-habits";
import { planningModule } from "@life-os/module-planning";

/**
 * Installed modules — the ONLY place modules are registered.
 * To add a module: create modules/<name>, then add it to this list.
 */
export const installedModules: ModuleManifest[] = [planningModule, habitsModule];
