import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AnalyticsScreen } from "./screens/Analytics";
import { AssistantScreen } from "./screens/Assistant";
import { CalendarScreen } from "./screens/Calendar";
import { GoalsScreen } from "./screens/Goals";
import { HabitsScreen } from "./screens/Habits";
import { JournalScreen } from "./screens/Journal";
import { LearningScreen } from "./screens/Learning";
import { NotesScreen } from "./screens/Notes";
import { ReviewsScreen } from "./screens/Reviews";
import { TodayScreen } from "./screens/Today";
import "./styles.css";

const SCREENS: Record<string, () => React.ReactNode> = {
  today: TodayScreen,
  habits: HabitsScreen,
  notes: NotesScreen,
  journal: JournalScreen,
  goals: GoalsScreen,
  calendar: CalendarScreen,
  reviews: ReviewsScreen,
  learning: LearningScreen,
  analytics: AnalyticsScreen,
  assistant: AssistantScreen,
};

const id = new URLSearchParams(location.search).get("screen") ?? "today";
const Screen = SCREENS[id] ?? TodayScreen;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Screen />
  </StrictMode>,
);
