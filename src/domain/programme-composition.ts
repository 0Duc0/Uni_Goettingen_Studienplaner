import { eligibleAreasForModule, programmeProfileKeyForPlan } from "./area-rules";
import { programmeModuleToCourseModule } from "./factories";
import type {
  AreaDefinitionV3,
  CourseModule,
  CreditPoolDefinition,
  ProfessionalisationMode,
  ProgrammeSelection,
  ProgrammeProfileKey,
  ProgrammeV3,
  StudyPlan,
  TwoSubjectProgrammeSelection,
} from "./models";

export function activeSubjectAreas(programme: ProgrammeV3, focusId?: string, variant?: ProgrammeProfileKey): readonly AreaDefinitionV3[] {
  const focus = programme.focuses?.find((entry) => entry.id === focusId);
  const replaced = new Set((focus?.replacesAreas ?? []).map(normalize));
  return [
    ...programme.areas.filter((area) => !replaced.has(normalize(area.id)) && !replaced.has(normalize(area.name))),
    ...((variant && focus?.areasByVariant?.[variant]) || focus?.areas || []),
  ];
}

export function professionalisationOptions(
  subjectA: ProgrammeV3,
  subjectB: ProgrammeV3,
  programmes: ReadonlyMap<string, ProgrammeV3>,
): Array<{ id: string; name: string; mode: ProfessionalisationMode }> {
  const options: Array<{ id: string; name: string; mode: ProfessionalisationMode }> = [];
  const required = subjectA.requiredProfessionalisationMode ?? subjectB.requiredProfessionalisationMode;
  if (!required || required === "STUDIUM_GENERALE") {
    if (programmes.has("goe-2fba-studium-generale")) {
      options.push({ id: "goe-2fba-studium-generale", name: "Studium generale · 36 C", mode: "STUDIUM_GENERALE" });
    }
  }
  if ((!required || required === "TEACHING") && subjectA.teaching && subjectB.teaching && programmes.has("goe-2fba-lehramt")) {
    options.push({ id: "goe-2fba-lehramt", name: "Lehramtbezogenes Profil · 36 C", mode: "TEACHING" });
  }
  for (const subject of [subjectA, subjectB]) {
    for (const profile of subject.professionalProfiles ?? []) {
      const partner = subject.id === subjectA.id ? subjectB : subjectA;
      if (profile.incompatibleSubjects?.includes(partner.id)) continue;
      if (required && profile.mode !== required) continue;
      options.push({ id: profile.id, name: `${profile.name} + Schlüsselkompetenzen`, mode: profile.mode });
    }
  }
  return options;
}

function scopedAreas(areas: readonly AreaDefinitionV3[], prefix: string, label: string): AreaDefinitionV3[] {
  return areas.map((area) => ({ ...area, id: `${prefix}:${area.id}`, name: `${label}: ${area.name}` }));
}

function profileParts(
  selection: TwoSubjectProgrammeSelection,
  subjectA: ProgrammeV3,
  subjectB: ProgrammeV3,
  programmes: ReadonlyMap<string, ProgrammeV3>,
): { areas: AreaDefinitionV3[]; modules: CourseModule[]; notes: string[]; issues: string[] } {
  const areas: AreaDefinitionV3[] = [];
  const modules: CourseModule[] = [];
  const notes: string[] = [];
  const issues: string[] = [];
  const selected = professionalisationOptions(subjectA, subjectB, programmes)
    .find((entry) => entry.id === selection.professionalProfileId && entry.mode === selection.professionalisationMode);
  if (!selected) {
    areas.push({ id: "professionalisation:undecided", name: "Professionalisierungsbereich · Profil offen", minCredits: 36, maxCredits: 36 });
    issues.push("Das Professionalisierungsprofil ist noch nicht festgelegt. Lege es in den Planeinstellungen fest.");
    return { areas, modules, notes, issues };
  }

  if (selected.mode === "TEACHING" || selected.mode === "STUDIUM_GENERALE") {
    const profile = programmes.get(selected.id)!;
    const profileAreas = profile.areas.map((area) => {
      const subject = area.id === "fachdidaktik-fach-a" ? subjectA : area.id === "fachdidaktik-fach-b" ? subjectB : null;
      return selected.mode === "TEACHING" && subject?.teachingDidactics
        ? { ...area, selectors: [`code:${subject.teachingDidactics.code}`], requiredGroups: [[subject.teachingDidactics.code]] }
        : area;
    });
    areas.push(...scopedAreas(profileAreas, "professionalisation", selected.mode === "TEACHING" ? "Lehramt" : "Studium generale"));
    for (const source of profile.modules) {
      const module = programmeModuleToCourseModule(profile, source);
      modules.push({ ...module, eligibleAreaIds: module.eligibleAreaIds.map((id) => `professionalisation:${id}`), defaultAreaId: module.defaultAreaId ? `professionalisation:${module.defaultAreaId}` : null });
    }
    notes.push(...(profile.regulationNotes ?? []));
  } else {
    const provider = [subjectA, subjectB].find((subject) => subject.professionalProfiles?.some((entry) => entry.id === selected.id))!;
    const profile = provider.professionalProfiles!.find((entry) => entry.id === selected.id)!;
    areas.push(...scopedAreas(profile.areas ?? [], "professionalisation", profile.name));
    if (!profile.areas?.length) issues.push("Für das gewählte fachliche Profil sind noch keine vollständigen Bereichsregeln hinterlegt.");
    areas.push({ id: "professionalisation:key-skills", name: "Schlüsselkompetenzen", minCredits: 18, maxCredits: 18, priority: 90, selectors: ["prefix:SK.", "prefix:SQ.", ...(provider.id === "goe-2fba-vwl" ? provider.professionalProfiles?.flatMap((entry) => entry.areas?.flatMap((area) => area.selectors ?? []) ?? []) ?? [] : [])], description: "18 C aus dem nach der Ordnung zulässigen Angebot. Die Zulässigkeit externer Module ist gesondert zu prüfen." });
  }

  if (selected.mode === "TEACHING") {
    notes.push("Das Lehramtsprofil setzt die entsprechende Immatrikulation und eine zugelassene Fächerkombination voraus.");
    for (const [subject, partner] of [[subjectA, subjectB], [subjectB, subjectA]]) {
      if (subject.allowedTeachingPartners?.length && !subject.allowedTeachingPartners.includes(partner.id)) {
        issues.push(`${subject.name}: Die gewählte Lehramtskombination ist nicht als regulär zulässig hinterlegt; eine gegebenenfalls nötige Ausnahmegenehmigung muss geklärt werden.`);
      }
    }
  }
  return { areas, modules, notes, issues };
}

export function resolvePlanProgramme(selection: ProgrammeSelection | null, programmes: ReadonlyMap<string, ProgrammeV3>): ProgrammeV3 | null {
  if (!selection) return null;
  if (selection.mode === "SINGLE") {
    const programme = programmes.get(selection.programmeId);
    if (!programme) return null;
    const selectedProfile = selection.variantId === "OPTION_A_UEBERGANG" || selection.variantId === "OPTION_B_NEU"
      ? programme.programProfiles?.[selection.variantId] : null;
    const base = selectedProfile ? { ...programme, areas: selectedProfile.areas } : programme;
    const focus = programme.focuses?.find((entry) => entry.id === selection.focusId);
    const variant = selection.variantId === "OPTION_A_UEBERGANG" || selection.variantId === "OPTION_B_NEU" ? selection.variantId : undefined;
    const areas = activeSubjectAreas(base, focus?.id, variant);
    return {
      ...programme,
      areas,
      creditPools: [...(selectedProfile?.creditPools ?? programme.creditPools ?? []), ...((variant && focus?.creditPoolsByVariant?.[variant]) || [])],
      programProfiles: undefined,
      regulationNotes: [...(programme.regulationNotes ?? []), ...(selectedProfile?.checkpoints ?? [])],
      regulationIssues: [
        ...(programme.regulationIssues ?? []),
        ...(programme.programProfiles && !selectedProfile ? ["Die geltende Studienordnung ist nicht eindeutig ausgewählt. Lege sie in den Planungsregeln fest; bis dahin ist die Bereichsauswertung vorläufig."] : []),
        ...(programme.focuses?.length && !focus ? ["Eine fachliche Vertiefung muss in den Planungsregeln festgelegt werden."] : []),
      ],
    };
  }
  const subjectA = programmes.get(selection.subjectAId);
  const subjectB = programmes.get(selection.subjectBId);
  if (!subjectA || !subjectB) return null;
  const a = scopedAreas(activeSubjectAreas(subjectA, selection.subjectAFocusId), subjectA.id, subjectA.name);
  const b = scopedAreas(activeSubjectAreas(subjectB, selection.subjectBFocusId), subjectB.id, subjectB.name);
  const profile = profileParts(selection, subjectA, subjectB, programmes);
  const thesis: AreaDefinitionV3 = { id: "thesis", name: "Bachelorarbeit", minCredits: 12, maxCredits: 12, priority: 100 };
  const pools: CreditPoolDefinition[] = [
    { id: subjectA.id, name: subjectA.name, areaIds: a.map((area) => area.id), minCredits: 66, maxCredits: 66 },
    { id: subjectB.id, name: subjectB.name, areaIds: b.map((area) => area.id), minCredits: 66, maxCredits: 66 },
    { id: "professionalisation", name: "Professionalisierungsbereich", areaIds: profile.areas.map((area) => area.id), minCredits: 36, maxCredits: 36 },
    { id: "thesis", name: "Bachelorarbeit", areaIds: [thesis.id], minCredits: 12, maxCredits: 12 },
  ];
  const issues = [...(subjectA.regulationIssues ?? []), ...(subjectB.regulationIssues ?? []), ...profile.issues];
  for (const [subject, focusId, partner] of [[subjectA, selection.subjectAFocusId, subjectB], [subjectB, selection.subjectBFocusId, subjectA]] as const) {
    const focus = subject.focuses?.find((entry) => entry.id === focusId);
    if (subject.focuses?.length && !focus) issues.push(`${subject.name}: Eine fachliche Vertiefung muss festgelegt werden.`);
    if (focus?.incompatibleSubjects?.includes(partner.id)) issues.push(`${subject.name}: Die Vertiefung ist mit dem anderen gewählten Fach ausgeschlossen.`);
    if (focus?.requiredProfessionalisationMode && focus.requiredProfessionalisationMode !== selection.professionalisationMode) issues.push(`${subject.name}: Die Vertiefung ${focus.name} setzt ein anderes Professionalisierungsprofil voraus.`);
    if (focus?.excludedProfessionalisationModes?.includes(selection.professionalisationMode)) issues.push(`${subject.name}: Die Vertiefung ${focus.name} ist mit diesem Professionalisierungsprofil ausgeschlossen.`);
  }
  if (subjectA.id === subjectB.id || subjectA.incompatibleWith?.includes(subjectB.id) || subjectB.incompatibleWith?.includes(subjectA.id)) {
    issues.push("Die gewählte Fächerkombination ist laut Fachregel ausgeschlossen.");
  }
  const thesisSubject = [subjectA, subjectB].find((subject) => subject.id === selection.thesisSubjectId);
  if (!thesisSubject?.thesisEligible) issues.push("Ein zulässiges Fach für die Bachelorarbeit muss festgelegt werden.");
  return {
    schemaVersion: 3,
    id: "goe-2fba-composed",
    revision: [subjectA.revision, subjectB.revision].filter(Boolean).join(" + "),
    kind: "TWO_SUBJECT_BASE",
    origin: "BUILT_IN",
    name: selection.displayName,
    description: "Zwei Kerncurricula mit je 66 C, 36 C Professionalisierung und 12 C Bachelorarbeit.",
    degree: { id: "goe-2fba", level: "BACHELOR", credits: 180, semesters: 6, initialSemesters: 6 },
    startOptions: (["WINTER", "SUMMER"] as const).filter((season) => [subjectA, subjectB].every((subject) => !subject.startOptions?.length || subject.startOptions.includes(season))),
    sources: [...(subjectA.sources ?? []), ...(subjectB.sources ?? [])],
    areas: [...a, ...b, ...profile.areas, thesis],
    creditPools: pools,
    creditTransfers: selection.professionalisationMode === "TEACHING" ? [subjectA, subjectB].flatMap((subject, index) => subject.teachingDidactics?.integrated ? [{ code: subject.teachingDidactics.code, credits: subject.teachingDidactics.credits, fromAreaIds: (index === 0 ? a : b).map((area) => area.id), toAreaId: `professionalisation:fachdidaktik-fach-${index === 0 ? "a" : "b"}` }] : []) : [],
    regulationNotes: [...(subjectA.regulationNotes ?? []), ...(subjectB.regulationNotes ?? []), ...profile.notes],
    regulationIssues: issues,
    modules: [],
    moduleEquivalences: [...(subjectA.moduleEquivalences ?? []), ...(subjectB.moduleEquivalences ?? [])],
  };
}

export function courseModulesForPlan(plan: StudyPlan, programmes: ReadonlyMap<string, ProgrammeV3>): CourseModule[] {
  const selection = plan.programme;
  if (!selection) return [];
  if (selection.mode === "SINGLE") {
    const programme = programmes.get(selection.programmeId);
    if (!programme) return [];
    const active = resolvePlanProgramme(selection, programmes)!;
    return programme.modules.map((module) => {
      const course = programmeModuleToCourseModule(programme, module, programmeProfileKeyForPlan(plan) ?? "OPTION_B_NEU");
      const eligible = eligibleAreasForModule(course, active).map((area) => area.id);
      return { ...course, eligibleAreaIds: eligible, defaultAreaId: course.catalogueStatus === "UNVERIFIED" ? null : course.defaultAreaId && eligible.includes(course.defaultAreaId) ? course.defaultAreaId : eligible[0] ?? null };
    });
  }
  const subjectA = programmes.get(selection.subjectAId);
  const subjectB = programmes.get(selection.subjectBId);
  const composed = resolvePlanProgramme(selection, programmes);
  if (!subjectA || !subjectB || !composed) return [];
  const profile = profileParts(selection, subjectA, subjectB, programmes);
  const courses = [subjectA, subjectB].flatMap((subject) => subject.modules.map((source) => {
    const module = programmeModuleToCourseModule(subject, source);
    const focusedAreas = activeSubjectAreas(subject, subject.id === subjectA.id ? selection.subjectAFocusId : selection.subjectBFocusId);
    const active = { ...subject, areas: focusedAreas, programProfiles: undefined };
    const eligible = eligibleAreasForModule(module, active);
    const references = eligible.map((area) => `${subject.id}:${area.id}`);
    for (const area of profile.areas) {
      if (eligibleAreasForModule(module, { ...subject, areas: [area], programProfiles: undefined }).length) references.push(area.id);
    }
    const originalDefault = module.defaultAreaId ? `${subject.id}:${module.defaultAreaId}` : null;
    return { ...module, eligibleAreaIds: [...new Set(references)], defaultAreaId: module.catalogueStatus === "UNVERIFIED" ? null : originalDefault && references.includes(originalDefault) ? originalDefault : references[0] ?? null };
  }));
  const thesisSubject = [subjectA, subjectB].find((subject) => subject.id === selection.thesisSubjectId);
  if (thesisSubject?.thesisEligible) courses.push({
    id: `thesis:${thesisSubject.id}`, code: "BA-ARBEIT", name: `Bachelorarbeit · ${thesisSubject.name}`, credits: 12, sws: 0,
    description: "Zulassung, Bearbeitungsfrist und weitere Voraussetzungen richten sich nach der Fachordnung. Der Eintrag ist ein Planungsplatzhalter.",
    offered: "Nach Zulassung", category: "Bachelorarbeit", programmeId: thesisSubject.id, gradeMode: "NUMERIC", edition: "CUSTOM", source: "Zwei-Fächer-Bachelor: Allgemeiner Teil und Fachordnung",
    equivalentCodes: [], keywords: [], eligibleAreaIds: ["thesis"], defaultAreaId: "thesis", recommendedSemesters: [6],
  });
  return [...courses, ...profile.modules.filter((module) => !composed.creditTransfers?.some((entry) => entry.code === module.code))].map((module) => {
    const transfer = composed.creditTransfers?.find((entry) => entry.code === module.code);
    return transfer ? { ...module, eligibleAreaIds: module.eligibleAreaIds.filter((id) => id !== transfer.toAreaId), description: `${module.description}\nDavon werden ${transfer.credits} C automatisch dem Lehramtsprofil zugerechnet, wenn das Modul im fachlichen Schwerpunkt eingeplant wird.` } : module;
  });
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("de-DE");
}
