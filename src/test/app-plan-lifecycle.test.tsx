// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { createStudyPlan } from "../domain/factories";
import * as storage from "../services/storage";
import { loadCatalog } from "../services/catalog";
import type { StudyPlan } from "../domain/models";

vi.mock("../services/catalog", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/catalog")>(),
  loadCatalog: vi.fn(async () => ({ programs: [], officialModules: new Map(), loadedAt: "" })),
}));

vi.mock("../services/storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/storage")>(),
  importPlanFromFile: vi.fn(),
  listPlans: vi.fn(),
  listRecoverySnapshots: vi.fn(),
  restoreRecoverySnapshot: vi.fn(),
  saveSettings: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.mocked(storage.listPlans).mockResolvedValue([]);
  vi.mocked(storage.listRecoverySnapshots).mockResolvedValue([]);
});

afterEach(cleanup);

describe("Planverwaltung beim Start", () => {
  it("öffnet nach einem Neustart wieder das kompakte Semesterboard", async () => {
    const plan = createStudyPlan({ name: "Testplan" });
    localStorage.setItem("studienplaner.plans.v1", JSON.stringify([plan]));
    localStorage.setItem("studienplaner.workspace.v1", JSON.stringify({ view: "ungueltig", planLayout: "ungueltig" }));
    vi.mocked(storage.listPlans).mockResolvedValue([storage.toPlanSummary(plan)]);
    const firstLaunch = render(<App />);

    const nav = await screen.findByRole("navigation", { name: "Hauptnavigation" });
    expect(within(nav).getByRole("button", { name: "Übersicht" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(nav).getByRole("button", { name: "Studienplan" }));
    fireEvent.keyDown(screen.getByRole("tab", { name: "Semesterliste" }), { key: "End" });
    fireEvent.click(screen.getByRole("button", { name: "Kompakt" }));
    fireEvent.click(within(nav).getByRole("button", { name: "Prüfungen" }));
    firstLaunch.unmount();

    const secondLaunch = render(<App />);
    const restoredNav = await screen.findByRole("navigation", { name: "Hauptnavigation" });
    expect(within(restoredNav).getByRole("button", { name: "Prüfungen" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(restoredNav).getByRole("button", { name: "Studienplan" }));
    secondLaunch.unmount();

    render(<App />);
    expect((await screen.findByRole("tab", { name: "Semesterboard" })).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Kompakt" }).getAttribute("aria-pressed")).toBe("true");
    expect(storage.saveSettings).not.toHaveBeenCalled();
  });

  it("erlaubt den Import, während die Studiengangsdaten noch geladen werden", async () => {
    vi.mocked(loadCatalog).mockReturnValueOnce(new Promise(() => {}));
    vi.mocked(storage.importPlanFromFile).mockResolvedValue(null);
    render(<App />);

    const importButton = await screen.findByRole("button", { name: "Plan importieren" });
    expect(screen.getByText("Studiengänge und Modulpläne werden geladen …")).toBeTruthy();
    fireEvent.click(importButton);
    await waitFor(() => expect(storage.importPlanFromFile).toHaveBeenCalledOnce());
  });

  it("bietet nach einem Katalogfehler einen erneuten Ladeversuch an", async () => {
    vi.mocked(loadCatalog).mockRejectedValueOnce(new Error("Studiengangsdaten fehlen."));
    render(<App />);
    await screen.findByText("Studiengangsdaten fehlen.");
    const retry = screen.getByRole("button", { name: "Studiengangsdaten erneut laden" });
    fireEvent.click(retry);
    await waitFor(() => expect((screen.getByRole("button", { name: "Studienplan anlegen" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("erlaubt den Import als ersten Schritt, startet nur einen Dialog und merkt den importierten Plan", async () => {
    const plan = createStudyPlan({ name: "Importierter Plan" });
    let finishImport!: (plan: StudyPlan) => void;
    vi.mocked(storage.importPlanFromFile).mockReturnValue(new Promise((resolve) => { finishImport = resolve; }));
    render(<App />);

    const importButton = await screen.findByRole("button", { name: "Plan importieren" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(importButton);
    fireEvent.click(importButton);
    await waitFor(() => expect(storage.importPlanFromFile).toHaveBeenCalledOnce());
    await act(async () => finishImport(plan));

    expect(await screen.findByRole("button", { name: "Studienplan verwalten: Importierter Plan" })).toBeTruthy();
    expect(storage.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ lastPlanId: plan.id }));
  });

  it("kann einen gelöschten Plan auch ohne weiteren offenen Plan wiederherstellen", async () => {
    const plan = createStudyPlan({ name: "Gelöschter Plan" });
    vi.mocked(storage.listPlans).mockResolvedValue([{ ...storage.toPlanSummary(plan), isValid: false, isDeleted: true }]);
    vi.mocked(storage.listRecoverySnapshots).mockResolvedValue([
      { id: "snapshot_1", planId: plan.id, createdAt: "2026-11-05T10:00:00Z", sizeBytes: 1200 },
    ]);
    vi.mocked(storage.restoreRecoverySnapshot).mockResolvedValue(plan);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Pläne wiederherstellen" }));
    const dialog = screen.getByRole("dialog", { name: "Pläne wiederherstellen" });
    expect(within(dialog).getByRole("option", { name: "Gelöschter Plan (gelöscht)" })).toBeTruthy();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Wiederherstellen" }));

    expect(await screen.findByRole("button", { name: "Studienplan verwalten: Gelöschter Plan" })).toBeTruthy();
    expect(storage.restoreRecoverySnapshot).toHaveBeenCalledWith(plan.id, "snapshot_1");
    expect(screen.queryByRole("button", { name: "Pläne wiederherstellen" })).toBeNull();
  });
});
