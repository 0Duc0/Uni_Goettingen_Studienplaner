import { describe, expect, it } from "vitest";
import { activeSubjectAreas, courseModulesForPlan, professionalisationOptions, resolvePlanProgramme } from "../domain/programme-composition";
import { createStudyPlan } from "../domain/factories";
import type { ProgrammeV3, TwoSubjectProgrammeSelection } from "../domain/models";

function subject(id: string): ProgrammeV3 {
  return {
    schemaVersion: 3, id, name: id, kind: "SUBJECT", origin: "BUNDLED",
    degree: { level: "BACHELOR", credits: 180, semesters: 6 }, subjectCredits: 66,
    areas: [{ id: "core", name: "Kern", minCredits: 42, maxCredits: 42 }, { id: "choice", name: "Wahlpflicht", minCredits: 24, maxCredits: 24 }],
    focuses: [{ id: "focus", name: "Fokus", replacesAreas: ["choice"], areas: [{ id: "focused", name: "Vertiefung", minCredits: 24, maxCredits: 24, selectors: ["code:T.1"] }] }],
    modules: [{ code: "T.1", name: "Testmodul", credits: 6, category: "Wahlpflicht" }],
    thesisEligible: true, teaching: true,
  };
}

const a = subject("a");
const b = subject("b");
const profile: ProgrammeV3 = { ...subject("goe-2fba-studium-generale"), kind: "PROFILE", focuses: undefined, areas: [{ id: "open", name: "Zulässige Wahlmodule", minCredits: 36, maxCredits: 36 }], modules: [] };
const programmes = new Map([a, b, profile].map((programme) => [programme.id, programme]));
const selection: TwoSubjectProgrammeSelection = {
  mode: "TWO_SUBJECT", baseProgrammeId: "goe-2fba", subjectAId: "a", subjectBId: "b", subjectAFocusId: "focus", subjectBFocusId: "focus",
  professionalisationMode: "STUDIUM_GENERALE", professionalProfileId: profile.id, thesisSubjectId: "a", displayName: "A + B",
};

describe("Ordnungsabhängige Studiengangskomposition", () => {
  it("ersetzt einen allgemeinen Wahlbereich durch die gewählte Vertiefung", () => {
    expect(activeSubjectAreas(a, "focus").map((area) => area.id)).toEqual(["core", "focused"]);
    const combined = resolvePlanProgramme(selection, programmes)!;
    expect(combined.areas.map((area) => area.id)).toContain("a:focused");
    expect(combined.areas.map((area) => area.id)).not.toContain("a:choice");
    expect(combined.creditPools?.map((pool) => pool.maxCredits)).toEqual([66, 66, 36, 12]);
    expect(combined.regulationIssues).toEqual([]);
  });

  it("ordnet Fokusmodule neuen Bereichen zu und bietet die Abschlussarbeit an", () => {
    const plan = createStudyPlan({ programmeSelection: selection });
    const courses = courseModulesForPlan(plan, programmes);
    expect(courses.find((course) => course.programmeId === "a" && course.code === "T.1")?.defaultAreaId).toBe("a:focused");
    expect(courses.find((course) => course.code === "BA-ARBEIT")).toMatchObject({ credits: 12, defaultAreaId: "thesis" });
  });

  it("behandelt ein fehlendes Profil als ungeklärte Regel statt als Abschlussnachweis", () => {
    const unresolved = resolvePlanProgramme({ ...selection, professionalisationMode: "NOT_DECIDED", professionalProfileId: undefined }, programmes)!;
    expect(unresolved.regulationIssues?.length).toBeGreaterThan(0);
  });

  it("bietet Lehramt nur für zwei lehramtsfähige Fächer an", () => {
    const teaching = { ...profile, id: "goe-2fba-lehramt" };
    const entries = new Map([...programmes, [teaching.id, teaching]]);
    expect(professionalisationOptions(a, { ...b, teaching: false }, entries).some((option) => option.mode === "TEACHING")).toBe(false);
    expect(professionalisationOptions(a, b, entries).some((option) => option.mode === "TEACHING")).toBe(true);
  });
});
