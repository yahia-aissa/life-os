import type { ModuleManifest } from "@life-os/kernel";
import { adhkarModule } from "@life-os/module-adhkar";
import { analyticsModule } from "@life-os/module-analytics";
import { areasModule } from "@life-os/module-areas";
import { assistantModule } from "@life-os/module-assistant";
import { calendarModule } from "@life-os/module-calendar";
import { goalsModule } from "@life-os/module-goals";
import { habitsModule } from "@life-os/module-habits";
import { journalModule } from "@life-os/module-journal";
import { learningModule } from "@life-os/module-learning";
import { notesModule } from "@life-os/module-notes";
import { planningModule } from "@life-os/module-planning";
import { quranModule } from "@life-os/module-quran";
import { vocalModule } from "@life-os/module-vocal";
import { financeModule } from "@life-os/module-finance";
import { familyModule } from "@life-os/module-family";
import { reviewsModule } from "@life-os/module-reviews";
import { visionModule } from "@life-os/module-vision";
import { coreModule } from "./coreModule";

/**
 * Installed modules — the ONLY place modules are registered.
 * To add a module: create modules/<name>, then add it to this list.
 */
export const installedModules: ModuleManifest[] = [coreModule, planningModule, calendarModule, habitsModule, visionModule, areasModule, goalsModule, journalModule, notesModule, learningModule, quranModule, adhkarModule, vocalModule, financeModule, familyModule, reviewsModule, analyticsModule, assistantModule];
