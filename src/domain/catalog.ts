import { modulesEquivalent, planModules } from "./duplicates";
import { isModulePassed } from "./grades";
import { checkModuleOffering, nextOfferingOffset, parseOffering } from "./offering";
import type { CourseModule, PlannedModule, ProgrammeV3, StudyPeriod, StudyPlan } from "./models";

export type CatalogView = "ALL" | "CURRENT" | "LEGACY" | "CUSTOM";
export type CatalogModuleStatus = "ALL" | "NOT_PLANNED" | "PLANNED" | "PASSED";
export type CatalogOfferingFilter =
  | "ALL"
  | "WINTER"
  | "SUMMER"
  | "EVERY_TERM"
  | "IRREGULAR"
  | "UNKNOWN";
export type CatalogSortMode =
  | "RECOMMENDED"
  | "CODE"
  | "NAME"
  | "CREDITS_DESC"
  | "NEXT_OFFERING";

export interface CatalogFilter {
  readonly query?: string;
  readonly view?: CatalogView;
  readonly status?: CatalogModuleStatus;
  readonly credits?: readonly number[];
  readonly offering?: CatalogOfferingFilter;
  readonly programmeId?: string;
  readonly areaId?: string;
  readonly onlyCompatibleWithTarget?: boolean;
}

export interface CatalogContext {
  readonly plan?: StudyPlan | null;
  readonly programme?: ProgrammeV3 | null;
  readonly targetPeriod?: StudyPeriod | null;
  readonly subjectSemesterNumber?: number | null;
}

export function filterModules(
  modules: readonly CourseModule[],
  filter: CatalogFilter = {},
  context: CatalogContext = {},
): readonly CourseModule[] {
  const queryParts = normalizeSearch(filter.query ?? "").split(" ").filter(Boolean);
  const selectedCredits = new Set(filter.credits ?? []);
  return modules.filter((module) => {
    if (!matchesView(module, filter.view ?? "ALL")) return false;
    if (filter.programmeId && module.programmeId !== filter.programmeId) return false;
    if (
      filter.areaId &&
      !module.eligibleAreaIds.some((area) => normalizeSearch(area) === normalizeSearch(filter.areaId ?? "")) &&
      normalizeSearch(module.defaultAreaId ?? "") !== normalizeSearch(filter.areaId)
    ) {
      return false;
    }
    if (selectedCredits.size > 0 && !selectedCredits.has(module.credits)) return false;
    if (!matchesOfferingFilter(module, filter.offering ?? "ALL")) return false;
    if (!matchesStatus(module, filter.status ?? "ALL", context)) return false;
    if (
      filter.onlyCompatibleWithTarget &&
      context.targetPeriod &&
      !checkModuleOffering(module, context.targetPeriod).compatible
    ) {
      return false;
    }

    if (queryParts.length > 0) {
      const searchable = normalizeSearch(
        [
          module.code,
          module.name,
          module.category,
          module.description,
          module.programmeId,
          module.source,
          ...module.keywords,
          ...module.equivalentCodes,
        ].join(" "),
      );
      if (!queryParts.every((part) => searchable.includes(part))) return false;
    }
    return true;
  });
}

export function sortModules(
  modules: readonly CourseModule[],
  mode: CatalogSortMode,
  context: CatalogContext = {},
): readonly CourseModule[] {
  const collator = new Intl.Collator("de", { sensitivity: "base", numeric: true });
  return modules
    .map((module, originalIndex) => ({ module, originalIndex }))
    .sort((left, right) => {
      const comparison = compareModules(left.module, right.module, mode, context, collator);
      return comparison || left.originalIndex - right.originalIndex;
    })
    .map(({ module }) => module);
}

export function filterAndSortModules(
  modules: readonly CourseModule[],
  filter: CatalogFilter,
  sortMode: CatalogSortMode,
  context: CatalogContext = {},
): readonly CourseModule[] {
  return sortModules(filterModules(modules, filter, context), sortMode, context);
}

export function catalogStatus(
  module: CourseModule,
  context: CatalogContext,
): Exclude<CatalogModuleStatus, "ALL"> {
  const planned = findPlannedModule(module, context);
  if (!planned) return "NOT_PLANNED";
  return isModulePassed(planned) ? "PASSED" : "PLANNED";
}

function compareModules(
  left: CourseModule,
  right: CourseModule,
  mode: CatalogSortMode,
  context: CatalogContext,
  collator: Intl.Collator,
): number {
  switch (mode) {
    case "CODE":
      return collator.compare(left.code, right.code);
    case "NAME":
      return collator.compare(left.name, right.name) || collator.compare(left.code, right.code);
    case "CREDITS_DESC":
      return right.credits - left.credits || collator.compare(left.code, right.code);
    case "NEXT_OFFERING": {
      const term = context.targetPeriod;
      const leftOffset = term ? nextOfferingOffset(left, term) : Number.POSITIVE_INFINITY;
      const rightOffset = term ? nextOfferingOffset(right, term) : Number.POSITIVE_INFINITY;
      return leftOffset - rightOffset || collator.compare(left.code, right.code);
    }
    case "RECOMMENDED":
      return (
        recommendationScore(left, context) - recommendationScore(right, context) ||
        collator.compare(left.category, right.category) ||
        collator.compare(left.code, right.code)
      );
  }
}

function recommendationScore(module: CourseModule, context: CatalogContext): number {
  const status = catalogStatus(module, context);
  const statusScore = status === "NOT_PLANNED" ? 0 : status === "PLANNED" ? 1_000 : 2_000;
  const targetSemester = context.subjectSemesterNumber;
  const recommendationScore =
    targetSemester && module.recommendedSemesters.length > 0
      ? Math.min(
          ...module.recommendedSemesters.map((semester) => Math.abs(semester - targetSemester)),
        ) * 20
      : 100;
  const offeringScore =
    context.targetPeriod && checkModuleOffering(module, context.targetPeriod).compatible ? 0 : 10;
  return statusScore + recommendationScore + offeringScore;
}

function findPlannedModule(
  module: CourseModule,
  context: CatalogContext,
): PlannedModule | null {
  if (!context.plan) return null;
  return (
    planModules(context.plan).find((planned) =>
      modulesEquivalent(planned.module, module, context.programme),
    ) ?? null
  );
}

function matchesStatus(
  module: CourseModule,
  status: CatalogModuleStatus,
  context: CatalogContext,
): boolean {
  return status === "ALL" || catalogStatus(module, context) === status;
}

function matchesView(module: CourseModule, view: CatalogView): boolean {
  switch (view) {
    case "ALL":
      return true;
    case "CURRENT":
      return module.edition === "CURRENT" || module.edition === "COMMON";
    case "LEGACY":
      return module.edition === "LEGACY";
    case "CUSTOM":
      return module.edition === "CUSTOM";
  }
}

function matchesOfferingFilter(
  module: CourseModule,
  filter: CatalogOfferingFilter,
): boolean {
  if (filter === "ALL") return true;
  const pattern = parseOffering(module.offered);
  if (filter === "WINTER" || filter === "SUMMER") {
    return pattern.kind === "EVERY_TERM" ||
      ("season" in pattern && pattern.season === filter);
  }
  if (filter === "EVERY_TERM") return pattern.kind === "EVERY_TERM";
  if (filter === "IRREGULAR") return pattern.kind === "IRREGULAR";
  return pattern.kind === "UNKNOWN";
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("de-DE");
}
