import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStudyPlan } from "../domain/factories";
import { courseModulesForPlan } from "../domain/programme-composition";
import type { StudyPeriod } from "../domain/models";
import { loadCatalog, toDomainProgramme } from "../services/catalog";
import { applyStudyPath, selectStudyPath } from "../services/official-study-paths";

afterEach(() => vi.unstubAllGlobals());

describe("Amtlich empfohlene Studienverläufe", () => {
  it("ordnet alle vorbelegten Pflichtmodule mit dem gebündelten Katalog eindeutig zu", async () => {
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      const file = new URL(`../../public${path}`, import.meta.url);
      return new Response(await readFile(file, "utf8"));
    }));
    const loading = loadCatalog();
    expect(loadCatalog()).toBe(loading);
    const { programs, officialModules } = await loading;
    const scenarios = [
      ["bsc-betriebswirtschaftslehre-goettingen", "WINTER", 19, "B.WIWI-BWL.0111", 0],
      ["bsc-betriebswirtschaftslehre-goettingen", "SUMMER", 20, "B.WIWI-BWL.0111", 1],
      ["bsc-wirtschaftsinformatik-goettingen", "WINTER", 14, "B.Inf.1101", 0],
      ["bsc-wirtschaftsinformatik-goettingen", "SUMMER", 15, "B.Inf.1101", 1],
    ] as const;
    for (const [programmeId, season, page, code, semesterIndex] of scenarios) {
      const definition = programs.find((entry) => entry.id === programmeId)!;
      const studyStart: StudyPeriod = { year: 2027, season };
      const programme = toDomainProgramme(definition, officialModules);
      const plan = createStudyPlan({ studyStart, programmeSelection: { mode: "SINGLE", programmeId, variantId: "OPTION_B_NEU" } });
      const path = selectStudyPath(definition.recommendedPlans, studyStart, "OPTION_B_NEU")!;
      const filled = applyStudyPath(plan, path, courseModulesForPlan(plan, new Map([[programmeId, programme]])));
      expect(path.sourceUrl).toContain("https://www.uni-goettingen.de/");
      expect(path.sourcePage).toBe(page);
      expect(filled.semesters[semesterIndex].modules.map((module) => module.module.code)).toContain(code);
      expect(filled.semesters.map((semester) => semester.modules.length)).toEqual(path.semesters.map((codes) => codes.length));
      expect(filled.semesters.every((semester) => semester.modules.every((module) => module.assignedAreaId && module.module.catalogueStatus === "FACTS_CHECKED"))).toBe(true);
      expect(selectStudyPath(definition.recommendedPlans, studyStart, "OPTION_A_UEBERGANG")).toBeUndefined();
      expect(selectStudyPath(definition.recommendedPlans, { ...studyStart, year: 2025 }, "OPTION_B_NEU")).toBeUndefined();
    }
  });
});
