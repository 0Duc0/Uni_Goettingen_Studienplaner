import { describe, expect, it } from "vitest";
import {
  calculateGradeSummary,
  calculatePlanProgress,
  checkModuleOffering,
  createExamAttempt,
  createPlannedModule,
  createSemester,
  createStudyPlan,
  effectiveExamAttempt,
  eligibleAreasForModule,
  filterAndSortModules,
  findDuplicateModule,
  formatStudyPeriod,
  inferCurrentStudyPeriod,
  modulesEquivalent,
  nextOfferingOffset,
  periodAtOffset,
  programmeModuleToCourseModule,
  renumberSemesters,
  validateAreaAssignment,
  type CourseModule,
  type IdFactory,
  type PlannedModule,
  type ProgrammeV3,
  type StudyPlan,
} from "../domain";

function deterministicIds(): IdFactory {
  let next = 0;
  return (prefix) => `${prefix}-${++next}`;
}

const programme: ProgrammeV3 = {
  schemaVersion: 3,
  id: "test-bsc",
  revision: "2026",
  kind: "MONO_PROGRAM",
  origin: "BUNDLED",
  name: "Teststudiengang",
  degree: { level: "BACHELOR", credits: 18, semesters: 3 },
  startOptions: ["WINTER", "SUMMER"],
  areas: [
    {
      id: "core",
      name: "Pflichtbereich",
      minCredits: 12,
      maxCredits: 12,
      priority: 1,
      selectors: ["prefix:T.CORE."],
      requiredGroups: [["T.CORE.1", "T.CORE.OLD"], ["T.CORE.2"]],
    },
    {
      id: "elective",
      name: "Wahlbereich",
      minCredits: 6,
      maxCredits: 6,
      priority: 2,
    },
  ],
  modules: [
    {
      code: "T.CORE.1",
      name: "Einführung Ökonometrie",
      credits: 6,
      sws: 4,
      offered: "Wintersemester",
      category: "Pflichtbereich",
      eligibleAreas: ["Pflichtbereich"],
      grading: "NUMERIC",
      edition: "CURRENT",
    },
    {
      code: "T.CORE.2",
      name: "Vertiefung",
      credits: 6,
      sws: 2,
      offered: "Sommersemester",
      category: "Pflichtbereich",
      eligibleAreas: ["core"],
      grading: "NUMERIC",
      edition: "COMMON",
    },
    {
      code: "T.WP.1",
      name: "Wahlmodul",
      credits: 6,
      sws: 2,
      offered: "Jedes Semester",
      category: "Wahlbereich",
      eligibleAreas: ["elective"],
      grading: "PASS_FAIL",
      edition: "CURRENT",
    },
  ],
  recommendedPlans: [
    {
      id: "winter",
      name: "Winterstart",
      startTerm: "WINTER",
      semesters: [["T.CORE.1"], ["T.CORE.2"], ["T.WP.1"]],
    },
  ],
  moduleEquivalences: [
    {
      canonicalId: "core-one",
      codes: ["T.CORE.1", "T.CORE.OLD"],
    },
  ],
};

function course(code: string): CourseModule {
  const source = programme.modules.find((module) => module.code === code);
  if (!source) throw new Error(`Testmodul ${code} fehlt.`);
  return programmeModuleToCourseModule(programme, source);
}

function withResult(
  module: CourseModule,
  grade: number | "PASSED" | "FAILED",
  idFactory: IdFactory,
): PlannedModule {
  const planned = createPlannedModule(module, { idFactory });
  const attempt =
    typeof grade === "number"
      ? createExamAttempt({ numericGrade: grade, idFactory })
      : createExamAttempt({ gradeMode: "PASS_FAIL", passStatus: grade, idFactory });
  return {
    ...planned,
    examAttempts: [attempt],
    effectiveAttemptId: attempt.id,
  };
}

function planWithModules(modules: readonly PlannedModule[]): StudyPlan {
  const ids = deterministicIds();
  const base = createStudyPlan({
    name: "Testplan",
    programme,
    studyStart: { season: "WINTER", year: 2025 },
    semesterCount: 3,
    now: new Date("2025-10-01T00:00:00.000Z"),
    idFactory: ids,
  });
  return {
    ...base,
    semesters: base.semesters.map((semester, index) =>
      index === 0 ? { ...semester, modules } : semester,
    ),
  };
}

describe("Studiensemester und Factories", () => {
  it("bildet Winter- und Sommerstarts über Jahresgrenzen korrekt ab", () => {
    const winter = { season: "WINTER", year: 2025 } as const;
    expect(formatStudyPeriod(winter)).toBe("WiSe 2025/26");
    expect(periodAtOffset(winter, 1)).toEqual({ season: "SUMMER", year: 2026 });
    expect(formatStudyPeriod(periodAtOffset(winter, 2))).toBe("WiSe 2026/27");

    const summer = { season: "SUMMER", year: 2026 } as const;
    expect(periodAtOffset(summer, 1)).toEqual({ season: "WINTER", year: 2026 });
    expect(inferCurrentStudyPeriod(new Date(2026, 1, 15))).toEqual({
      season: "WINTER",
      year: 2025,
    });
  });

  it("legt einen Plan aus Abschlussmetadaten an und nummeriert nach Sondersemestern neu", () => {
    const ids = deterministicIds();
    const plan = createStudyPlan({
      programme,
      studyStart: { season: "WINTER", year: 2025 },
      idFactory: ids,
      now: new Date("2025-10-01T00:00:00.000Z"),
    });
    expect(plan.semesters).toHaveLength(3);
    expect(plan.semesters[1]?.title).toBe("2. Semester · SoSe 2026");

    const leave = createSemester({
      kind: "LEAVE",
      countsAsSubjectSemester: false,
      studyStart: plan.studyStart,
      visualIndex: 1,
      idFactory: ids,
    });
    const reordered = renumberSemesters(
      [plan.semesters[0]!, leave, plan.semesters[1]!, plan.semesters[2]!],
      plan.studyStart,
      plan,
    );
    expect(reordered[2]?.subjectSemesterNumber).toBe(2);
    expect(reordered[2]?.title).toBe("2. Semester · WiSe 2026/27");
  });

  it("behält eigene Semestertitel beim Umstellen von Reihenfolge und Studienbeginn", () => {
    const plan = planWithModules([]);
    const [first, second, third] = plan.semesters;
    const nextStart = { season: "SUMMER", year: 2027 } as const;
    const reordered = renumberSemesters(
      [second, { ...first, title: "Praxis und Wahlmodule" }, third],
      nextStart,
      plan,
    );

    expect(reordered.map((semester) => semester.title)).toEqual([
      "1. Semester · SoSe 2027",
      "Praxis und Wahlmodule",
      "3. Semester · SoSe 2028",
    ]);
    expect(reordered[1]?.subjectSemesterNumber).toBe(2);
  });

  it("aktualisiert automatische Titel bei einem Wechsel der Semesterart", () => {
    const plan = planWithModules([]);
    const [first, second, third] = plan.semesters;
    const legacy = { ...plan, semesters: [{ ...first, title: "1. Semester" }, second, third] };
    const semesters = renumberSemesters(
      [
        legacy.semesters[0],
        { ...second, kind: "LEAVE", countsAsSubjectSemester: false },
        { ...third, kind: "ABROAD", title: "Auslandsjahr in Osaka" },
      ],
      plan.studyStart,
      legacy,
    );

    expect(semesters.map((semester) => semester.title)).toEqual([
      "1. Semester · WiSe 2025/26",
      "Urlaubssemester",
      "Auslandsjahr in Osaka",
    ]);
  });

  it("überführt V3-Module einschließlich Empfehlungen und Codeäquivalenz", () => {
    const converted = course("T.CORE.1");
    expect(converted.defaultAreaId).toBe("core");
    expect(converted.recommendedSemesters).toEqual([1]);
    expect(converted.equivalentCodes).toContain("T.CORE.OLD");
    expect(converted.canonicalId).toBe("core-one");
  });
});

describe("Noten und Fortschritt", () => {
  it("berechnet den creditgewichteten Schnitt und ignoriert Fehlversuche", () => {
    const ids = deterministicIds();
    const first = withResult(course("T.CORE.1"), 2, ids);
    const second = withResult(course("T.CORE.2"), 4, ids);
    const failed = withResult({ ...course("T.WP.1"), gradeMode: "NUMERIC" }, 5, ids);
    const summary = calculateGradeSummary([first, second, failed], programme);

    expect(summary.average).toBe(3);
    expect(summary.gradedCredits).toBe(12);
    expect(summary.passedCredits).toBe(12);
    expect(summary.failedCredits).toBe(6);
  });

  it("verliert das Ergebnis eines bestandenen Altmoduls nicht durch eine leere Dublette", () => {
    const ids = deterministicIds();
    const passed = withResult(course("T.CORE.1"), 2.3, ids);
    const emptyDuplicate = createPlannedModule(
      {
        ...course("T.CORE.1"),
        id: "legacy-empty",
        code: "T.CORE.OLD",
        canonicalId: undefined,
        equivalentCodes: [],
      },
      { idFactory: ids },
    );
    const summary = calculateGradeSummary([emptyDuplicate, passed], programme);
    expect(summary.passedCredits).toBe(6);
    expect(summary.average).toBe(2.3);
  });

  it("behält das letzte Ergebnis eines importierten Moduls, wenn ein offener Versuch ausgewählt ist", () => {
    const idFactory = deterministicIds();
    const passed = withResult(course("T.CORE.1"), 2.3, idFactory);
    const scheduled = createExamAttempt({ type: "IMPROVEMENT", examDate: "2027-01-21", idFactory });
    const imported = {
      ...passed,
      examAttempts: [...passed.examAttempts, scheduled],
      effectiveAttemptId: scheduled.id,
    };
    const failedDuplicate = withResult(course("T.CORE.1"), 5, idFactory);

    expect(effectiveExamAttempt(imported)?.numericGrade).toBe(2.3);
    expect(calculateGradeSummary([imported, failedDuplicate], programme)).toMatchObject({
      average: 2.3,
      passedCredits: 6,
      failedCredits: 0,
    });
  });

  it("begrenzt Credits je Bereich und prüft Pflichtalternativen", () => {
    const ids = deterministicIds();
    const first = withResult(course("T.CORE.1"), 2, ids);
    const second = withResult(course("T.CORE.2"), 3, ids);
    const elective = withResult(course("T.WP.1"), "PASSED", ids);
    const excess = createPlannedModule(
      { ...course("T.WP.1"), id: "extra", code: "T.WP.2", canonicalId: undefined },
      { idFactory: ids },
    );
    const plan = planWithModules([first, second, elective, excess]);
    const progress = calculatePlanProgress(plan, programme);

    expect(progress.plannedCredits).toBe(24);
    expect(progress.allocatedPlannedCredits).toBe(18);
    expect(progress.remainingToPlan).toBe(0);
    expect(progress.areas.find((area) => area.areaId === "core")?.plannedRequirementsMet).toBe(true);
    expect(progress.areas.find((area) => area.areaId === "elective")?.excessCredits).toBe(6);
  });
});

describe("Regeln, Angebot und Duplikate", () => {
  it("ermittelt zulässige Bereiche aus Referenzen und Selektoren", () => {
    const module = course("T.CORE.1");
    expect(eligibleAreasForModule(module, programme).map((area) => area.id)).toEqual(["core"]);
    expect(validateAreaAssignment(module, "core", programme).valid).toBe(true);
    expect(validateAreaAssignment(module, "elective", programme)).toMatchObject({
      valid: false,
      reason: "MODULE_NOT_ELIGIBLE",
    });
  });

  it("warnt bei einem unpassenden Angebotssemester, ohne unbekannte Angaben zu blockieren", () => {
    const winterModule = course("T.CORE.1");
    expect(
      checkModuleOffering(winterModule, { season: "SUMMER", year: 2026 }),
    ).toMatchObject({ compatible: false, reason: "WRONG_SEASON" });
    expect(
      checkModuleOffering(
        { ...winterModule, offered: "Nach Modulangebot" },
        { season: "SUMMER", year: 2026 },
      ),
    ).toMatchObject({ compatible: true, reason: "UNKNOWN" });
  });

  it("behandelt Angebote jedes zweite Sommersemester als saisonal und jahrgangsabhängig", () => {
    const module = { ...course("T.CORE.2"), offered: "jedes zweite Sommersemester" };
    const summer = { season: "SUMMER", year: 2026 } as const;
    expect(checkModuleOffering(module, summer)).toMatchObject({
      compatible: true,
      reason: "IRREGULAR",
      expectedSeason: "SUMMER",
    });
    expect(checkModuleOffering(module, { ...summer, season: "WINTER" })).toMatchObject({
      compatible: false,
      reason: "WRONG_SEASON",
    });
    expect(nextOfferingOffset(module, summer)).toBe(Number.POSITIVE_INFINITY);
  });

  it("erkennt alte und neue Codes derselben Leistung als Dublette", () => {
    const current = course("T.CORE.1");
    const legacy: CourseModule = {
      ...current,
      id: "legacy-module",
      code: "T.CORE.OLD",
      canonicalId: undefined,
      equivalentCodes: [],
      edition: "LEGACY",
    };
    expect(modulesEquivalent(current, legacy, programme)).toBe(true);

    const ids = deterministicIds();
    const plan = planWithModules([createPlannedModule(current, { idFactory: ids })]);
    expect(findDuplicateModule(plan, legacy, programme)).toMatchObject({
      reason: "EQUIVALENT_CODE",
    });
  });
});

describe("Katalogfilter und Sortierung", () => {
  it("sucht akzentunabhängig, filtert Ansichten und sortiert stabil", () => {
    const modules = programme.modules.map((module) =>
      programmeModuleToCourseModule(programme, module),
    );
    expect(
      filterAndSortModules(modules, { query: "okonometrie", view: "CURRENT" }, "NAME"),
    ).toHaveLength(1);
    expect(
      filterAndSortModules(modules, { offering: "SUMMER" }, "CODE").map(
        (module) => module.code,
      ),
    ).toEqual(["T.CORE.2", "T.WP.1"]);
    expect(
      filterAndSortModules(modules, {}, "CREDITS_DESC").map((module) => module.code),
    ).toEqual(["T.CORE.1", "T.CORE.2", "T.WP.1"]);
  });
});
