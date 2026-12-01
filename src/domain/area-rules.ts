import { normalizeModuleCode } from "./duplicates";
import type {
  AreaDefinitionV3,
  CourseModule,
  PlannedModule,
  ProgrammeProfileKey,
  ProgrammeV3,
  StudyPlan,
} from "./models";

export interface AreaAssignmentValidation {
  readonly valid: boolean;
  readonly area: AreaDefinitionV3 | null;
  readonly reason: "VALID" | "UNKNOWN_AREA" | "MODULE_NOT_ELIGIBLE";
}

export function programmeProfileKeyForPlan(
  plan: Pick<StudyPlan, "programme">,
): ProgrammeProfileKey | null {
  const variantId = plan.programme?.mode === "SINGLE" ? plan.programme.variantId : undefined;
  return variantId === "OPTION_A_UEBERGANG" || variantId === "OPTION_B_NEU"
    ? variantId
    : null;
}

export function programmeAreas(
  programme: ProgrammeV3,
  profileKey?: ProgrammeProfileKey | null,
): readonly AreaDefinitionV3[] {
  if (profileKey && programme.programProfiles?.[profileKey]) {
    return programme.programProfiles[profileKey].areas;
  }
  return programme.areas;
}

export function matchesAreaSelector(module: CourseModule, selector: string): boolean {
  const separator = selector.indexOf(":");
  const kind = (separator < 0 ? selector : selector.slice(0, separator)).trim().toLowerCase();
  const rawValue = separator < 0 ? "" : selector.slice(separator + 1).trim();

  switch (kind) {
    case "all":
      return true;
    case "prefix":
      return normalizeModuleCode(module.code).startsWith(normalizeModuleCode(rawValue));
    case "code":
      return moduleMatchesCode(module, rawValue);
    case "code-title": {
      const [code, title] = rawValue.split("|");
      return Boolean(title && moduleMatchesCode(module, code) && normalizeSearch(module.name) === normalizeSearch(title));
    }
    case "category":
      return normalizeSearch(module.category) === normalizeSearch(rawValue);
    case "program":
    case "programme":
      return normalizeSearch(module.programmeId) === normalizeSearch(rawValue);
    case "contains": {
      const value = normalizeSearch(rawValue);
      if (!value) return false;
      const searchable = normalizeSearch(
        [module.code, module.name, module.description, module.category, module.programmeId, ...module.keywords].join(" "),
      );
      return searchable.includes(value);
    }
    default:
      return false;
  }
}

export function eligibleAreasForModule(
  module: CourseModule,
  programme: ProgrammeV3,
  profileKey?: ProgrammeProfileKey | null,
): readonly AreaDefinitionV3[] {
  const areas = programmeAreas(programme, profileKey);
  const references = new Set(module.eligibleAreaIds.map(normalizeSearch));
  return areas
    .filter((area) => {
      if (programme.creditTransfers?.some((entry) => entry.toAreaId === area.id && moduleMatchesCode(module, entry.code))) return false;
      const explicit =
        references.has(normalizeSearch(area.id)) ||
        references.has(normalizeSearch(area.name));
      const categoryFallback =
        normalizeSearch(module.category) === normalizeSearch(area.id) ||
        normalizeSearch(module.category) === normalizeSearch(area.name);
      const selected = area.selectors?.some((selector) => matchesAreaSelector(module, selector));
      return area.selectors?.length ? selected === true : explicit || categoryFallback;
    })
    .slice()
    .sort(compareAreas);
}

export function validateAreaAssignment(
  module: CourseModule,
  areaId: string | null,
  programme: ProgrammeV3,
  profileKey?: ProgrammeProfileKey | null,
): AreaAssignmentValidation {
  const areas = programmeAreas(programme, profileKey);
  const normalized = normalizeSearch(areaId ?? "");
  const area =
    areas.find(
      (candidate) =>
        normalizeSearch(candidate.id) === normalized ||
        normalizeSearch(candidate.name) === normalized,
    ) ?? null;
  if (!area) return { valid: false, area: null, reason: "UNKNOWN_AREA" };

  const valid = eligibleAreasForModule(module, programme, profileKey).some(
    (candidate) => candidate.id === area.id,
  );
  return {
    valid,
    area,
    reason: valid ? "VALID" : "MODULE_NOT_ELIGIBLE",
  };
}

export function suggestAreaForModule(
  module: CourseModule,
  programme: ProgrammeV3,
  profileKey?: ProgrammeProfileKey | null,
): AreaDefinitionV3 | null {
  const eligible = eligibleAreasForModule(module, programme, profileKey);
  if (module.defaultAreaId) {
    const preferred = eligible.find(
      (area) =>
        normalizeSearch(area.id) === normalizeSearch(module.defaultAreaId ?? "") ||
        normalizeSearch(area.name) === normalizeSearch(module.defaultAreaId ?? ""),
    );
    if (preferred) return preferred;
  }
  return eligible[0] ?? null;
}

export function moduleMatchesCode(module: CourseModule, expectedCode: string): boolean {
  const expected = normalizeModuleCode(expectedCode);
  return [module.code, ...module.equivalentCodes].some(
    (code) => normalizeModuleCode(code) === expected,
  );
}

export function requiredGroupState(
  codes: readonly string[],
  plannedModules: readonly PlannedModule[],
): { readonly planned: boolean; readonly passedCandidateIds: readonly string[] } {
  const candidates = plannedModules.filter((planned) =>
    codes.some((code) => moduleMatchesCode(planned.module, code)),
  );
  return {
    planned: candidates.length > 0,
    passedCandidateIds: candidates.map((candidate) => candidate.id),
  };
}

function compareAreas(left: AreaDefinitionV3, right: AreaDefinitionV3): number {
  return (left.priority ?? Number.MAX_SAFE_INTEGER) -
    (right.priority ?? Number.MAX_SAFE_INTEGER) || left.name.localeCompare(right.name, "de");
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("de-DE");
}
