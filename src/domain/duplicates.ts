import { effectiveExamAttempt, examResultState } from "./exam-results";
import type {
  CourseModule,
  ModuleEquivalenceGroupV3,
  PlannedModule,
  ProgrammeV3,
  StudyPlan,
} from "./models";

export type DuplicateReason = "MODULE_ID" | "CANONICAL_ID" | "CODE" | "EQUIVALENT_CODE";

export interface DuplicateModuleMatch {
  readonly planned: PlannedModule;
  readonly semesterId: string;
  readonly reason: DuplicateReason;
}

export function normalizeModuleCode(code: string): string {
  return code.normalize("NFKC").trim().replace(/\s+/g, "").toLocaleUpperCase("de-DE");
}

export function modulesEquivalent(
  left: CourseModule,
  right: CourseModule,
  programme?: Pick<ProgrammeV3, "moduleEquivalences"> | null,
): boolean {
  return equivalenceReason(left, right, programme?.moduleEquivalences ?? []) !== null;
}

export function findDuplicateModule(
  plan: StudyPlan,
  candidate: CourseModule,
  programme?: Pick<ProgrammeV3, "moduleEquivalences"> | null,
): DuplicateModuleMatch | null {
  for (const semester of plan.semesters) {
    for (const planned of semester.modules) {
      const reason = equivalenceReason(
        planned.module,
        candidate,
        programme?.moduleEquivalences ?? [],
      );
      if (reason) return { planned, semesterId: semester.id, reason };
    }
  }
  return null;
}

export function createPlannedModuleMatcher(
  semesters: StudyPlan["semesters"],
  programme?: Pick<ProgrammeV3, "moduleEquivalences"> | null,
): (candidate: CourseModule) => boolean {
  const groups = programme?.moduleEquivalences ?? [];
  const ids = new Set<string>();
  const canonicalIds = new Set<string>();
  const aliases = new Set<string>();
  for (const semester of semesters) {
    for (const { module } of semester.modules) {
      ids.add(module.id);
      if (module.canonicalId) canonicalIds.add(module.canonicalId);
      for (const code of aliasSet(module, groups)) aliases.add(code);
    }
  }
  return (candidate) => {
    if (!ids.size) return false;
    if (ids.has(candidate.id) || (candidate.canonicalId && canonicalIds.has(candidate.canonicalId))) return true;
    for (const code of aliasSet(candidate, groups)) {
      if (aliases.has(code)) return true;
    }
    return false;
  };
}

export function uniquePlannedModules(
  modules: readonly PlannedModule[],
  programme?: Pick<ProgrammeV3, "moduleEquivalences"> | null,
): readonly PlannedModule[] {
  const result: PlannedModule[] = [];
  for (const candidate of modules) {
    const existingIndex = result.findIndex((existing) =>
      modulesEquivalent(existing.module, candidate.module, programme),
    );
    if (existingIndex < 0) {
      result.push(candidate);
    } else {
      const existing = result[existingIndex];
      // A migrated, already passed entry must never be displaced by a later
      // empty duplicate. Otherwise credits and the grade would disappear.
      if (existing && resultRank(candidate) > resultRank(existing)) {
        result[existingIndex] = candidate;
      }
    }
  }
  return result;
}

export function planModules(plan: StudyPlan): readonly PlannedModule[] {
  return plan.semesters.flatMap((semester) => semester.modules);
}

function equivalenceReason(
  left: CourseModule,
  right: CourseModule,
  groups: readonly ModuleEquivalenceGroupV3[],
): DuplicateReason | null {
  if (left.id === right.id) return "MODULE_ID";
  if (left.canonicalId && right.canonicalId && left.canonicalId === right.canonicalId) {
    return "CANONICAL_ID";
  }

  const leftCode = normalizeModuleCode(left.code);
  const rightCode = normalizeModuleCode(right.code);
  if (leftCode === rightCode) return "CODE";

  const leftAliases = aliasSet(left, groups);
  const rightAliases = aliasSet(right, groups);
  for (const code of leftAliases) {
    if (rightAliases.has(code)) return "EQUIVALENT_CODE";
  }
  return null;
}

function aliasSet(
  module: CourseModule,
  groups: readonly ModuleEquivalenceGroupV3[],
): ReadonlySet<string> {
  const aliases = new Set<string>([
    normalizeModuleCode(module.code),
    ...module.equivalentCodes.map(normalizeModuleCode),
  ]);
  for (const group of groups) {
    const normalizedCodes = group.codes.map(normalizeModuleCode);
    const canonicalMatch = module.canonicalId && group.canonicalId === module.canonicalId;
    if (canonicalMatch || normalizedCodes.some((code) => aliases.has(code))) {
      normalizedCodes.forEach((code) => aliases.add(code));
    }
  }
  return aliases;
}

function resultRank(module: PlannedModule): number {
  const attempt = effectiveExamAttempt(module);
  const result = attempt ? examResultState(attempt) : "OPEN";
  return { OPEN: 1, FAILED: 2, PASSED: 3 }[result];
}
