import { useNavigateTo } from "@life-os/kernel/react";
import { useRoutinesData } from "./hooks";
import { TodayRoutines } from "./RoutineViews";

/** Today: the day's routines — start, resume, see how they went. Same sessions as the routine page. */
export function TodayRoutinesWidget() {
  const navigate = useNavigateTo();
  const { data } = useRoutinesData();
  if (!data || !data.routines.length) return null;
  return <TodayRoutines compact onRun={(id) => navigate(`/habits?tab=routines&run=${id}`)} onOpen={(id) => navigate(`/habits?tab=routines&routine=${id}`)} />;
}
