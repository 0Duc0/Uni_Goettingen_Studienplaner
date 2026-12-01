const STORAGE_KEY = "studienplaner.workspace.v1";

const appViews = ["overview", "plan", "exams", "modules", "progress", "settings"] as const;
const planLayouts = ["LIST", "OVERVIEW", "BOARD"] as const;

export type AppView = (typeof appViews)[number];
export type PlanLayout = (typeof planLayouts)[number];
export type BoardDensity = "standard" | "compact";

export interface WorkspacePreferences {
  readonly view: AppView;
  readonly planLayout: PlanLayout;
  readonly boardDensity: BoardDensity;
}

const defaults: WorkspacePreferences = { view: "overview", planLayout: "LIST", boardDensity: "standard" };

export function readWorkspacePreferences(): WorkspacePreferences {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<WorkspacePreferences> | null;
    return {
      view: appViews.find((view) => view === data?.view) ?? defaults.view,
      planLayout: planLayouts.find((layout) => layout === data?.planLayout) ?? defaults.planLayout,
      boardDensity: data?.boardDensity === "compact" ? "compact" : defaults.boardDensity,
    };
  } catch {
    return defaults;
  }
}

export function saveWorkspacePreferences(preferences: WorkspacePreferences): void {
  // Save synchronously on interaction so the preference survives macOS Cmd+Q.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // The chosen view still works when local WebView storage is unavailable.
  }
}
