import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import type { EntityRef } from "@life-os/kernel";
import { useEffect, useMemo } from "react";
import { createVisionService, FUTURE_SELF_SHEET, LEGACY_SHEET, MISSION_SHEET, sheetData } from "./service";
import { MODULE_ID } from "./types";

export function useVisionService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createVisionService(ctx), [ctx]);
}

/** Everything the vision pages show (pictures excluded); undefined while loading. */
export function useVision() {
  const service = useVisionService();
  // data written by the first version of the page moves to its new place once
  useEffect(() => {
    void service.migrate();
  }, [service]);
  const data = useLiveQuery(async () => {
    const [main, self, legacy, visions, values, roles, board, reviews] = await Promise.all([
      service.getSheet(MISSION_SHEET.id),
      service.getSheet(FUTURE_SELF_SHEET.id),
      service.getSheet(LEGACY_SHEET.id),
      service.listVisions({ includeArchived: true }),
      service.listValues({ includeArchived: true }),
      service.listRoles({ includeArchived: true }),
      service.listBoard(),
      service.listReviews(),
    ]);
    return {
      mission: sheetData(MISSION_SHEET, main),
      futureSelf: sheetData(FUTURE_SELF_SHEET, self),
      legacy: sheetData(LEGACY_SHEET, legacy),
      visions,
      values,
      roles,
      board,
      reviews,
    };
  }, [service]);
  return { service, data };
}
export type VisionData = NonNullable<ReturnType<typeof useVision>["data"]>;

/** Board pictures by id. */
export function useBoardImages() {
  const service = useVisionService();
  return useLiveQuery(async () => new Map((await service.images.list()).map((i) => [i.id, i.dataUrl])), [service]);
}

export function useServedBy(target: EntityRef | null) {
  const service = useVisionService();
  return useLiveQuery(async () => (target ? service.servedBy(target) : []), [service, target?.type, target?.id]);
}

export function useVersions() {
  const service = useVisionService();
  return useLiveQuery(async () => (await service.history.list()).sort((a, b) => b.at.localeCompare(a.at)), [service]);
}

/** For the Today widget: the mission and the names of the values. */
export function useStatement() {
  const service = useVisionService();
  const statement = useLiveQuery(async () => {
    const [main, values] = await Promise.all([service.getSheet(MISSION_SHEET.id), service.listValues()]);
    return { mission: main?.mission ?? "", values: values.length ? values.map((v) => v.name) : (main?.values ?? []).map((v) => v.name) };
  }, [service]);
  return { service, statement };
}
