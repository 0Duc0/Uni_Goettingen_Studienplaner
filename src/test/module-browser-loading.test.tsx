// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseModule, StudyPlan } from "../domain/models";
import { createPlannedModule, createStudyPlan } from "../domain/factories";

const service = vi.hoisted(() => ({
  getCachedUniversityIndex: vi.fn(),
  getCachedUniversityModules: vi.fn(),
  loadUniversityIndex: vi.fn(),
  loadUniversityModules: vi.fn(),
  loadUniversityProgrammeModules: vi.fn(),
  adaptUniversityModules: vi.fn((modules: readonly CourseModule[]) => modules),
  programmeCatalogueHistory: vi.fn((modules: readonly CourseModule[]) => modules),
}));

vi.mock("../services/university-catalog", () => service);

import { ModuleBrowser } from "../app/ModuleBrowser";
import { ModulesView } from "../app/ModulesView";

function course(overrides: Partial<CourseModule> = {}): CourseModule {
  return {
    id: "current", code: "B.TEST.1", name: "Aktuelles Modul", credits: 6, sws: 2,
    description: "", offered: "Jedes Semester", category: "Pflicht", programmeId: "test",
    gradeMode: "NUMERIC", edition: "CURRENT", source: "Test", equivalentCodes: [], keywords: [],
    eligibleAreaIds: [], defaultAreaId: null, recommendedSemesters: [], catalogueStatus: "FACTS_CHECKED",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

const index = { schemaVersion: 1 as const, checkedAt: "2026-11-07", shards: [{ id: "all", name: "Alle", file: "shards/all.json", moduleCount: 1 }], sources: [] };

beforeEach(() => {
  service.getCachedUniversityIndex.mockReturnValue(null);
  service.getCachedUniversityModules.mockReturnValue(null);
  service.loadUniversityIndex.mockResolvedValue(index);
  service.adaptUniversityModules.mockImplementation((modules: readonly CourseModule[]) => modules);
  service.programmeCatalogueHistory.mockImplementation((modules: readonly CourseModule[]) => modules);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Modulbrowser-Ladezustände", () => {
  it("hält aktuelle Studiengangsmodule während der optionalen Historienladung bedienbar", () => {
    const history = deferred<readonly CourseModule[]>();
    service.loadUniversityProgrammeModules.mockReturnValue(history.promise);
    const onAdd = vi.fn();
    render(<ModuleBrowser modules={[course()]} onAddModule={onAdd} />);
    expect(screen.getByText("Aktuelles Modul")).toBeTruthy();
    expect(screen.queryByText("Die amtlichen Modulfassungen werden vorbereitet …")).toBeNull();
    fireEvent.click(screen.getByLabelText("B.TEST.1 einplanen"));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("beendet den Full-Load nach dem Setzen der Treffer ohne Cleanup-Race", async () => {
    service.loadUniversityProgrammeModules.mockResolvedValue([]);
    const full = deferred<readonly CourseModule[]>();
    service.loadUniversityModules.mockReturnValue(full.promise);
    render(<ModuleBrowser modules={[course()]} onAddModule={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Katalog auswählen"), { target: { value: "UNIVERSITY" } });
    expect(screen.getByText("Die amtlichen Modulfassungen werden vorbereitet …")).toBeTruthy();
    await act(async () => { full.resolve([course({ id: "historic", code: "M.HIST.1", name: "Historisches Modul", edition: "LEGACY" })]); });
    expect(await screen.findByText("Historisches Modul")).toBeTruthy();
    expect(screen.queryByText("Die amtlichen Modulfassungen werden vorbereitet …")).toBeNull();
    expect(screen.getByText(/1 Modul · 1 Fassung/)).toBeTruthy();
  });

  it("lässt den Universitätskatalog nach einem Lesefehler erneut laden", async () => {
    service.loadUniversityModules.mockRejectedValueOnce(new Error("Katalogdatei konnte nicht gelesen werden"));
    service.loadUniversityModules.mockResolvedValueOnce([course({ name: "Katalogmodul nach erneutem Laden" })]);
    render(<ModuleBrowser initialScope="UNIVERSITY" modules={[]} onAddModule={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Katalog konnte nicht geladen werden" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Katalog erneut laden" }));
    expect(await screen.findByText("Katalogmodul nach erneutem Laden")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Katalog erneut laden" })).toBeNull();
  });

  it("behält aktuelle Module bei fehlender Historie und zeigt den Ladefehler an", async () => {
    service.loadUniversityProgrammeModules.mockRejectedValueOnce(new Error("Historie konnte nicht gelesen werden"));
    service.loadUniversityProgrammeModules.mockResolvedValueOnce([course({ id: "history", code: "B.TEST.2", name: "Frühere Fassung" })]);
    render(<ModuleBrowser modules={[course()]} onAddModule={vi.fn()} />);
    expect(await screen.findByText("Historische Modulfassungen konnten nicht geladen werden.")).toBeTruthy();
    expect(screen.getByText("Aktuelles Modul")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Katalog erneut laden" }));
    expect(await screen.findByText("Frühere Fassung")).toBeTruthy();
  });

  it("lässt beim Scope-Wechsel keinen Loader über eigenen Modulen stehen", async () => {
    service.loadUniversityProgrammeModules.mockResolvedValue([]);
    const full = deferred<readonly CourseModule[]>();
    service.loadUniversityModules.mockReturnValue(full.promise);
    render(<ModuleBrowser customModules={[course({ id: "custom", code: "OWN.1", name: "Eigenes Modul", edition: "CUSTOM" })]} modules={[course()]} onAddModule={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Katalog auswählen"), { target: { value: "UNIVERSITY" } });
    fireEvent.change(screen.getByLabelText("Katalog auswählen"), { target: { value: "CUSTOM" } });
    expect(screen.getByText("Eigenes Modul")).toBeTruthy();
    expect(screen.queryByText("Die amtlichen Modulfassungen werden vorbereitet …")).toBeNull();
    await act(async () => { full.resolve([course({ id: "historic" })]); });
    expect(screen.getByText("Eigenes Modul")).toBeTruthy();
  });

  it("verwendet für den Plus-Button dieselbe Äquivalenzlogik wie das Speichern", () => {
    service.loadUniversityProgrammeModules.mockResolvedValue([]);
    const candidate = course({ code: "B.NEW", equivalentCodes: ["B.OLD"] });
    const base = createStudyPlan({ semesterCount: 1 });
    const existing = createPlannedModule(course({ id: "old", code: "B.OLD" }));
    const plan: StudyPlan = { ...base, semesters: [{ ...base.semesters[0], modules: [existing] }] };
    render(<ModuleBrowser modules={[candidate]} onAddModule={vi.fn()} plan={plan} />);
    expect((screen.getByLabelText("B.NEW einplanen") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Bereits im Studienplan")).toBeTruthy();
  });
  it("plant im Studiengang standardmäßig die zugeordnete Fassung ein und lässt Historie auswählbar", async () => {
    const assigned = course({
      id: "assigned", code: "B.WIWI-OPH.0002", name: "Zugeordnete Planfassung", moduleVersion: 1,
      catalogueYears: [2021], defaultAreaId: "orientation", eligibleAreaIds: ["orientation"],
      requiresRecognition: false,
    });
    const historical = course({
      id: "historical", code: "B.WIWI-OPH.0002", name: "Neuere historische Fassung", moduleVersion: 2,
      catalogueYears: [2025], credits: 7, defaultAreaId: null, eligibleAreaIds: [], requiresRecognition: true,
      edition: "LEGACY",
    });
    service.loadUniversityProgrammeModules.mockResolvedValue([historical]);
    service.loadUniversityModules.mockResolvedValue([assigned, historical]);
    const onAdd = vi.fn();
    render(<ModuleBrowser modules={[assigned]} onAddModule={onAdd} />);
    expect(await screen.findByText("Zugeordnete Planfassung")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("B.WIWI-OPH.0002 einplanen"));
    expect(onAdd).toHaveBeenCalledWith(assigned);

    const detailsTrigger = screen.getByRole("button", { name: /Zugeordnete Planfassung/ });
    fireEvent.click(detailsTrigger);
    const versions = screen.getByLabelText("Modulfassung auswählen") as HTMLSelectElement;
    expect(versions.options).toHaveLength(2);
    versions.focus();
    fireEvent.change(versions, { target: { value: "historical" } });
    expect(screen.getByRole("heading", { name: "Neuere historische Fassung" })).toBeTruthy();
    expect(screen.getByText(/Anrechnung in deinem Studiengang ist gesondert zu prüfen/)).toBeTruthy();
    expect(document.activeElement).toBe(versions);
    fireEvent.keyDown(versions, { key: "Escape" });
    expect(screen.queryByRole("heading", { name: "Neuere historische Fassung" })).toBeNull();
    expect(document.activeElement).toBe(detailsTrigger);

    fireEvent.change(screen.getByLabelText("Katalog auswählen"), { target: { value: "UNIVERSITY" } });
    expect(await screen.findByText("Neuere historische Fassung")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("B.WIWI-OPH.0002 einplanen"));
    expect(onAdd).toHaveBeenLastCalledWith(historical);
  });

  it("zeigt nach jedem Anlegen erneut den eigenen Katalog ohne alte Suchfilter", () => {
    service.loadUniversityProgrammeModules.mockResolvedValue([]);
    const addCustom = vi.fn(() => true);
    render(<ModulesView customModules={[]} modules={[course()]} onAddCustom={addCustom} onAddCustomBatch={vi.fn()} onAddModule={vi.fn()} onDeleteCustom={vi.fn()} onNotice={vi.fn()} plan={createStudyPlan()} programme={null} />);
    const createModule = (code: string) => {
      fireEvent.click(screen.getByRole("button", { name: "Eigenes Modul" }));
      fireEvent.change(screen.getByLabelText("Modulcode"), { target: { value: code } });
      fireEvent.change(screen.getByLabelText("Modulname"), { target: { value: "Eigenes Modul" } });
      fireEvent.click(screen.getByRole("button", { name: "Modul anlegen" }));
    };

    createModule("OWN.1");
    expect((screen.getByLabelText("Katalog auswählen") as HTMLSelectElement).value).toBe("CUSTOM");
    fireEvent.change(screen.getByLabelText("Katalog auswählen"), { target: { value: "PROGRAMME" } });
    fireEvent.change(screen.getByLabelText("Module suchen"), { target: { value: "Aktuelles Modul" } });
    createModule("OWN.2");

    expect(addCustom).toHaveBeenCalledTimes(2);
    expect((screen.getByLabelText("Katalog auswählen") as HTMLSelectElement).value).toBe("CUSTOM");
    expect((screen.getByLabelText("Module suchen") as HTMLInputElement).value).toBe("");
  });

  it("bricht einen noch lesenden CSV-Import bei einem Planwechsel ab", async () => {
    service.loadUniversityProgrammeModules.mockResolvedValue([]);
    const reading = deferred<string>();
    const file = new File([""], "module.csv");
    const read = vi.fn(() => reading.promise);
    Object.defineProperty(file, "text", { value: read });
    const onAddCustomBatch = vi.fn();
    const props = { customModules: [], modules: [course()], onAddCustom: vi.fn(), onAddCustomBatch, onAddModule: vi.fn(), onDeleteCustom: vi.fn(), onNotice: vi.fn(), programme: null };
    const { container, rerender } = render(<ModulesView {...props} plan={createStudyPlan()} />);
    fireEvent.change(container.querySelector<HTMLInputElement>('input[type="file"]')!, { target: { files: [file] } });
    expect(read).toHaveBeenCalledOnce();
    rerender(<ModulesView {...props} plan={createStudyPlan()} />);
    await act(async () => reading.resolve("OWN.1;Eigenes Modul;6;2"));
    expect(onAddCustomBatch).not.toHaveBeenCalled();
  });
});
