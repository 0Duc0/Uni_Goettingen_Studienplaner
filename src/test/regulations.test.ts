import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import factsData from "../../public/data/handbook-facts.json";
import { applyHandbookFacts, parseProgrammeDocument, toDomainProgramme, type HandbookFacts } from "../services/catalog";
import { courseModulesForPlan, resolvePlanProgramme } from "../domain/programme-composition";
import { createExamAttempt, createPlannedModule, createStudyPlan } from "../domain/factories";
import { calculatePlanProgress, evaluateAreaRule, evaluateCreditPool } from "../domain/progress";
import { validateAreaAssignment } from "../domain/area-rules";
import type { CourseModule, ProgrammeV3, TwoSubjectProgrammeSelection } from "../domain/models";

const facts = factsData as HandbookFacts;
const programmes = new Map<string, ProgrammeV3>();
beforeAll(async () => {
  const manifest = JSON.parse(await readFile(new URL("../../public/data/programs/index.json", import.meta.url), "utf8"));
  for (const file of manifest.programs as string[]) {
    const raw = await readFile(new URL(`../../public/data/programs/${file}`, import.meta.url), "utf8");
    const program = applyHandbookFacts(parseProgrammeDocument(raw), facts.programmes[file]);
    programmes.set(program.id, toDomainProgramme(program, new Map()));
  }
});

const single = (id: string, focusId?: string, variantId = "OPTION_B_NEU") => ({ mode: "SINGLE" as const, programmeId: id, displayName: id, focusId, variantId });
const selection = (a: string, b: string, aFocus?: string, bFocus?: string): TwoSubjectProgrammeSelection => ({ mode: "TWO_SUBJECT", baseProgrammeId: "goe-2fba", subjectAId: a, subjectBId: b, subjectAFocusId: aFocus, subjectBFocusId: bFocus, professionalisationMode: "STUDIUM_GENERALE", professionalProfileId: "goe-2fba-studium-generale", thesisSubjectId: a, displayName: "Test" });
function populatedPlan(courses: CourseModule[]) {
  const plan = createStudyPlan({ semesterCount: 1 });
  return { ...plan, semesters: [{ ...plan.semesters[0], modules: courses.map((course) => createPlannedModule(course)) }] };
}

describe("Amtliche Regelungsfälle vom 06.11.2026", () => {
  it("trennt SDS-Schwerpunkte und abweichende Pflichtmodule nach alter/neuer Ordnung", () => {
    const id = "goe-ba-sustainable-development-studies";
    const old = resolvePlanProgramme(single(id, "nachhaltigkeit", "OPTION_A_UEBERGANG"), programmes)!;
    const current = resolvePlanProgramme(single(id, "nachhaltigkeit"), programmes)!;
    expect(old.areas.find((area) => area.id === "focus-nachhaltigkeit")?.requiredGroups).toContainEqual(["B.WIWI-SDS.0014"]);
    expect(current.areas.find((area) => area.id === "focus-nachhaltigkeit")?.requiredGroups).toContainEqual(["B.Agr.0430"]);
    expect(current.areas.filter((area) => /Schwerpunkt/.test(area.name))).toHaveLength(1);
    expect(old.creditPools?.[0].maxCredits).toBe(54);
    expect(current.creditPools?.[0].maxCredits).toBe(48);
    expect(resolvePlanProgramme(single(id), programmes)?.regulationIssues?.length).toBeGreaterThan(0);
  });

  it("verlangt in BWL neue Ordnung zwei interdisziplinäre Module und ein amtliches Seminar", () => {
    const p = resolvePlanProgramme(single("bsc-betriebswirtschaftslehre-goettingen"), programmes)!;
    expect(p.areas.find((area) => area.name === "Interdisziplinäre Grundlagen")?.moduleCountRules?.[0]).toMatchObject({ minCount: 2, maxCount: 2, codes: ["B.WIWI-ECON.0007", "B.WIWI-VWL.0113", "B.WIWI-VWL.0114"] });
    expect(p.areas.find((area) => area.name === "Betriebswirtschaftliche Spezialisierung")?.requiredGroups?.[1]).toContain("B.WIWI-WIN.0027");
  });

  it("ordnet amtliche OPH-Ersatzmodule der Übergangsordnung und die neue Steuerfassung der Spezialisierung zu", () => {
    const selection = single("bsc-betriebswirtschaftslehre-goettingen", undefined, "OPTION_A_UEBERGANG");
    const plan = createStudyPlan({ programmeSelection: selection });
    const programme = resolvePlanProgramme(selection, programmes)!;
    const courses = courseModulesForPlan(plan, programmes);
    const micro = courses.find((module) => module.code === "B.WIWI-VWL.0113")!;
    const previousMicro = courses.find((module) => module.code === "B.WIWI-OPH.0007")!;
    const taxes = courses.find((module) => module.code === "B.WIWI-BWL.0001" && module.edition !== "LEGACY")!;
    const previousTaxes = { ...taxes, name: "Unternehmenssteuern I", edition: "LEGACY" as const };

    expect(micro.defaultAreaId).toBe("orientierungsphase");
    expect(validateAreaAssignment(micro, "orientierungsphase", programme).valid).toBe(true);
    expect(validateAreaAssignment(previousMicro, "orientierungsphase", programme).valid).toBe(true);
    expect(validateAreaAssignment(taxes, "betriebswirtschaftliche-vertiefung", programme).valid).toBe(false);
    expect(validateAreaAssignment(previousTaxes, "betriebswirtschaftliche-vertiefung", programme).valid).toBe(true);
    expect(validateAreaAssignment(taxes, "betriebswirtschaftliche-spezialisierung", programme).valid).toBe(true);

    const orientation = programme.areas.find((area) => area.id === "orientierungsphase")!;
    const double = evaluateAreaRule(orientation, [createPlannedModule(micro), createPlannedModule(previousMicro)]);
    expect(double.moduleCountRules.find((rule) => rule.codes.includes(micro.code))).toMatchObject({ plannedCount: 2, planned: false });
  });

  it("lässt das BWL Entrepreneurial Project als Praktikumsersatz zu und folgt den Wahlbereichslisten", () => {
    const bwl = single("bsc-betriebswirtschaftslehre-goettingen");
    const bwlProgramme = resolvePlanProgramme(bwl, programmes)!;
    const courses = courseModulesForPlan(createStudyPlan({ programmeSelection: bwl }), programmes);
    const project = courses.find((module) => module.code === "B.WIWI-ECON.0009")!;
    const excludedModule = courses.find((module) => module.code === "B.WIWI-ECON.0004")!;
    expect(validateAreaAssignment(project, "betriebswirtschaftliche-praxis", bwlProgramme).valid).toBe(true);
    expect(validateAreaAssignment(excludedModule, "wahlbereich", bwlProgramme).valid).toBe(false);

    const winf = single("bsc-wirtschaftsinformatik-goettingen", undefined, "OPTION_A_UEBERGANG");
    const winfProgramme = resolvePlanProgramme(winf, programmes)!;
    const winfCourses = courseModulesForPlan(createStudyPlan({ programmeSelection: winf }), programmes);
    const macro = winfCourses.find((module) => module.code === "B.WIWI-VWL.0114")!;
    const econometrics = winfCourses.find((module) => module.code === "B.WIWI-VWL.0007")!;
    expect(validateAreaAssignment(macro, "freier-wahlbereich", winfProgramme).valid).toBe(false);
    expect(validateAreaAssignment(econometrics, "freier-wahlbereich", winfProgramme).valid).toBe(true);
  });

  it("zählt für WINF alte BWL-Wahlmodule und neue interdisziplinäre Optionen in der amtlichen Anzahl", () => {
    const id = "bsc-wirtschaftsinformatik-goettingen";
    const old = resolvePlanProgramme(single(id, undefined, "OPTION_A_UEBERGANG"), programmes)!;
    const current = resolvePlanProgramme(single(id), programmes)!;
    expect(old.areas.find((area) => area.id === "betriebswirtschaftslehre")?.moduleCountRules?.[0]).toMatchObject({ minCount: 3, maxCount: 3 });
    expect(current.areas.find((area) => area.id === "interdisziplinare-grundlagen")?.moduleCountRules?.[0]).toMatchObject({ minCount: 1, maxCount: 1 });
  });

  it("meldet offene Option-A-Leistungen nach Sommersemester 2029", () => {
    const chosen = single("bsc-betriebswirtschaftslehre-goettingen", undefined, "OPTION_A_UEBERGANG");
    const plan = createStudyPlan({ programmeSelection: chosen, studyStart: { year: 2026, season: "SUMMER" }, semesterCount: 8 });
    const programme = resolvePlanProgramme(chosen, programmes)!;
    const module = createPlannedModule(courseModulesForPlan(plan, programmes)[0]);
    const issuesIn = (index: number, entry = module) => calculatePlanProgress({
      ...plan,
      semesters: plan.semesters.map((semester, current) => current === index ? { ...semester, modules: [entry] } : semester),
    }, programme).regulationIssues;
    const hasDeadlineWarning = (issues: readonly string[]) => issues.some((issue) => issue.includes("Sommersemester 2029"));
    const passed = createExamAttempt({ numericGrade: 2 });

    expect(hasDeadlineWarning(issuesIn(6))).toBe(false);
    expect(hasDeadlineWarning(issuesIn(7))).toBe(true);
    expect(hasDeadlineWarning(issuesIn(7, { ...module, examAttempts: [passed] }))).toBe(false);
  });

  it("prüft alte und neue Fassungen an der Übergangsgrenze anhand ihres Plansemesters", () => {
    const chosen = single("bsc-betriebswirtschaftslehre-goettingen", undefined, "OPTION_A_UEBERGANG");
    const plan = createStudyPlan({ programmeSelection: chosen, studyStart: { year: 2026, season: "SUMMER" }, semesterCount: 2 });
    const programme = resolvePlanProgramme(chosen, programmes)!;
    const courses = courseModulesForPlan(plan, programmes);
    const old = courses.find((module) => module.code === "B.WIWI-OPH.0007")!;
    const replacement = courses.find((module) => module.code === "B.WIWI-VWL.0113")!;
    const unfinishedOldSnapshot = createPlannedModule({ ...old, validUntil: null });
    const newEntry = createPlannedModule(replacement);
    const crossed = {
      ...plan,
      semesters: [
        { ...plan.semesters[0], modules: [newEntry] },
        { ...plan.semesters[1], modules: [unfinishedOldSnapshot] },
      ],
    };

    expect(old.validUntil).toEqual({ year: 2026, season: "SUMMER" });
    expect(replacement.validFrom).toEqual({ year: 2026, season: "WINTER" });
    expect(calculatePlanProgress(crossed, programme).regulationIssues).toContainEqual(
      expect.stringMatching(/außerhalb der Gültigkeit.*B.WIWI-VWL.0113.*B.WIWI-OPH.0007/),
    );
  });

  it("prüft gekoppelte BWL-Grenzen und den gemeinsamen WINF-Spezialisierungsrahmen", () => {
    const old = resolvePlanProgramme(single("bsc-betriebswirtschaftslehre-goettingen", undefined, "OPTION_A_UEBERGANG"), programmes)!;
    const pool = old.creditPools![0];
    expect(pool).toMatchObject({ minCredits: 60, maxCredits: 102 });
    const areas = pool.areaIds.map((id, index) => ({ ...evaluateAreaRule(old.areas.find((area) => area.id === id)!, []), creditedPlannedCredits: index ? 30 : 24 }));
    expect(evaluateCreditPool(pool, areas).plannedRequirementsMet).toBe(false);
    expect(evaluateCreditPool(pool, areas.map((area) => ({ ...area, creditedPlannedCredits: 30 }))).plannedRequirementsMet).toBe(true);
    const current = resolvePlanProgramme(single("bsc-wirtschaftsinformatik-goettingen"), programmes)!;
    expect(current.creditPools?.[0]).toMatchObject({ minCredits: 51, maxCredits: 63 });
    expect(current.creditPools?.[0].areaIds).toHaveLength(4);
    const previous = resolvePlanProgramme(single("bsc-wirtschaftsinformatik-goettingen", undefined, "OPTION_A_UEBERGANG"), programmes)!;
    expect(previous.areas.find((area) => area.name === "Vertiefung Wirtschaftsinformatik")?.coverageRules?.[0]).toMatchObject({ minGroups: 3, minCredits: 18 });
    expect(previous.areas.find((area) => area.name === "Vertiefung Informatik")?.requiredGroups).not.toContainEqual(expect.arrayContaining(["B.Inf.1842"]));
  });

  it("zählt ein mehrfach gelistetes Modul nicht als drei Schwerpunktbelegungen", () => {
    const courses = courseModulesForPlan(createStudyPlan({ programmeSelection: single("bsc-wirtschaftsinformatik-goettingen") }), programmes);
    const source = courses[0];
    const rule = { id: "coverage", name: "Test", coverageRules: [{ groups: [1, 2, 3].map((index) => ({ name: String(index), codes: [source.code] })), minGroups: 3, minCredits: 18 }] };
    const progress = evaluateAreaRule(rule, [createPlannedModule({ ...source, credits: 18 })]);
    expect(progress.coverageRules[0]).toMatchObject({ plannedGroups: 1, plannedCredits: 18, planned: false });
  });

  it("verhindert 18 C Sprachen oder Schlüsselkompetenzen im VWL-Wahlbereich", () => {
    const p = resolvePlanProgramme(single("goe-bsc-volkswirtschaftslehre-2026"), programmes)!;
    const area = p.areas.find((entry) => entry.id === "electives")!;
    const source = courseModulesForPlan(createStudyPlan({ programmeSelection: single(p.id) }), programmes)[0];
    const language = evaluateAreaRule(area, [createPlannedModule({ ...source, code: "SK.FS.FR.C1", credits: 18 })]);
    const skills = evaluateAreaRule(area, [createPlannedModule({ ...source, code: "SK.TEST", credits: 18 })]);
    expect(language.plannedRequirementsMet).toBe(false);
    expect(skills.plannedRequirementsMet).toBe(false);
    const mixed = evaluateAreaRule(area, [createPlannedModule({ ...source, code: "SK.FS.FR.C1", credits: 9 }), createPlannedModule({ ...source, code: "SK.TEST", credits: 9 })]);
    expect(mixed.plannedRequirementsMet).toBe(true);
  });

  it("verwendet bei neuen Modulen Handbook-Credits, bewahrt historische Leistungssnapshots", () => {
    const file = "2FBA-Volkswirtschaftslehre-Goettingen.studiengang";
    const book = facts.programmes[file];
    const program = applyHandbookFacts({ schemaVersion: 3, id: "test", name: "Test", kind: "SUBJECT", degree: { level: "BACHELOR", credits: 66, semesters: 6 }, areas: [], modules: [
      { code: "B.WIWI-QMW.0008", name: "Aktuell", credits: 6 },
      { code: "B.WIWI-QMW.0008", name: "Alt", credits: 6, edition: "LEGACY" },
      { code: "NICHT.IM.BUCH", name: "Unbestätigt", credits: 90 },
    ] }, book);
    expect(program.modules[0]).toMatchObject({ credits: 9, catalogueStatus: "FACTS_CHECKED" });
    expect(program.modules[1]).toMatchObject({ credits: 6, catalogueStatus: "HISTORIC" });
    expect(program.modules[2].catalogueStatus).toBe("UNVERIFIED");
  });

  it("bildet Sinologie mit außerfachlichem Bereich und Schlüsselkompetenzen ab", () => {
    const p = resolvePlanProgramme(single("goe-ba-moderne-sinologie", "standard"), programmes)!;
    expect(p.areas.find((area) => area.id === "external")?.minCredits).toBe(37);
    expect(p.areas.find((area) => area.id === "key-skills")?.minCredits).toBe(9);
    expect(p.areas.reduce((sum, area) => sum + (area.minCredits ?? 0), 0)).toBe(175);
    expect(p.modules.find((module) => module.code === "B.OAW.MS.021")?.grading).toBe("PASS_FAIL");
  });

  it("verlangt VWL-Zeugnisschwerpunkte nicht zusätzlich und bindet WiPäd an ein Zweitfach", () => {
    const vwl = resolvePlanProgramme(single("goe-bsc-volkswirtschaftslehre-2026"), programmes)!;
    expect(vwl.focuses).toBeUndefined();
    expect(vwl.regulationIssues).toEqual([]);
    const wipaed = resolvePlanProgramme(single("goe-ba-wirtschaftspaedagogik", "zweitfach-englisch"), programmes)!;
    const second = wipaed.areas.find((area) => area.id === "second-subject");
    expect(second?.selectors).toEqual(["prefix:B.Eng."]);
    expect(wipaed.areas.filter((area) => area.name.includes("Zweites Unterrichtsfach"))).toHaveLength(1);
    expect(wipaed.regulationIssues?.length).toBeGreaterThan(0);
  });

  it("weist uneindeutige Ordnungen und für neue Kohorten unzulässige Übergangspläne aus", () => {
    const unresolved = resolvePlanProgramme(single("bsc-betriebswirtschaftslehre-goettingen", undefined, "falsch"), programmes)!;
    expect(unresolved.regulationIssues?.length).toBeGreaterThan(0);
    const chosen = single("bsc-betriebswirtschaftslehre-goettingen", undefined, "OPTION_A_UEBERGANG");
    const programme = resolvePlanProgramme(chosen, programmes)!;
    const plan = createStudyPlan({ programmeSelection: chosen, studyStart: { year: 2026, season: "WINTER" } });
    expect(calculatePlanProgress(plan, programme).regulationIssues.some((issue) => issue.includes("nicht zulässig"))).toBe(true);
  });

  it("lässt im Modernes-China-Erstsprachenweg die amtlichen Alternativen zu", () => {
    const subject = programmes.get("goe-2fba-modernes-china")!;
    const focus = subject.focuses?.find((entry) => entry.id === "ohne-fokus-erstsprache");
    expect(focus?.areas?.find((area) => area.id === "native-one")?.moduleCountRules?.[0]).toMatchObject({ minCount: 1, maxCount: 1 });
    expect(focus?.areas?.find((area) => area.id === "native-choice")?.selectors).toContain("code:S.RW.3502");
    expect(subject.professionalProfiles?.[0].areas?.[0].selectors).toContain("code:B.OAW.MS.02a");
  });

  it("teilt Sport-Fachdidaktik 3+3 C auf, ohne Credits doppelt zu zählen", () => {
    const chosen = { ...selection("goe-2fba-sport", "goe-2fba-chinesisch-als-fremdsprache", "sport", "standard"), professionalisationMode: "TEACHING" as const, professionalProfileId: "goe-2fba-lehramt" };
    const plan = createStudyPlan({ programmeSelection: chosen });
    const p = resolvePlanProgramme(chosen, programmes)!;
    const module = courseModulesForPlan(plan, programmes).find((course) => course.code === "B.Spo.250")!;
    expect(module.credits).toBe(6);
    const progress = calculatePlanProgress(populatedPlan([module]), p);
    expect(progress.plannedCredits).toBe(6);
    expect(progress.allocatedPlannedCredits).toBe(6);
    expect(progress.areas.find((area) => area.areaId === "goe-2fba-sport:sport")?.plannedCredits).toBe(3);
    expect(progress.areas.find((area) => area.areaId === "professionalisation:fachdidaktik-fach-a")?.plannedCredits).toBe(3);
    expect(p.regulationIssues?.some((issue) => issue.includes("Ausnahmegenehmigung"))).toBe(true);
  });

  it("behandelt fachlich unzulässige Sport-Profile als ungeklärte Regel", () => {
    const p = resolvePlanProgramme(selection("goe-2fba-sport", "goe-2fba-vwl", "sport", "allgemeine-vwl"), programmes)!;
    expect(p.regulationIssues?.some((issue) => issue.includes("Professionalisierungsprofil voraus"))).toBe(true);
  });

  it("lässt frühere Bereichsreferenzen eine geprüfte Auswahlliste nicht umgehen", () => {
    const p = resolvePlanProgramme(single("goe-ba-moderne-sinologie", "standard"), programmes)!;
    const arbitrary: CourseModule = { id: "bad", code: "NOT.ALLOWED", name: "Falsch", description: "", credits: 18, sws: 0, offered: "", category: "Wahlpflicht", programmeId: p.id, gradeMode: "NUMERIC", edition: "CURRENT", source: "", equivalentCodes: [], keywords: [], eligibleAreaIds: ["sinology-choice"], defaultAreaId: "sinology-choice", recommendedSemesters: [] };
    expect(validateAreaAssignment(arbitrary, "sinology-choice", p).valid).toBe(false);
    const progress = calculatePlanProgress(populatedPlan([arbitrary]), p);
    expect(progress.allocatedPlannedCredits).toBe(0);
    expect(progress.invalidAssignmentModuleIds).toHaveLength(1);
  });
});
