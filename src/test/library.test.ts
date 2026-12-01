import { describe, expect, it } from "vitest";
import { groupModuleVersions, matchesLibraryQuery } from "../domain/module-library";
import { createPlannedModule, createStudyPlan } from "../domain/factories";
import { calculatePlanProgress } from "../domain/progress";
import { adaptUniversityModules } from "../services/university-catalog";
import { groupedLibrary, preferProgrammeAssignments, prepareLibrary } from "../services/library-cache";
import type { CourseModule, ProgrammeV3 } from "../domain/models";

function course(overrides: Partial<CourseModule> = {}): CourseModule {
  return { id: "module-a", code: "B.Test.2", name: "Ökonomische Grundlagen", credits: 6, sws: 4, description: "", offered: "jedes Semester", category: "Grundlagen", programmeId: "test", gradeMode: "NUMERIC", edition: "CURRENT", source: "Amtliches Handbuch", moduleVersion: 2, catalogueYears: [2026], equivalentCodes: [], keywords: ["Wirtschaft"], eligibleAreaIds: ["core"], defaultAreaId: "core", recommendedSemesters: [], ...overrides };
}

describe("Versionierter Göttinger Modulkatalog", () => {
  it("bewahrt geänderte Credits als eigene Fassung und sortiert neueste Fassungen zuerst", () => {
    const families = groupModuleVersions([course({ id: "old", credits: 8, moduleVersion: 1, catalogueYears: [2021, 2022] }), course({ id: "new" })]);
    expect(families).toHaveLength(1);
    expect(families[0].versions.map((module) => module.credits)).toEqual([6, 8]);
    expect(families[0].current.id).toBe("new");
  });
  it("fasst identische Fassungen verschiedener Handbuchjahre zusammen, aber keine unterschiedliche Bewertung", () => {
    const families = groupModuleVersions([course({ catalogueYears: [2025] }), course({ id: "copy", catalogueYears: [2026] }), course({ id: "pass", gradeMode: "PASS_FAIL" })]);
    expect(families[0].versions).toHaveLength(2);
    expect(families[0].versions.find((module) => module.gradeMode === "NUMERIC")?.catalogueYears).toEqual([2025, 2026]);
  });
  it("sortiert Modulcodes natürlich und sucht unabhängig von Umlauten mit mehreren Begriffen", () => {
    const families = groupModuleVersions([course({ code: "B.Test.10" }), course({ code: "B.Test.2" })]);
    expect(families.map((family) => family.code)).toEqual(["B.Test.2", "B.Test.10"]);
    expect(matchesLibraryQuery(course(), "okonomische wirtschaft")).toBe(true);
    expect(matchesLibraryQuery(course(), "okonomische informatik")).toBe(false);
  });
  it("unterscheidet gemischte Prüfungsarten von der numerischen Formularvoreinstellung", () => {
    const families = groupModuleVersions([course(), course({ id: "mixed", gradeModeStatus: "MIXED" })]);
    expect(families[0].versions).toHaveLength(2);
  });
  it("behält Fassungen mit abweichender Gültigkeit oder unbestätigten Angaben getrennt", () => {
    const confirmed = course({ sws: 0 });
    const variants = [
      course({ id: "unknown-grade", sws: 0, gradeModeStatus: "UNKNOWN" }),
      course({ id: "unknown-sws", sws: 0, swsStatus: "UNKNOWN" }),
      course({ id: "expired", sws: 0, validUntil: { season: "SUMMER", year: 2025 } }),
    ];
    expect(groupModuleVersions([confirmed, ...variants])[0].versions).toHaveLength(4);
  });
  it("bewahrt unterschiedliche Angebotsintervalle trotz gleicher Modulversionsnummer", () => {
    const families = groupModuleVersions([course({ offered: "jedes Sommersemester", catalogueYears: [2021] }), course({ id: "winter", offered: "jedes Wintersemester", catalogueYears: [2026] })]);
    expect(families[0].versions).toHaveLength(2);
    expect(families[0].current.offered).toBe("jedes Wintersemester");
  });
  it("verweist bei identischen Fakten auf die neueste Quelle und erhält alle Jahre", () => {
    const families = groupModuleVersions([course({ catalogueYears: [2021], sourceUrl: "https://www.uni-goettingen.de/de/old.html" }), course({ id: "newest", catalogueYears: [2026], sourceUrl: "https://www.uni-goettingen.de/de/new.html" })]);
    expect(families[0].versions).toHaveLength(1);
    expect(families[0].current.sourceUrl).toContain("/new.html");
    expect(families[0].current.catalogueYears).toEqual([2021, 2026]);
  });
  it("übernimmt Anrechnung nur für belegbar übereinstimmende Fakten und Modulversion", () => {
    const current = course({ catalogueStatus: "FACTS_CHECKED", catalogueYears: [2026] });
    const foreign = course({ id: "university", requiresRecognition: true, defaultAreaId: null, eligibleAreaIds: [], catalogueYears: [2026], gradeModeStatus: "CONFIRMED", swsStatus: "KNOWN" });
    const [known, historical] = adaptUniversityModules([foreign, { ...foreign, credits: 8, moduleVersion: 1 }], [current]);
    expect(known).toMatchObject({ requiresRecognition: false, defaultAreaId: "core" });
    expect(historical).toMatchObject({ requiresRecognition: true, defaultAreaId: null });
  });
  it("unterstützt amtliche Bruch-Credits und bestätigt fremde Anrechnung erst nach dokumentierter Bestätigung", () => {
    const module = course({ credits: 2.5, sws: 0.5, requiresRecognition: true });
    const planned = createPlannedModule(module, { assignedAreaId: "core", assignmentMode: "MANUAL" });
    const base = createStudyPlan({ semesterCount: 1 });
    const programme: ProgrammeV3 = { schemaVersion: 3, id: "test", name: "Test", kind: "MONO_PROGRAM", origin: "BUNDLED", degree: { level: "BACHELOR", credits: 2.5, semesters: 1 }, modules: [], areas: [{ id: "core", name: "Pflicht", minCredits: 2.5, maxCredits: 2.5, selectors: ["code:B.Test.2"] }] };
    const plan = { ...base, semesters: [{ ...base.semesters[0], modules: [planned] }] };
    const pending = calculatePlanProgress(plan, programme);
    expect(pending.allocatedPlannedCredits).toBe(2.5);
    expect(pending.plannedCompletionMet).toBe(false);
    const confirmed = calculatePlanProgress({ ...plan, semesters: [{ ...plan.semesters[0], modules: [{ ...planned, recognitionStatus: "CONFIRMED" as const }] }] }, programme);
    expect(confirmed.plannedCompletionMet).toBe(true);
    expect(confirmed.manualReviewModuleIds).toEqual([]);
  });
  it("respektiert eine ausdrücklich leere manuelle Zuordnung", () => {
    expect(createPlannedModule(course(), { assignedAreaId: null, assignmentMode: "MANUAL" }).assignedAreaId).toBeNull();
  });
  it("bereitet Suchtext, Filterwerte und Standardgruppierung pro Modulliste nur einmal vor", () => {
    const modules = [course({ faculty: "Wirtschaft", catalogueYears: [2025, 2026] }), course({ id: "other", code: "B.Test.3", credits: 9, faculty: "Recht", catalogueYears: [2024] })];
    const first = prepareLibrary(modules);
    expect(prepareLibrary(modules)).toBe(first);
    expect(first.years).toEqual([2026, 2025, 2024]);
    expect(first.faculties).toEqual(["Recht", "Wirtschaft"]);
    expect(first.credits).toEqual([6, 9]);
    expect(first.searchText.get("module-a")).toContain("okonomische");
    const grouped = groupedLibrary(modules, "CODE");
    expect(groupedLibrary(modules, "CODE")).toBe(grouped);
  });
  it("bevorzugt im Studiengang eine regelkonform zugeordnete statt der neuesten historischen Fassung", () => {
    const assigned = course({ id: "assigned", moduleVersion: 1, catalogueYears: [2021], defaultAreaId: "core", eligibleAreaIds: ["core"] });
    const historical = course({ id: "historical", moduleVersion: 2, catalogueYears: [2026], credits: 7, defaultAreaId: null, eligibleAreaIds: [], requiresRecognition: true, edition: "LEGACY" });
    const grouped = groupedLibrary([assigned, historical], "CODE");
    expect(grouped[0].current.id).toBe("historical");
    const [preferred] = preferProgrammeAssignments(grouped);
    expect(preferred.current.id).toBe("assigned");
    expect(preferred.versions.map((module) => module.id)).toEqual(["historical", "assigned"]);
  });
});
