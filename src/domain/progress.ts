import { compareStudyPeriods, periodAtOffset } from "./academic-terms";
import {
  matchesAreaSelector,
  moduleMatchesCode,
  programmeAreas,
  programmeProfileKeyForPlan,
  validateAreaAssignment,
} from "./area-rules";
import { modulesEquivalent, normalizeModuleCode, planModules, uniquePlannedModules } from "./duplicates";
import { calculateGradeSummary, isModulePassed, type GradeSummary } from "./grades";
import type {
  AreaDefinitionV3,
  CreditPoolDefinition,
  PlannedModule,
  ProgrammeV3,
  StudyPlan,
} from "./models";

export type AreaProgressStatus = "UNDER_MINIMUM" | "WITHIN_RANGE" | "OVER_MAXIMUM";

export interface RequiredGroupProgress {
  readonly alternatives: readonly string[];
  readonly planned: boolean;
  readonly passed: boolean;
  readonly matchingModuleIds: readonly string[];
}

export interface ModuleCountRuleProgress {
  readonly codes: readonly string[];
  readonly minimumCount: number;
  readonly maximumCount: number | null;
  readonly plannedCount: number;
  readonly passedCount: number;
  readonly planned: boolean;
  readonly passed: boolean;
  readonly matchingModuleIds: readonly string[];
}

export interface AreaProgress {
  readonly coverageRules: readonly { readonly minimumGroups: number; readonly totalGroups: number; readonly minimumCredits: number; readonly plannedGroups: number; readonly passedGroups: number; readonly plannedCredits: number; readonly passedCredits: number; readonly planned: boolean; readonly passed: boolean }[];
  readonly creditLimits: readonly { readonly name: string; readonly maximumCredits: number; readonly plannedCredits: number; readonly passedCredits: number; readonly planned: boolean; readonly passed: boolean }[];
  readonly areaId: string;
  readonly name: string;
  readonly minimumCredits: number;
  readonly maximumCredits: number;
  readonly plannedCredits: number;
  readonly passedCredits: number;
  readonly creditedPlannedCredits: number;
  readonly creditedPassedCredits: number;
  readonly remainingPlannedCredits: number;
  readonly remainingPassedCredits: number;
  readonly excessCredits: number;
  readonly status: AreaProgressStatus;
  readonly plannedRequirementsMet: boolean;
  readonly passedRequirementsMet: boolean;
  readonly requiredGroups: readonly RequiredGroupProgress[];
  readonly moduleCountRules: readonly ModuleCountRuleProgress[];
  readonly moduleIds: readonly string[];
  readonly moduleCredits: Readonly<Record<string, number>>;
}

export interface CreditPoolProgress {
  readonly poolId: string;
  readonly name: string;
  readonly areaIds: readonly string[];
  readonly minimumCredits: number;
  readonly maximumCredits: number;
  /** Credits remaining after individual area maxima have been applied. */
  readonly plannedCredits: number;
  readonly passedCredits: number;
  readonly creditedPlannedCredits: number;
  readonly creditedPassedCredits: number;
  readonly remainingPlannedCredits: number;
  readonly remainingPassedCredits: number;
  readonly excessCredits: number;
  readonly status: AreaProgressStatus;
  readonly plannedRequirementsMet: boolean;
  readonly passedRequirementsMet: boolean;
  readonly unknownAreaIds: readonly string[];
}

export interface PlanProgress {
  readonly targetCredits: number;
  readonly plannedCredits: number;
  readonly passedCredits: number;
  readonly allocatedPlannedCredits: number;
  readonly allocatedPassedCredits: number;
  readonly remainingToPlan: number;
  readonly remainingToPass: number;
  readonly areas: readonly AreaProgress[];
  readonly creditPools: readonly CreditPoolProgress[];
  readonly unassignedModuleIds: readonly string[];
  readonly invalidAssignmentModuleIds: readonly string[];
  /** Manual custom/CSV assumptions count for planning but need official review. */
  readonly manualReviewModuleIds: readonly string[];
  readonly duplicateModuleIds: readonly string[];
  readonly plannedCompletionMet: boolean;
  readonly passedCompletionMet: boolean;
  readonly regulationNotes: readonly string[];
  readonly regulationIssues: readonly string[];
  readonly grade: GradeSummary;
}

export function calculatePlanProgress(
  plan: StudyPlan,
  programme: ProgrammeV3,
): PlanProgress {
  const allModules = planModules(plan);
  const uniqueModules = uniquePlannedModules(allModules, programme);
  const seenModules: PlannedModule[] = [];
  const duplicateModuleIds: string[] = [];
  for (const module of allModules) {
    if (seenModules.some((seen) => modulesEquivalent(seen.module, module.module, programme))) {
      duplicateModuleIds.push(module.id);
    } else {
      seenModules.push(module);
    }
  }

  const profileKey = programmeProfileKeyForPlan(plan);
  const areas = programmeAreas(programme, profileKey);
  const byArea = new Map<string, PlannedModule[]>();
  const unassignedModuleIds: string[] = [];
  const invalidAssignmentModuleIds: string[] = [];
  const manualReviewModuleIds: string[] = [];

  for (const module of uniqueModules) {
    // A manual null assignment means "not assigned" and must not silently fall
    // back to the catalogue default.
    const reference =
      module.assignmentMode === "MANUAL"
        ? module.assignedAreaId
        : module.assignedAreaId ?? module.module.defaultAreaId;
    if (!reference?.trim()) {
      unassignedModuleIds.push(module.id);
      continue;
    }

    const area = resolveArea(areas, reference);
    if (!area) {
      invalidAssignmentModuleIds.push(module.id);
      continue;
    }
    if (programme.creditTransfers?.some((entry) => moduleMatchesCode(module.module, entry.code) && entry.toAreaId === area.id)) {
      // Integrated didactics is assigned to its subject; only its prescribed
      // share is allocated to professionalisation below.
      invalidAssignmentModuleIds.push(module.id);
      continue;
    }

    const assignment = validateAreaAssignment(
      module.module,
      area.id,
      programme,
      profileKey,
    );
    const manualCustomAssumption =
      module.assignmentMode === "MANUAL" && (module.module.edition === "CUSTOM" || module.module.catalogueStatus === "UNVERIFIED" || module.module.requiresRecognition === true);
    if ((module.module.catalogueStatus === "UNVERIFIED" || module.module.requiresRecognition) && !manualCustomAssumption) {
      invalidAssignmentModuleIds.push(module.id);
      continue;
    }
    if (!assignment.valid && !manualCustomAssumption) {
      invalidAssignmentModuleIds.push(module.id);
      continue;
    }
    if (manualCustomAssumption && module.recognitionStatus !== "CONFIRMED") {
      manualReviewModuleIds.push(module.id);
    }

    const transfer = programme.creditTransfers?.find((entry) => moduleMatchesCode(module.module, entry.code) && entry.fromAreaIds.includes(area.id));
    const transferredCredits = transfer && resolveArea(areas, transfer.toAreaId) ? Math.min(module.module.credits, Math.max(0, transfer.credits)) : 0;
    const allocate = (areaId: string, credits: number) => {
      const bucket = byArea.get(areaId) ?? [];
      bucket.push({ ...module, module: { ...module.module, credits } });
      byArea.set(areaId, bucket);
    };
    allocate(area.id, module.module.credits - transferredCredits);
    if (transfer && transferredCredits) allocate(transfer.toAreaId, transferredCredits);
  }

  const areaProgress = areas
    .slice()
    .sort(compareAreas)
    .map((area) => evaluateAreaRule(area, byArea.get(area.id) ?? [], programme.degree.credits));
  const creditPools = (programme.creditPools ?? []).map((pool) =>
    evaluateCreditPool(pool, areaProgress),
  );
  const targetCredits = Math.max(0, programme.degree.credits);
  const plannedCredits = sumCredits(uniqueModules);
  const passedCredits = sumCredits(uniqueModules.filter(isModulePassed));
  const allocatedPlannedCredits = Math.min(
    targetCredits,
    allocatedCredits(areaProgress, creditPools, "planned"),
  );
  const allocatedPassedCredits = Math.min(
    targetCredits,
    allocatedCredits(areaProgress, creditPools, "passed"),
  );
  const regulationNotes = cleanMessages(programme.regulationNotes);
  const regulationIssues = [...cleanMessages(programme.regulationIssues), ...moduleValidityIssues(plan, programme)];
  if (programme.startOptions?.length && !programme.startOptions.includes(plan.studyStart.season)) regulationIssues.push("Der Studienbeginn passt nicht zu den hinterlegten Startsemestern der Fächer. Prüfe mögliche Ausnahmen oder einen Einstieg in ein höheres Fachsemester gesondert.");
  if (profileKey === "OPTION_A_UEBERGANG") {
    const transitionStart = { season: "WINTER", year: 2026 } as const;
    const firstTermAfterTransition = { season: "WINTER", year: 2029 } as const;
    if (compareStudyPeriods(plan.studyStart, transitionStart) >= 0) {
      regulationIssues.push("Für Studienbeginn ab Wintersemester 2026/27 ist die Übergangsordnung Option A nicht zulässig. Prüfe die gewählte Ordnung in den Planungsregeln.");
    } else {
      const deadlineOffset = compareStudyPeriods(firstTermAfterTransition, plan.studyStart);
      const hasOpenModulesAfterDeadline = plan.semesters.slice(deadlineOffset).some(
        (semester) => semester.modules.some((module) => !isModulePassed(module)),
      );
      if (hasOpenModulesAfterDeadline) {
        regulationIssues.push("Die Übergangsordnung Option A bietet Prüfungen bis einschließlich Sommersemester 2029 an. Dieser Plan enthält noch offene Leistungen in späteren Semestern.");
      }
    }
  }
  const assignmentsResolved =
    unassignedModuleIds.length === 0 && invalidAssignmentModuleIds.length === 0 && manualReviewModuleIds.length === 0;
  const areaPlanningRequirementsMet = areaProgress.every(
    (area) => area.remainingPlannedCredits === 0 && area.plannedRequirementsMet,
  );
  const areaPassingRequirementsMet = areaProgress.every(
    (area) => area.remainingPassedCredits === 0 && area.passedRequirementsMet,
  );
  const poolPlanningRequirementsMet = creditPools.every(
    (pool) => pool.plannedRequirementsMet,
  );
  const poolPassingRequirementsMet = creditPools.every(
    (pool) => pool.passedRequirementsMet,
  );
  const regulationResolved = regulationIssues.length === 0;
  const plannedCompletionMet =
    allocatedPlannedCredits >= targetCredits &&
    areaPlanningRequirementsMet &&
    poolPlanningRequirementsMet &&
    assignmentsResolved &&
    regulationResolved;
  const passedCompletionMet =
    allocatedPassedCredits >= targetCredits &&
    areaPassingRequirementsMet &&
    poolPassingRequirementsMet &&
    assignmentsResolved &&
    regulationResolved;

  return {
    targetCredits,
    plannedCredits,
    passedCredits,
    allocatedPlannedCredits,
    allocatedPassedCredits,
    remainingToPlan: Math.max(0, targetCredits - allocatedPlannedCredits),
    remainingToPass: Math.max(0, targetCredits - allocatedPassedCredits),
    areas: areaProgress,
    creditPools,
    unassignedModuleIds,
    invalidAssignmentModuleIds,
    manualReviewModuleIds,
    duplicateModuleIds,
    plannedCompletionMet,
    passedCompletionMet,
    regulationNotes,
    regulationIssues,
    grade: calculateGradeSummary(uniqueModules, programme),
  };
}

export function evaluateAreaRule(
  area: AreaDefinitionV3,
  modules: readonly PlannedModule[],
  programmeTargetCredits = 0,
): AreaProgress {
  const minimum = Math.max(0, area.minCredits ?? 0);
  const configuredMaximum = area.maxCredits ?? Math.max(minimum, programmeTargetCredits);
  const maximum = Math.max(minimum, configuredMaximum);
  const plannedCredits = sumCredits(modules);
  const passedCredits = sumCredits(modules.filter(isModulePassed));
  const requiredGroups = (area.requiredGroups ?? []).map((alternatives) => {
    const matching = modules.filter((module) =>
      alternatives.some((code) => moduleMatchesCode(module.module, code)),
    );
    return {
      alternatives,
      planned: matching.length > 0,
      passed: matching.some(isModulePassed),
      matchingModuleIds: matching.map((module) => module.id),
    };
  });
  const moduleCountRules = (area.moduleCountRules ?? []).map((rule) => {
    const minimumCount = nonNegativeInteger(rule.minCount);
    const maximumCount =
      rule.maxCount === undefined
        ? null
        : Math.max(minimumCount, nonNegativeInteger(rule.maxCount));
    // `calculatePlanProgress` has already removed equivalent duplicate modules,
    // so one planned performance can satisfy at most one slot in this count.
    const matching = modules.filter((module) =>
      rule.codes.some((code) => moduleMatchesCode(module.module, code)),
    );
    const passed = matching.filter(isModulePassed);
    return {
      codes: rule.codes,
      minimumCount,
      maximumCount,
      plannedCount: matching.length,
      passedCount: passed.length,
      planned:
        matching.length >= minimumCount &&
        (maximumCount === null || matching.length <= maximumCount),
      passed:
        passed.length >= minimumCount &&
        (maximumCount === null || passed.length <= maximumCount),
      matchingModuleIds: matching.map((module) => module.id),
    };
  });
  const creditLimits = (area.creditLimits ?? []).map((limit) => {
    const matching = modules.filter((module) => limit.selectors.some((selector) => matchesAreaSelector(module.module, selector)) && !limit.excludeSelectors?.some((selector) => matchesAreaSelector(module.module, selector)));
    const planned = sumCredits(matching);
    const passed = sumCredits(matching.filter(isModulePassed));
    return { name: limit.name, maximumCredits: limit.maxCredits, plannedCredits: planned, passedCredits: passed, planned: planned <= limit.maxCredits, passed: passed <= limit.maxCredits };
  });
  const coverageRules = (area.coverageRules ?? []).map((rule) => {
    const matching = modules.filter((module) => rule.groups.some((group) => group.codes.some((code) => moduleMatchesCode(module.module, code))));
    const passed = matching.filter(isModulePassed);
    const plannedGroups = distinctCoveredGroups(rule.groups, matching);
    const passedGroups = distinctCoveredGroups(rule.groups, passed);
    const plannedCredits = sumCredits(matching);
    const passedCredits = sumCredits(passed);
    return { minimumGroups: rule.minGroups, totalGroups: rule.groups.length, minimumCredits: rule.minCredits, plannedGroups, passedGroups, plannedCredits, passedCredits, planned: plannedGroups >= rule.minGroups && plannedCredits >= rule.minCredits, passed: passedGroups >= rule.minGroups && passedCredits >= rule.minCredits };
  });
  const plannedRequirementsMet =
    requiredGroups.every((group) => group.planned) &&
    moduleCountRules.every((rule) => rule.planned) && creditLimits.every((limit) => limit.planned) && coverageRules.every((rule) => rule.planned);
  const passedRequirementsMet =
    requiredGroups.every((group) => group.passed) &&
    moduleCountRules.every((rule) => rule.passed) && creditLimits.every((limit) => limit.passed) && coverageRules.every((rule) => rule.passed);

  return {
    areaId: area.id,
    name: area.name,
    minimumCredits: minimum,
    maximumCredits: maximum,
    plannedCredits,
    passedCredits,
    creditedPlannedCredits: Math.min(plannedCredits, maximum),
    creditedPassedCredits: Math.min(passedCredits, maximum),
    remainingPlannedCredits: Math.max(0, minimum - plannedCredits),
    remainingPassedCredits: Math.max(0, minimum - passedCredits),
    excessCredits: Math.max(0, plannedCredits - maximum),
    status:
      plannedCredits < minimum
        ? "UNDER_MINIMUM"
        : plannedCredits > maximum
          ? "OVER_MAXIMUM"
          : "WITHIN_RANGE",
    plannedRequirementsMet,
    passedRequirementsMet,
    requiredGroups,
    moduleCountRules,
    creditLimits,
    coverageRules,
    moduleIds: modules.map((module) => module.id),
    moduleCredits: Object.fromEntries(modules.map((module) => [module.id, module.module.credits])),
  };
}

function distinctCoveredGroups(groups: readonly { readonly codes: readonly string[] }[], modules: readonly PlannedModule[]): number {
  const owner = new Map<number, number>();
  const match = (group: number, seen: Set<number>): boolean => {
    for (let index = 0; index < modules.length; index += 1) {
      if (seen.has(index) || !groups[group].codes.some((code) => moduleMatchesCode(modules[index].module, code))) continue;
      seen.add(index);
      const previous = owner.get(index);
      if (previous === undefined || match(previous, seen)) { owner.set(index, group); return true; }
    }
    return false;
  };
  for (let group = 0; group < groups.length; group += 1) match(group, new Set());
  return owner.size;
}

export function evaluateCreditPool(
  pool: CreditPoolDefinition,
  areas: readonly AreaProgress[],
): CreditPoolProgress {
  const minimum = Math.max(0, pool.minCredits);
  const maximum = Math.max(minimum, pool.maxCredits);
  const areaById = new Map(areas.map((area) => [normalize(area.areaId), area]));
  const resolvedAreas: AreaProgress[] = [];
  const unknownAreaIds: string[] = [];
  const seenAreaIds = new Set<string>();

  for (const areaId of pool.areaIds) {
    const normalized = normalize(areaId);
    if (seenAreaIds.has(normalized)) continue;
    seenAreaIds.add(normalized);
    const area = areaById.get(normalized);
    if (area) resolvedAreas.push(area);
    else unknownAreaIds.push(areaId);
  }

  const plannedCredits = resolvedAreas.reduce(
    (sum, area) => sum + area.creditedPlannedCredits,
    0,
  );
  const passedCredits = resolvedAreas.reduce(
    (sum, area) => sum + area.creditedPassedCredits,
    0,
  );
  const configurationValid = unknownAreaIds.length === 0;

  return {
    poolId: pool.id,
    name: pool.name,
    areaIds: pool.areaIds,
    minimumCredits: minimum,
    maximumCredits: maximum,
    plannedCredits,
    passedCredits,
    creditedPlannedCredits: Math.min(plannedCredits, maximum),
    creditedPassedCredits: Math.min(passedCredits, maximum),
    remainingPlannedCredits: Math.max(0, minimum - plannedCredits),
    remainingPassedCredits: Math.max(0, minimum - passedCredits),
    excessCredits: Math.max(0, plannedCredits - maximum),
    status:
      plannedCredits < minimum
        ? "UNDER_MINIMUM"
        : plannedCredits > maximum
          ? "OVER_MAXIMUM"
          : "WITHIN_RANGE",
    plannedRequirementsMet: configurationValid && plannedCredits >= minimum,
    passedRequirementsMet: configurationValid && passedCredits >= minimum,
    unknownAreaIds,
  };
}

function allocatedCredits(
  areas: readonly AreaProgress[],
  pools: readonly CreditPoolProgress[],
  kind: "planned" | "passed",
): number {
  if (!pools.length) {
    return areas.reduce(
      (sum, area) =>
        sum +
        (kind === "planned" ? area.creditedPlannedCredits : area.creditedPassedCredits),
      0,
    );
  }

  const areaById = new Map(areas.map((area) => [normalize(area.areaId), area]));
  const coveredAreaIds = new Set<string>();
  let total = 0;
  for (const pool of pools) {
    let poolCredits = 0;
    for (const areaId of pool.areaIds) {
      const normalized = normalize(areaId);
      if (coveredAreaIds.has(normalized)) continue;
      const area = areaById.get(normalized);
      if (!area) continue;
      coveredAreaIds.add(normalized);
      poolCredits +=
        kind === "planned" ? area.creditedPlannedCredits : area.creditedPassedCredits;
    }
    total += Math.min(poolCredits, pool.maximumCredits);
  }
  for (const area of areas) {
    if (coveredAreaIds.has(normalize(area.areaId))) continue;
    total += kind === "planned" ? area.creditedPlannedCredits : area.creditedPassedCredits;
  }
  return total;
}

function resolveArea(
  areas: readonly AreaDefinitionV3[],
  reference: string | null,
): AreaDefinitionV3 | null {
  if (!reference?.trim()) return null;
  const normalized = normalize(reference);
  return (
    areas.find(
      (area) => normalize(area.id) === normalized || normalize(area.name) === normalized,
    ) ?? null
  );
}

function sumCredits(modules: readonly PlannedModule[]): number {
  return modules.reduce((sum, module) => sum + module.module.credits, 0);
}

function compareAreas(left: AreaDefinitionV3, right: AreaDefinitionV3): number {
  return (left.priority ?? Number.MAX_SAFE_INTEGER) -
    (right.priority ?? Number.MAX_SAFE_INTEGER) || left.name.localeCompare(right.name, "de");
}

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("de-DE");
}

function nonNegativeInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function cleanMessages(messages: readonly string[] | undefined): readonly string[] {
  return [...new Set((messages ?? []).map((message) => message.trim()).filter(Boolean))];
}

function moduleValidityIssues(plan: StudyPlan, programme: ProgrammeV3): readonly string[] {
  const key = (module: { readonly code: string; readonly name: string }) =>
    `${normalizeModuleCode(module.code)}:${normalize(module.name)}`;
  const knownPeriods = new Map(programme.modules
    .filter((module) => module.validFrom || module.validUntil)
    .map((module) => [key(module), module]));
  const affected = new Set<string>();

  for (const [index, semester] of plan.semesters.entries()) {
    for (const entry of semester.modules) {
      if (isModulePassed(entry)) continue;
      const module = entry.module;
      const known = knownPeriods.size ? knownPeriods.get(key(module)) : undefined;
      const from = module.validFrom ?? known?.validFrom;
      const until = module.validUntil ?? known?.validUntil;
      if (!from && !until) continue;
      const term = periodAtOffset(plan.studyStart, index);
      if ((from && compareStudyPeriods(term, from) < 0) || (until && compareStudyPeriods(term, until) > 0)) {
        affected.add(module.code);
      }
    }
  }

  return affected.size
    ? [`Diese offenen Modulleistungen sind außerhalb der Gültigkeit ihrer Fassung eingeplant: ${[...affected].join(", ")}.`]
    : [];
}
