import type { CourseModule } from "../domain/models";
import { normalizeLibraryText } from "../domain/module-library";

export interface UniversitySource { id: string; title: string; url: string; year?: number }
export interface UniversityCatalogueProgramme { programmeId: string; name: string; faculty?: string; facultyId?: string }
export interface UniversityCatalogueShard { id: string; name: string; file: string; moduleCount: number }
export interface UniversityCatalogueIndex {
  schemaVersion: 1;
  checkedAt: string;
  years?: number[];
  shards: UniversityCatalogueShard[];
  sources?: UniversitySource[];
  coverage?: unknown;
  disclaimer?: string;
  programmeList?: UniversityCatalogueProgramme[];
}
interface HistoricalModule {
  id?: string; programmeId?: string; programmeIds?: string[]; code: string; moduleVersion?: number | null;
  title: string; credits: number; sws?: number | null; gradeMode?: "NUMERIC" | "PASS_FAIL" | "MIXED" | "UNKNOWN";
  offering?: string; description?: string; years: number[]; faculty?: string;
  sourceRefs?: Array<{ sourceId: string; page: number }>;
}

export type UniversityLoadProgress = (loaded: number, total: number) => void;

const INDEX_PATH = "/data/university-catalog/index.json";
const FETCH_TIMEOUT_MS = 30_000;
const SHARD_BATCH_SIZE = 4;
let indexPromise: Promise<UniversityCatalogueIndex> | undefined;
let indexCache: UniversityCatalogueIndex | undefined;
let allModulesCache: readonly CourseModule[] | undefined;
const shardPromises = new Map<string, Promise<readonly CourseModule[]>>();
const adaptedCache = new WeakMap<readonly CourseModule[], WeakMap<readonly CourseModule[], readonly CourseModule[]>>();
const historyCache = new WeakMap<readonly CourseModule[], WeakMap<readonly CourseModule[], Map<string, readonly CourseModule[]>>>();
const contextCache = new WeakMap<UniversityCatalogueIndex, ReturnType<typeof createCatalogueContext>>();

async function readBoundedJson(path: string, limit: number): Promise<unknown> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(path, { signal: controller.signal });
    if (!response.ok) throw new Error("Der universitätsweite Katalog ist noch nicht verfügbar.");
    const declaredLength = response.headers.get("content-length");
    if (declaredLength && Number(declaredLength) > limit) throw new Error("Die Katalogdatei ist unerwartet groß.");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > limit) throw new Error("Die Katalogdatei ist unerwartet groß.");
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("Das Laden des Katalogs hat zu lange gedauert.");
    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

function validateIndex(data: unknown): UniversityCatalogueIndex {
  const index = data as UniversityCatalogueIndex;
  if (index.schemaVersion !== 1 || !Array.isArray(index.shards) || index.shards.length > 1000 || !index.shards.every((shard) =>
    typeof shard.id === "string" && shard.id.length <= 160 && typeof shard.name === "string" && typeof shard.file === "string"
    && /^[A-Za-z0-9_./-]+\.json$/.test(shard.file) && !shard.file.includes("..") && !shard.file.startsWith("/")
    && Number.isInteger(shard.moduleCount) && shard.moduleCount >= 0 && shard.moduleCount <= 100_000
  )) throw new Error("Das Katalogverzeichnis ist ungültig.");
  return index;
}

export function getCachedUniversityIndex(): UniversityCatalogueIndex | null {
  return indexCache ?? null;
}

export function getCachedUniversityModules(): readonly CourseModule[] | null {
  return allModulesCache ?? null;
}

export function loadUniversityIndex(): Promise<UniversityCatalogueIndex> {
  if (indexCache) return Promise.resolve(indexCache);
  if (!indexPromise) indexPromise = readBoundedJson(INDEX_PATH, 4 * 1024 * 1024).then(validateIndex).then((index) => {
    indexCache = index;
    return index;
  }).catch((error) => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

function createCatalogueContext(index: UniversityCatalogueIndex) {
  return {
    sources: new Map(index.sources?.map((source) => [source.id, source])),
    programmes: new Map(index.programmeList?.map((programme) => [programme.programmeId, programme])),
  };
}

function catalogueContext(index: UniversityCatalogueIndex): ReturnType<typeof createCatalogueContext> {
  const cached = contextCache.get(index);
  if (cached) return cached;
  const context = createCatalogueContext(index);
  contextCache.set(index, context);
  return context;
}

function validateHistoricalModule(record: HistoricalModule): void {
  if (typeof record.code !== "string" || !record.code.trim() || record.code.length > 100
    || typeof record.title !== "string" || !record.title.trim() || record.title.length > 600
    || !Number.isFinite(record.credits) || record.credits < 0 || record.credits > 1000
    || !Array.isArray(record.years) || !record.years.every((year) => Number.isInteger(year) && year >= 1900 && year <= 2200)) {
    throw new Error("Ein Modul im Universitätskatalog ist ungültig.");
  }
}

function loadShard(index: UniversityCatalogueIndex, shard: UniversityCatalogueShard): Promise<readonly CourseModule[]> {
  const cached = shardPromises.get(shard.id);
  if (cached) return cached;
  const promise = (async () => {
    const raw = await readBoundedJson(`/data/university-catalog/${shard.file}`, 24 * 1024 * 1024) as { schemaVersion?: number; modules?: HistoricalModule[] } | HistoricalModule[];
    const records = Array.isArray(raw) ? raw : raw.modules;
    if (!Array.isArray(records) || records.length > 100_000 || records.length !== shard.moduleCount) throw new Error("Ein Katalogteil ist ungültig.");
    const { sources, programmes } = catalogueContext(index);
    return records.map((record, position): CourseModule => {
      validateHistoricalModule(record);
      const reference = record.sourceRefs?.[record.sourceRefs.length - 1];
      const source = reference ? sources.get(reference.sourceId) : undefined;
      const ids = record.programmeIds ?? (record.programmeId ? [record.programmeId] : []);
      const names = ids.map((id) => programmes.get(id)?.name ?? id);
      return {
        id: `university:${shard.id}:${position}`, code: record.code, name: record.title, credits: record.credits,
        sws: Number.isFinite(record.sws) ? record.sws! : 0, moduleVersion: record.moduleVersion ?? undefined,
        catalogueYears: [...new Set(record.years)].sort(), programmeNames: names,
        gradeModeStatus: record.gradeMode === "NUMERIC" || record.gradeMode === "PASS_FAIL" ? "CONFIRMED" : record.gradeMode === "MIXED" ? "MIXED" : "UNKNOWN",
        swsStatus: Number.isFinite(record.sws) ? "KNOWN" : "UNKNOWN", programmeId: record.programmeId ?? ids[0] ?? "university",
        faculty: record.faculty ?? shard.name, category: record.faculty ?? shard.name,
        description: record.description ?? "Modulfassung aus einem amtlichen Modulhandbuch. Die Aufnahme im Handbuch belegt kein konkretes Lehrveranstaltungsangebot in jedem Semester.",
        offered: record.offering || "Siehe Modulhandbuch", gradeMode: record.gradeMode === "PASS_FAIL" ? "PASS_FAIL" : "NUMERIC",
        edition: "LEGACY", catalogueStatus: "FACTS_CHECKED", requiresRecognition: true,
        source: `${source?.title ?? "Amtliches Modulverzeichnis"}${reference ? ` · PDF-Seite ${reference.page}` : ""}`,
        sourceUrl: source?.url, sourcePage: reference?.page, equivalentCodes: [], keywords: [], eligibleAreaIds: [],
        defaultAreaId: null, recommendedSemesters: [],
      };
    });
  })().catch((error) => {
    shardPromises.delete(shard.id);
    throw error;
  });
  shardPromises.set(shard.id, promise);
  return promise;
}

const yieldToBrowser = () => new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));

async function loadShards(index: UniversityCatalogueIndex, shards: readonly UniversityCatalogueShard[], onProgress?: UniversityLoadProgress): Promise<CourseModule[]> {
  const result: CourseModule[] = [];
  let loaded = 0;
  onProgress?.(0, shards.length);
  for (let batch = 0; batch < shards.length; batch += SHARD_BATCH_SIZE) {
    const chunks = await Promise.all(shards.slice(batch, batch + SHARD_BATCH_SIZE).map((shard) => loadShard(index, shard)));
    for (const chunk of chunks) result.push(...chunk);
    loaded += chunks.length;
    onProgress?.(loaded, shards.length);
    if (result.length > 500_000) throw new Error("Das Kataloglimit ist überschritten.");
    if (loaded < shards.length) await yieldToBrowser();
  }
  return result;
}

export async function loadUniversityModules(onProgress?: UniversityLoadProgress): Promise<readonly CourseModule[]> {
  const index = await loadUniversityIndex();
  if (allModulesCache) {
    onProgress?.(index.shards.length, index.shards.length);
    return allModulesCache;
  }
  const modules = await loadShards(index, index.shards, onProgress);
  allModulesCache ??= modules;
  return allModulesCache;
}

const baseProgrammeName = (name: string) => normalizeLibraryText(name.replace(/\([^)]*\)/g, "").split(/[–—]/)[0]).replace(/\s+/g, " ").trim();

export function selectProgrammeShardIds(index: UniversityCatalogueIndex, current: readonly CourseModule[], programmeName?: string): readonly string[] {
  const names = new Set([...current.flatMap((module) => module.programmeNames ?? []), programmeName ?? ""].map(baseProgrammeName).filter(Boolean));
  const faculties = new Set(current.flatMap((module) => module.faculty ? [normalizeLibraryText(module.faculty)] : []));
  const knownShards = new Set(index.shards.map((shard) => shard.id));
  const matched = new Set<string>();
  for (const programme of index.programmeList ?? []) {
    if (programme.facultyId && knownShards.has(programme.facultyId) && names.has(baseProgrammeName(programme.name))) matched.add(programme.facultyId);
  }
  for (const shard of index.shards) if (faculties.has(normalizeLibraryText(shard.name))) matched.add(shard.id);
  return [...matched].sort();
}

export async function loadUniversityProgrammeModules(current: readonly CourseModule[], programmeName?: string, onProgress?: UniversityLoadProgress): Promise<readonly CourseModule[]> {
  const index = await loadUniversityIndex();
  const ids = new Set(selectProgrammeShardIds(index, current, programmeName));
  const shards = index.shards.filter((shard) => ids.has(shard.id));
  if (!shards.length) {
    onProgress?.(0, 0);
    return [];
  }
  return loadShards(index, shards, onProgress);
}

function factsKey(module: CourseModule): string {
  return [normalizeLibraryText(module.code).replace(/\s+/g, ""), module.moduleVersion ?? "", module.credits, module.sws,
    normalizeLibraryText(module.name)].join("\u001f");
}

export function adaptUniversityModules(modules: readonly CourseModule[], current: readonly CourseModule[]): readonly CourseModule[] {
  let byCurrent = adaptedCache.get(modules);
  if (!byCurrent) {
    byCurrent = new WeakMap();
    adaptedCache.set(modules, byCurrent);
  }
  const cached = byCurrent.get(current);
  if (cached) return cached;
  const knownByFacts = new Map<string, CourseModule[]>();
  for (const module of current) {
    if (module.catalogueStatus !== "FACTS_CHECKED" || module.moduleVersion === undefined
      || !module.catalogueYears?.length || !module.eligibleAreaIds.length || module.requiresRecognition) continue;
    const key = factsKey(module);
    const family = knownByFacts.get(key);
    if (family) family.push(module);
    else knownByFacts.set(key, [module]);
  }
  const adapted = modules.map((module) => {
    if (module.gradeModeStatus !== "CONFIRMED" || module.swsStatus !== "KNOWN") return module;
    const matches = knownByFacts.get(factsKey(module))?.filter((known) =>
      known.gradeMode === module.gradeMode && known.catalogueYears?.some((year) => module.catalogueYears?.includes(year)),
    );
    const known = matches?.length === 1 ? matches[0] : undefined;
    return known ? {
      ...module, canonicalId: known.canonicalId, equivalentCodes: known.equivalentCodes,
      eligibleAreaIds: known.eligibleAreaIds, defaultAreaId: known.defaultAreaId, requiresRecognition: false,
      programmeId: known.programmeId, edition: known.edition, gradeMode: known.gradeMode, catalogueStatus: known.catalogueStatus,
    } : module;
  });
  byCurrent.set(current, adapted);
  return adapted;
}

/** Documentary relevance never grants eligibility for the selected examination rules. */
export function programmeCatalogueHistory(history: readonly CourseModule[], current: readonly CourseModule[], programmeName?: string): readonly CourseModule[] {
  let byCurrent = historyCache.get(history);
  if (!byCurrent) {
    byCurrent = new WeakMap();
    historyCache.set(history, byCurrent);
  }
  let byName = byCurrent.get(current);
  if (!byName) {
    byName = new Map();
    byCurrent.set(current, byName);
  }
  const cacheKey = programmeName ?? "";
  const cached = byName.get(cacheKey);
  if (cached) return cached;
  const names = new Set([...current.flatMap((module) => module.programmeNames ?? []), programmeName ?? ""].map(baseProgrammeName).filter(Boolean));
  const codes = new Set(current.map((module) => normalizeLibraryText(module.code).replace(/\s+/g, "")));
  const relevant = history.filter((module) => codes.has(normalizeLibraryText(module.code).replace(/\s+/g, "")) || module.programmeNames?.some((name) => names.has(baseProgrammeName(name))));
  byName.set(cacheKey, relevant);
  return relevant;
}
