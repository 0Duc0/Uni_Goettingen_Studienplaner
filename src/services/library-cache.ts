import type { CourseModule } from "../domain/models";
import { groupModuleVersions, normalizeLibraryText, type LibrarySort, type ModuleFamily } from "../domain/module-library";

export interface PreparedLibrary {
  readonly searchText: ReadonlyMap<string, string>;
  readonly years: readonly number[];
  readonly faculties: readonly string[];
  readonly credits: readonly number[];
}

const preparedLibraries = new WeakMap<readonly CourseModule[], PreparedLibrary>();
const groupedLibraries = new WeakMap<readonly CourseModule[], Map<LibrarySort, readonly ModuleFamily[]>>();

export function prepareLibrary(modules: readonly CourseModule[]): PreparedLibrary {
  const cached = preparedLibraries.get(modules);
  if (cached) return cached;
  const years = new Set<number>();
  const faculties = new Set<string>();
  const credits = new Set<number>();
  const searchText = new Map<string, string>();
  for (const module of modules) {
    module.catalogueYears?.forEach((year) => years.add(year));
    if (module.faculty) faculties.add(module.faculty);
    credits.add(module.credits);
    searchText.set(module.id, normalizeLibraryText([
      module.code, module.name, module.category, ...module.keywords, ...(module.programmeNames ?? []),
    ].join(" ")));
  }
  const prepared = {
    searchText,
    years: [...years].sort((a, b) => b - a),
    faculties: [...faculties].sort((a, b) => a.localeCompare(b, "de")),
    credits: [...credits].sort((a, b) => a - b),
  } satisfies PreparedLibrary;
  preparedLibraries.set(modules, prepared);
  return prepared;
}

export function groupedLibrary(modules: readonly CourseModule[], sort: LibrarySort): readonly ModuleFamily[] {
  let sorts = groupedLibraries.get(modules);
  if (!sorts) {
    sorts = new Map();
    groupedLibraries.set(modules, sorts);
  }
  const cached = sorts.get(sort);
  if (cached) return cached;
  const grouped = groupModuleVersions(modules, sort);
  sorts.set(sort, grouped);
  return grouped;
}

/**
 * In "Mein Studiengang" the primary action must use the version that is
 * actually assigned by the selected examination rules. Documentary versions
 * remain in `versions` and can still be selected explicitly.
 */
export function preferProgrammeAssignments(families: readonly ModuleFamily[]): readonly ModuleFamily[] {
  let changed = false;
  const preferred = families.map((family) => {
    const assigned = family.versions.find((module) =>
      (Boolean(module.defaultAreaId) || module.eligibleAreaIds.length > 0)
      && module.requiresRecognition !== true
      && module.catalogueStatus !== "UNVERIFIED"
    );
    if (!assigned || assigned === family.current) return family;
    changed = true;
    return { ...family, current: assigned };
  });
  return changed ? preferred : families;
}
