import economicsSources from "../../docs/regulations/economics/sources.json";
import { compareStudyPeriods } from "../domain/academic-terms";
import { createPlannedModule } from "../domain/factories";
import type { CourseModule, RecommendedPlanV3, StudyPeriod, StudyPlan } from "../domain/models";

const newRegulationsStart: StudyPeriod = { year: 2026, season: "WINTER" };

function officialPath(
  programme: "bwl" | "winf",
  startTerm: StudyPeriod["season"],
  sourcePage: number,
  semesters: RecommendedPlanV3["semesters"],
): RecommendedPlanV3 {
  return {
    id: `${programme}-${startTerm.toLowerCase()}-2026`,
    name: `Pflichtmodule bei Beginn im ${startTerm === "WINTER" ? "Wintersemester" : "Sommersemester"}`,
    startTerm,
    variantId: "OPTION_B_NEU",
    validFrom: newRegulationsStart,
    sourceUrl: economicsSources.sources.find((source) => source.file === `${programme}-neue-psto-2026.pdf`)?.url,
    sourcePage,
    semesters,
  };
}

// Transcribed from the semester columns of the official PStO appendices.
// Includes individually named mandatory modules with module codes. Elective
// groups, individually chosen courses and the thesis remain open in the plan.
const studyPaths: Readonly<Record<string, readonly RecommendedPlanV3[]>> = {
  "bsc-betriebswirtschaftslehre-goettingen": [
    officialPath("bwl", "WINTER", 19, [
      ["B.WIWI-ECON.0001", "B.WIWI-BWL.0111", "B.WIWI-WIN.0039", "B.WIWI-BWL.0004", "B.WIWI-QMW.0015"],
      ["B.WIWI-ECON.0005", "B.WIWI-ECON.0002", "B.WIWI-BWL.0112", "B.WIWI-QMW.0016"],
      ["B.WIWI-BWL.0110", "B.WIWI-BWL.0002", "B.WIWI-BWL.0005"],
      ["B.WIWI-ECON.0003", "B.WIWI-BWL.0003", "B.WIWI-WIN.0038", "B.WIWI-ECON.0006"],
      [],
      [],
    ]),
    officialPath("bwl", "SUMMER", 20, [
      ["B.WIWI-ECON.0005", "B.WIWI-BWL.0112", "B.WIWI-ECON.0001", "B.WIWI-ECON.0002", "B.WIWI-QMW.0015"],
      ["B.WIWI-BWL.0111", "B.WIWI-WIN.0039", "B.WIWI-BWL.0004", "B.WIWI-QMW.0016"],
      ["B.WIWI-ECON.0003", "B.WIWI-BWL.0003", "B.WIWI-WIN.0038", "B.WIWI-ECON.0006"],
      ["B.WIWI-BWL.0110", "B.WIWI-BWL.0002", "B.WIWI-BWL.0005"],
      [],
      [],
    ]),
  ],
  "bsc-wirtschaftsinformatik-goettingen": [
    officialPath("winf", "WINTER", 14, [
      ["B.WIWI-ECON.0001", "B.WIWI-QMW.0015", "B.Inf.1101", "B.WIWI-WIN.0039"],
      ["B.WIWI-BWL.0112", "B.WIWI-QMW.0016", "B.Inf.1102", "B.WIWI-ECON.0006"],
      ["B.WIWI-BWL.0004", "B.WIWI-BWL.0111", "B.WIWI-WIN.0001", "B.WIWI-WIN.0002", "B.WIWI-ECON.0005"],
      ["B.WIWI-ECON.0003", "B.WIWI-WIN.0038"],
      ["B.WIWI-WIN.0027"],
      [],
    ]),
    officialPath("winf", "SUMMER", 15, [
      ["B.WIWI-QMW.0015", "B.WIWI-BWL.0112", "B.WIWI-ECON.0001", "B.WIWI-ECON.0005"],
      ["B.WIWI-QMW.0016", "B.WIWI-BWL.0111", "B.WIWI-WIN.0039", "B.Inf.1101"],
      ["B.WIWI-WIN.0038", "B.Inf.1102", "B.WIWI-ECON.0006"],
      ["B.WIWI-ECON.0003", "B.WIWI-WIN.0002", "B.WIWI-WIN.0001", "B.WIWI-BWL.0004"],
      ["B.WIWI-WIN.0027"],
      [],
    ]),
  ],
};

export function getOfficialStudyPaths(programmeId: string): readonly RecommendedPlanV3[] | undefined {
  return Object.prototype.hasOwnProperty.call(studyPaths, programmeId) ? studyPaths[programmeId] : undefined;
}

export function selectStudyPath(
  paths: readonly RecommendedPlanV3[] | undefined,
  studyStart: StudyPeriod,
  variantId: string | undefined,
): RecommendedPlanV3 | undefined {
  return paths?.find((path) => path.startTerm === studyStart.season
    && (!path.variantId || path.variantId === variantId)
    && (!path.validFrom || compareStudyPeriods(studyStart, path.validFrom) >= 0));
}

export function applyStudyPath(plan: StudyPlan, path: RecommendedPlanV3, modules: readonly CourseModule[]): StudyPlan {
  const currentModules = modules.filter((module) => module.edition !== "LEGACY" && module.defaultAreaId
    && !module.requiresRecognition && module.catalogueStatus !== "UNVERIFIED");
  const byCode = new Map(currentModules.map((module) => [module.code.toLocaleUpperCase("de"), module]));
  const used = new Set<string>();
  return {
    ...plan,
    semesters: plan.semesters.map((semester, index) => ({
      ...semester,
      modules: (path.semesters[index] ?? []).flatMap((code) => {
        const key = code.toLocaleUpperCase("de");
        if (used.has(key)) return [];
        const module = byCode.get(key);
        if (!module) throw new Error(`Das Pflichtmodul ${code} kann im aktuellen Katalog nicht eindeutig zugeordnet werden. Du kannst einen leeren Plan anlegen.`);
        used.add(key);
        return [createPlannedModule(module)];
      }),
    })),
  };
}
