import type { CourseModule, StudyPeriod } from "./models";

export type LibrarySort = "CODE" | "NAME" | "CREDITS" | "NEWEST";
export interface ModuleFamily { readonly code: string; readonly versions: readonly CourseModule[]; readonly current: CourseModule }
const collator = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
export const normalizeLibraryText = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("de");
export const latestCatalogueYear = (module: CourseModule) => Math.max(0, ...(module.catalogueYears ?? []));
const offeringKey = (value: string) => {
  const normalized = normalizeLibraryText(value).replace(/\s+/g, " ").trim();
  return ["nicht angegeben", "siehe modulhandbuch", "unbekannt"].includes(normalized) ? "" : normalized;
};

function samePeriod(left?: StudyPeriod | null, right?: StudyPeriod | null): boolean {
  return left?.season === right?.season && left?.year === right?.year;
}

function sameCatalogueFacts(left: CourseModule, right: CourseModule): boolean {
  return left.moduleVersion === right.moduleVersion
    && left.credits === right.credits
    && left.sws === right.sws
    && (left.swsStatus ?? "KNOWN") === (right.swsStatus ?? "KNOWN")
    && left.gradeMode === right.gradeMode
    && (left.gradeModeStatus ?? "CONFIRMED") === (right.gradeModeStatus ?? "CONFIRMED")
    && offeringKey(left.offered) === offeringKey(right.offered)
    && normalizeLibraryText(left.name) === normalizeLibraryText(right.name)
    && samePeriod(left.validFrom, right.validFrom)
    && samePeriod(left.validUntil, right.validUntil);
}

export function groupModuleVersions(modules: readonly CourseModule[], sort: LibrarySort = "CODE"): ModuleFamily[] {
  const families = new Map<string, CourseModule[]>();
  for (const module of modules) {
    const key = normalizeLibraryText(module.code).replace(/\s+/g, "");
    const versions = families.get(key) ?? [];
    // Same facts in two handbooks describe one version, not two performances.
    const duplicate = versions.findIndex((entry) => sameCatalogueFacts(entry, module));
    if (duplicate < 0) versions.push(module);
    else {
      const prior = versions[duplicate];
      const newest = latestCatalogueYear(module) > latestCatalogueYear(prior) ? module : prior;
      versions[duplicate] = { ...newest, catalogueYears: [...new Set([...(prior.catalogueYears ?? []), ...(module.catalogueYears ?? [])])].sort(), programmeNames: [...new Set([...(prior.programmeNames ?? []), ...(module.programmeNames ?? [])])] };
    }
    families.set(key, versions);
  }
  const result = [...families.values()].map((entries) => {
    const versions = entries.slice().sort((a, b) => latestCatalogueYear(b) - latestCatalogueYear(a) || (b.moduleVersion ?? 0) - (a.moduleVersion ?? 0) || (a.edition === "LEGACY" ? 1 : 0) - (b.edition === "LEGACY" ? 1 : 0));
    return { code: versions[0].code, versions, current: versions[0] };
  });
  return result.sort((a, b) => {
    if (sort === "NAME") return collator.compare(a.current.name, b.current.name) || collator.compare(a.code, b.code);
    if (sort === "CREDITS") return b.current.credits - a.current.credits || collator.compare(a.code, b.code);
    if (sort === "NEWEST") return latestCatalogueYear(b.current) - latestCatalogueYear(a.current) || collator.compare(a.code, b.code);
    return collator.compare(a.code, b.code);
  });
}

export function matchesLibraryQuery(module: CourseModule, query: string): boolean {
  const haystack = normalizeLibraryText([module.code, module.name, module.category, ...module.keywords, ...(module.programmeNames ?? [])].join(" "));
  return normalizeLibraryText(query).split(/\s+/).filter(Boolean).every((part) => haystack.includes(part));
}
