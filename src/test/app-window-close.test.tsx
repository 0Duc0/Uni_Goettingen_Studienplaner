// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "../App";
import { createStudyPlan } from "../domain/factories";
import type { StudyPlan } from "../domain/models";
import * as storage from "../services/storage";

const nativeWindow = vi.hoisted(() => ({
  onCloseRequested: vi.fn(),
  destroy: vi.fn(async () => {}),
}));

vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tauri-apps/api/core")>(),
  isTauri: () => true,
}));

vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => nativeWindow }));

vi.mock("../services/catalog", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/catalog")>(),
  loadCatalog: vi.fn(async () => ({ programs: [], officialModules: new Map(), loadedAt: "" })),
}));

vi.mock("../services/storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/storage")>(),
  getSettings: vi.fn(),
  getStorageInfo: vi.fn(async () => null),
  listPlans: vi.fn(),
  listRecoverySnapshots: vi.fn(async () => []),
  loadPlan: vi.fn(),
  savePlan: vi.fn(),
}));

afterEach(cleanup);

it("sperrt Änderungen beim Schließen und wartet auf die letzte Speicherung", async () => {
  const plan = createStudyPlan({ name: "Ursprünglicher Plan" });
  vi.mocked(storage.getSettings).mockResolvedValue(storage.DEFAULT_SETTINGS);
  vi.mocked(storage.listPlans).mockResolvedValue([storage.toPlanSummary(plan)]);
  vi.mocked(storage.loadPlan).mockResolvedValue(plan);
  let finishSave!: (plan: StudyPlan) => void;
  vi.mocked(storage.savePlan).mockReturnValue(new Promise((resolve) => { finishSave = resolve; }));
  let closeWindow!: (event: { preventDefault: () => void }) => Promise<void>;
  nativeWindow.onCloseRequested.mockImplementation(async (handler: typeof closeWindow) => {
    closeWindow = handler;
    return () => {};
  });
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "Studienplan verwalten: Ursprünglicher Plan" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Umbenennen …" }));
  fireEvent.change(screen.getByLabelText("Name des Studienplans"), { target: { value: "Gespeicherter Plan" } });
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));

  const undo = screen.getByRole("button", { name: "Rückgängig" });
  const preventDefault = vi.fn();
  let closing!: Promise<void>;
  act(() => { closing = closeWindow({ preventDefault }); });
  await waitFor(() => expect(storage.savePlan).toHaveBeenCalledOnce());
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(nativeWindow.destroy).not.toHaveBeenCalled();

  fireEvent.click(undo);
  await act(async () => {
    finishSave({ ...plan, name: "Gespeicherter Plan" });
    await closing;
  });
  expect(storage.savePlan).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: "Gespeicherter Plan" }));
  expect(nativeWindow.destroy).toHaveBeenCalledOnce();
});
