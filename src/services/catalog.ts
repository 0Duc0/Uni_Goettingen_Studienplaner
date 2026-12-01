import type { CreditPoolDefinition, ProfessionalisationMode, ProgrammeV3, RecommendedPlanV3, StudyPeriod } from "../domain/models";
import { applyReviewedProgrammeRules } from "./reviewed-programmes";
import { getOfficialStudyPaths } from "./official-study-paths";
import economicSources from "../../docs/regulations/economics/sources.json";
import subjectSources from "../../docs/regulations/subjects/sources.json";

export type Term = "WINTER" | "SUMMER";

export interface DegreeDefinition {
  id?: string;
  level: "BACHELOR" | "MASTER" | "STATE_EXAM" | "CERTIFICATE" | "LEGACY";
  credits: number;
  semesters: number;
  initialSemesters?: number;
}

export interface SourceReference {
  title: string;
  url?: string;
  date?: string;
  pages?: string;
}

export interface AreaDefinition {
  coverageRules?: Array<{ groups: Array<{ name: string; codes: string[] }>; minGroups: number; minCredits: number }>;
  creditLimits?: Array<{ name: string; selectors: string[]; excludeSelectors?: string[]; maxCredits: number }>;
  id: string;
  name: string;
  minCredits?: number;
  maxCredits?: number;
  priority?: number;
  description?: string;
  selectors?: string[];
  requiredGroups?: string[][];
  moduleCountRules?: Array<{ codes: string[]; minCount: number; maxCount?: number }>;
}

export interface CatalogModule {
  id?: string;
  catalogueYears?: number[];
  sourceUrl?: string;
  sourcePage?: number;
  code: string;
  name: string;
  credits: number;
  sws?: number;
  offered?: string;
  category?: string;
  eligibleAreas?: string[];
  profileAssignments?: Record<
    string,
    { defaultArea?: string; eligibleAreas?: string[] }
  >;
  grading?: "NUMERIC" | "PASS_FAIL";
  edition?: "CURRENT" | "LEGACY" | "COMMON" | "CUSTOM";
  description?: string;
  source?: string;
  sourceYear?: number;
  moduleVersion?: number;
  preferredSemester?: number;
  catalogueStatus?: "FACTS_CHECKED" | "UNVERIFIED" | "HISTORIC";
  validFrom?: StudyPeriod;
  validUntil?: StudyPeriod;
}

export interface ProgramProfile {
  creditPools?: CreditPoolDefinition[];
  name: string;
  description?: string;
  checkpoints?: string[];
  areas: AreaDefinition[];
}

export interface ProgramDefinition {
  schemaVersion: number;
  id: string;
  revision?: string;
  kind: "MONO_PROGRAM" | "TWO_SUBJECT_BASE" | "SUBJECT" | "PROFILE" | "EXTRA";
  origin?: "BUILT_IN" | "BUNDLED" | "USER" | "LEGACY" | "UNSPECIFIED";
  moduleCatalog?: string;
  name: string;
  description?: string;
  note?: string;
  degree: DegreeDefinition;
  startOptions?: Term[];
  sources?: SourceReference[];
  areas: AreaDefinition[];
  programProfiles?: Record<string, ProgramProfile>;
  variants?: Array<{ id: string; name: string; description?: string }>;
  modules: CatalogModule[];
  recommendedPlans?: readonly RecommendedPlanV3[];
  focuses?: Array<{
    id: string;
    name: string;
    description?: string;
    incompatibleSubjects?: string[];
    replacesAreas?: string[];
    areas?: AreaDefinition[];
    areasByVariant?: Partial<Record<"OPTION_A_UEBERGANG" | "OPTION_B_NEU", AreaDefinition[]>>;
    creditPoolsByVariant?: Partial<Record<"OPTION_A_UEBERGANG" | "OPTION_B_NEU", CreditPoolDefinition[]>>;
    requiredProfessionalisationMode?: ProfessionalisationMode;
    excludedProfessionalisationModes?: ProfessionalisationMode[];
  }>;
  professionalProfiles?: Array<{
    id: string;
    name: string;
    mode: "TEACHING" | "SUBJECT_SPECIFIC" | "CAREER_ORIENTED" | "STUDIUM_GENERALE" | "NOT_DECIDED";
    provider?: string;
    minCredits?: number;
    maxCredits?: number;
    description?: string;
    incompatibleSubjects?: string[];
    areas?: AreaDefinition[];
  }>;
  incompatibleWith?: string[];
  thesisEligible?: boolean;
  teaching?: boolean;
  requiredProfessionalisationMode?: ProfessionalisationMode;
  allowedTeachingPartners?: string[];
  teachingDidactics?: { code: string; credits: number; integrated: boolean };
  subjectCredits?: number;
  creditPools?: CreditPoolDefinition[];
  regulationNotes?: string[];
  regulationIssues?: string[];
  [key: string]: unknown;
}

export interface CatalogBundle {
  programs: ProgramDefinition[];
  officialModules: Map<string, CatalogModule>;
  loadedAt: string;
}

interface ProgramManifest {
  schemaVersion: number;
  programs: string[];
}

const MAX_BUNDLED_JSON_BYTES = 12 * 1024 * 1024;
const MAX_PROGRAM_DATA_BYTES = 24 * 1024 * 1024;
const PROGRAM_BATCH_SIZE = 3;
const CATALOG_FETCH_TIMEOUT = 15_000;
const catalogDecoder = new TextDecoder("utf-8", { fatal: true });
let catalogPromise: Promise<CatalogBundle> | undefined;

async function fetchCatalogFile(url: string): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), CATALOG_FETCH_TIMEOUT);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Katalogdaten konnten nicht geladen werden (${response.status}).`);
    if (Number(response.headers.get("content-length")) > MAX_BUNDLED_JSON_BYTES) {
      throw new Error("Eine gebündelte Datendatei ist unerwartet groß.");
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > MAX_BUNDLED_JSON_BYTES) throw new Error("Eine gebündelte Datendatei ist unerwartet groß.");
    return bytes;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Das Laden der Studiengangsdaten hat zu lange gedauert.");
    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  return JSON.parse(catalogDecoder.decode(await fetchCatalogFile(url))) as T;
}

function isSafeManifestFile(value: unknown): value is string {
  return typeof value === "string" &&
    /^[A-Za-z0-9._-]+\.studiengang$/.test(value) &&
    !value.includes("..");
}

function validateProgram(program: ProgramDefinition): ProgramDefinition {
  const validKinds = new Set<ProgramDefinition["kind"]>([
    "MONO_PROGRAM",
    "TWO_SUBJECT_BASE",
    "SUBJECT",
    "PROFILE",
    "EXTRA",
  ]);
  const validOrigins = new Set<NonNullable<ProgramDefinition["origin"]>>([
    "BUILT_IN",
    "BUNDLED",
    "USER",
    "LEGACY",
    "UNSPECIFIED",
  ]);
  const validLevels = new Set<DegreeDefinition["level"]>([
    "BACHELOR",
    "MASTER",
    "STATE_EXAM",
    "CERTIFICATE",
    "LEGACY",
  ]);
  if (
    !isRecord(program) ||
    program.schemaVersion !== 3 ||
    !isNonEmptyString(program.id) ||
    !/^[A-Za-z0-9._-]+$/.test(program.id) ||
    !isNonEmptyString(program.name) ||
    !validKinds.has(program.kind) ||
    (program.origin !== undefined && !validOrigins.has(program.origin)) ||
    !isRecord(program.degree) ||
    !validLevels.has(program.degree.level) ||
    !isIntegerInRange(program.degree.credits, 0, 10_000) ||
    !isIntegerInRange(program.degree.semesters, 1, 100) ||
    (program.degree.initialSemesters !== undefined &&
      !isIntegerInRange(program.degree.initialSemesters, 1, 100)) ||
    !Array.isArray(program.modules) ||
    program.modules.length > 20_000 ||
    !Array.isArray(program.areas) ||
    program.areas.length > 2_000 ||
    !program.modules.every(isValidProgramModule) ||
    !program.areas.every(isValidArea) ||
    (program.startOptions !== undefined &&
      (!Array.isArray(program.startOptions) ||
        !program.startOptions.every((term) => term === "WINTER" || term === "SUMMER"))) ||
    (program.sources !== undefined && !Array.isArray(program.sources)) ||
    (program.variants !== undefined && !Array.isArray(program.variants)) ||
    (program.recommendedPlans !== undefined && !Array.isArray(program.recommendedPlans)) ||
    (program.focuses !== undefined && !Array.isArray(program.focuses)) ||
    (program.professionalProfiles !== undefined && !Array.isArray(program.professionalProfiles)) ||
    !validProgramProfiles(program.programProfiles)
  ) {
    throw new Error("Ein mitgelieferter Studiengang hat ein ungültiges Format.");
  }
  return program;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}

function isValidArea(value: unknown): value is AreaDefinition {
  if (!isRecord(value) || !isNonEmptyString(value.id) || !isNonEmptyString(value.name)) {
    return false;
  }
  const minimum = value.minCredits;
  const maximum = value.maxCredits;
  if (minimum !== undefined && !isIntegerInRange(minimum, 0, 10_000)) return false;
  if (maximum !== undefined && !isIntegerInRange(maximum, 0, 10_000)) return false;
  if (
    typeof minimum === "number" &&
    typeof maximum === "number" &&
    maximum < minimum
  ) {
    return false;
  }
  return true;
}

function isValidProgramModule(value: unknown): value is CatalogModule {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.code) ||
    !isNonEmptyString(value.name) ||
    !isIntegerInRange(value.credits, 1, 10_000) ||
    !isNonEmptyString(value.category)
  ) {
    return false;
  }
  if (value.sws !== undefined && !isIntegerInRange(value.sws, 0, 10_000)) return false;
  if (
    value.grading !== undefined &&
    value.grading !== "NUMERIC" &&
    value.grading !== "PASS_FAIL"
  ) {
    return false;
  }
  if (
    value.edition !== undefined &&
    !["CURRENT", "LEGACY", "COMMON", "CUSTOM"].includes(String(value.edition))
  ) {
    return false;
  }
  return true;
}

function validProgramProfiles(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  return Object.values(value).every(
    (profile) =>
      isRecord(profile) &&
      isNonEmptyString(profile.name) &&
      Array.isArray(profile.areas) &&
      profile.areas.every(isValidArea),
  );
}

function pickNewerModule(current: CatalogModule | undefined, candidate: CatalogModule) {
  if (!current) return candidate;
  const currentYear = current.sourceYear ?? 0;
  const candidateYear = candidate.sourceYear ?? 0;
  if (candidateYear !== currentYear) return candidateYear > currentYear ? candidate : current;
  return (candidate.moduleVersion ?? 0) >= (current.moduleVersion ?? 0)
    ? candidate
    : current;
}

function integer(value: string | undefined, fallback: number): number {
  const normalized = value?.trim();
  if (!normalized || !/^[+-]?\d+$/.test(normalized)) return fallback;
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function splitPipe(value: string | undefined): string[] {
  return (value ?? "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitIdentifiers(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[|,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function requiredGroups(value: string | undefined): string[][] {
  return splitPipe(value).map((group) =>
    group
      .split(",")
      .map((code) => code.trim())
      .filter(Boolean),
  );
}

function stableId(value: string): string {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("de")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || "bereich";
}

function parseAreaRule(name: string, value: string): AreaDefinition {
  const parts = value.split(";");
  const groupText = parts.length >= 5 ? parts[parts.length - 1] : undefined;
  const description = parts.length >= 5 ? parts.slice(3, -1).join(";").trim() : parts[3]?.trim();
  return {
    id: stableId(name),
    name,
    minCredits: integer(parts[0], 0),
    maxCredits: integer(parts[1], 0),
    priority: integer(parts[2], 999),
    description,
    requiredGroups: requiredGroups(groupText),
  };
}

function valuesFor(meta: Map<string, string[]>, key: string): string[] {
  return meta.get(key) ?? [];
}

/** Adapter for the supported V2 files shipped by V10. */
export function parseLegacyProgrammeV2(raw: string): ProgramDefinition {
  const lines = raw.split(/\r?\n/);
  const meta = new Map<string, string[]>();
  const properties = new Map<string, string[]>();
  const moduleLines: string[] = [];
  let inModules = false;

  for (const original of lines) {
    const line = original.trim();
    if (!line) continue;
    if (line.toLocaleLowerCase("de").startsWith("code;")) {
      inModules = true;
      continue;
    }
    if (inModules) {
      if (!line.startsWith("#")) moduleLines.push(line);
      continue;
    }
    const content = line.startsWith("#META ") ? line.slice(6) : line.startsWith("#") ? "" : line;
    const separator = content.indexOf("=");
    if (separator < 1) continue;
    const key = content.slice(0, separator).trim();
    const value = content.slice(separator + 1).trim();
    const target = line.startsWith("#META ") ? meta : properties;
    target.set(key, [...(target.get(key) ?? []), value]);
  }

  const one = (collection: Map<string, string[]>, key: string, fallback = "") => {
    const values = collection.get(key);
    return values?.[values.length - 1] ?? fallback;
  };
  const programmeName = one(properties, "program");
  const programmeId = one(meta, "id", programmeName.toLocaleLowerCase("de").replace(/[^a-z0-9]+/g, "-"));
  if (!programmeName || !programmeId) throw new Error("In einer V2-Datei fehlt der Studiengangsname.");

  const profile = (letter: "A" | "B", key: string) => one(properties, `profile.${letter}.${key}`);
  const profileAreas = (letter: "A" | "B"): AreaDefinition[] => {
    const prefix = `profile.${letter}.area.`;
    return [...properties.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, values]) => {
        const name = key.slice(prefix.length);
        const area = parseAreaRule(name, values[values.length - 1] ?? "");
        return {
          ...area,
          moduleCountRules: valuesFor(meta, "areaCountRule")
            .filter((entry) => entry.startsWith(`${letter}|${name}|`))
            .map((entry) => {
              const [, , min, max, codes] = entry.split("|");
              return { codes: splitIdentifiers(codes), minCount: integer(min, 0), maxCount: max ? integer(max, 0) : undefined };
            }),
        };
      })
      .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  };

  const areasA = profileAreas("A");
  const areasB = profileAreas("B");
  const programProfiles: Record<string, ProgramProfile> = {};
  if (areasA.length) {
    programProfiles.OPTION_A_UEBERGANG = {
      name: profile("A", "name") || "Bisherige Studienordnung",
      description: profile("A", "description"),
      checkpoints: properties.get("profile.A.checkpoint") ?? [],
      areas: areasA,
    };
  }
  if (areasB.length) {
    programProfiles.OPTION_B_NEU = {
      name: profile("B", "name") || "Aktuelle Studienordnung",
      description: profile("B", "description"),
      checkpoints: properties.get("profile.B.checkpoint") ?? [],
      areas: areasB,
    };
  }

  const modules = moduleLines.flatMap<CatalogModule>((line) => {
    const value = line.split(";");
    if (value.length < 10 || !value[0]?.trim() || !value[1]?.trim()) return [];
    const credits = integer(value[2], Number.NaN);
    const sws = integer(value[3], Number.NaN);
    if (!Number.isInteger(credits) || credits <= 0 || !Number.isInteger(sws) || sws < 0) {
      return [];
    }
    const category = value[5]?.trim() || "Allgemein";
    const defaultA = value[10]?.trim() || category;
    const eligibleA = splitPipe(value[11] || defaultA);
    const defaultB = value[12]?.trim() || category;
    const eligibleB = splitPipe(value[13] || defaultB);
    return [{
      code: value[0].trim(),
      name: value[1].trim(),
      credits,
      sws,
      offered: value[4]?.trim() || "Nicht angegeben",
      category,
      grading: value[6]?.trim() === "PASS_FAIL" ? "PASS_FAIL" : "NUMERIC",
      description: value[8]?.trim() || "",
      edition: (["CURRENT", "LEGACY", "COMMON", "CUSTOM"].includes(value[9]?.trim())
        ? value[9].trim()
        : "CURRENT") as CatalogModule["edition"],
      eligibleAreas: [...new Set([...eligibleA, ...eligibleB])],
      profileAssignments: {
        OPTION_A_UEBERGANG: { defaultArea: defaultA, eligibleAreas: eligibleA },
        OPTION_B_NEU: { defaultArea: defaultB, eligibleAreas: eligibleB },
      },
      source: `Studiengang-Erweiterung ${programmeName}`,
    }];
  });

  const focuses = valuesFor(meta, "focus").map((entry) => {
    const [id, name, description, incompatible] = entry.split("|");
    const areaPrefix = `${id}|`;
    const parseFocusAreas = (suffix: "" | "A" | "B") => valuesFor(meta, `focusArea${suffix}`)
      .filter((area) => area.startsWith(areaPrefix))
      .map((area) => {
        const [_, areaId, areaName, minimum, maximum, descriptionText, ...selectors] = area.split("|");
        return {
          id: areaId,
          name: areaName,
          minCredits: integer(minimum, 0),
          maxCredits: integer(maximum, 0),
          description: descriptionText,
          selectors,
          requiredGroups: valuesFor(meta, `focusRequired${suffix}`)
            .filter((value) => value.startsWith(`${id}|${areaId}|`))
            .flatMap((value) => requiredGroups(value.split("|").slice(2).join("|"))),
        } satisfies AreaDefinition;
      });
    const areas = parseFocusAreas("");
    const areasA = parseFocusAreas("A");
    const areasB = parseFocusAreas("B");
    return {
      id,
      name,
      description,
      incompatibleSubjects: splitIdentifiers(incompatible),
      replacesAreas: valuesFor(meta, "focusReplaces")
        .filter((value) => value.startsWith(`${id}|`))
        .flatMap((value) => value.split("|").slice(1)),
      areas,
      areasByVariant: areasA.length || areasB.length ? {
        OPTION_A_UEBERGANG: areasA.length ? areasA : areas,
        OPTION_B_NEU: areasB.length ? areasB : areas,
      } : undefined,
    };
  });

  const professionalProfiles = valuesFor(meta, "professionalProfile").map((entry) => {
    const [id, name, mode, provider, minimum, maximum, description, incompatible] = entry.split("|");
    const areaPrefix = `${id}|`;
    const areas = valuesFor(meta, "professionalArea")
      .filter((area) => area.startsWith(areaPrefix))
      .map((area) => {
        const [_, areaId, areaName, min, max, descriptionText, ...selectors] = area.split("|");
        return {
          id: areaId,
          name: areaName,
          minCredits: integer(min, 0),
          maxCredits: integer(max, 0),
          description: descriptionText,
          selectors,
          requiredGroups: valuesFor(meta, "professionalRequired")
            .filter((value) => value.startsWith(`${id}|${areaId}|`))
            .flatMap((value) => requiredGroups(value.split("|").slice(2).join("|"))),
        } satisfies AreaDefinition;
      });
    const knownModes = ["TEACHING", "SUBJECT_SPECIFIC", "CAREER_ORIENTED", "STUDIUM_GENERALE", "NOT_DECIDED"];
    return {
      id,
      name,
      mode: (knownModes.includes(mode) ? mode : "NOT_DECIDED") as NonNullable<ProgramDefinition["professionalProfiles"]>[number]["mode"],
      provider,
      minCredits: integer(minimum, 0),
      maxCredits: integer(maximum, 0),
      description,
      incompatibleSubjects: splitIdentifiers(incompatible),
      areas,
    };
  });

  const variants = valuesFor(meta, "variant").map((entry) => {
    const [id, name, description] = entry.split("|");
    return { id, name, description };
  });

  const kind = one(meta, "type", "MONO_PROGRAM") as ProgramDefinition["kind"];
  const targetCredits = integer(one(meta, "targetCredits", one(meta, "totalCredits", "180")), 180);
  const starts = valuesFor(meta, "startOption").filter((value): value is Term =>
    value === "WINTER" || value === "SUMMER",
  );

  return validateProgram({
    schemaVersion: 3,
    id: programmeId,
    revision: one(properties, "version", "2"),
    kind,
    origin: (one(meta, "origin", "BUNDLED") as ProgramDefinition["origin"]),
    moduleCatalog: one(meta, "moduleCatalog"),
    name: programmeName,
    sources: valuesFor(meta, "source").map((value) => {
      const [title, url, date, pages] = value.split("|");
      return { title, url, date, pages };
    }),
    description: one(properties, "description"),
    note: one(meta, "note"),
    degree: {
      id: one(meta, "degree"),
      level: (one(meta, "degreeLevel", "BACHELOR") as DegreeDefinition["level"]),
      credits: targetCredits,
      semesters: integer(one(meta, "regularSemesters"), 6),
      initialSemesters: integer(one(meta, "initialSemesters"), 6),
    },
    startOptions: starts.length ? starts : ["WINTER", "SUMMER"],
    areas: areasB.length ? areasB : areasA,
    programProfiles: Object.keys(programProfiles).length ? programProfiles : undefined,
    variants,
    modules,
    focuses,
    professionalProfiles,
    incompatibleWith: valuesFor(meta, "incompatible").flatMap(splitIdentifiers),
    thesisEligible: one(meta, "thesisEligible") === "true",
    teaching: one(meta, "teaching") === "true",
    requiredProfessionalisationMode: one(meta, "requiredProfessionalisationMode") as ProfessionalisationMode || undefined,
    allowedTeachingPartners: splitIdentifiers(one(meta, "allowedTeachingPartners")),
    regulationNotes: valuesFor(meta, "note"),
    subjectCredits: integer(one(meta, "credits"), kind === "SUBJECT" ? 66 : 0),
  });
}

export function parseProgrammeDocument(raw: string): ProgramDefinition {
  const trimmed = raw.trimStart();
  return applyReviewedProgrammeRules(trimmed.startsWith("{")
    ? validateProgram(JSON.parse(trimmed) as ProgramDefinition)
    : parseLegacyProgrammeV2(raw));
}

export function loadCatalog(): Promise<CatalogBundle> {
  catalogPromise ??= loadBundledCatalog().catch((error: unknown) => {
    catalogPromise = undefined;
    throw error;
  });
  return catalogPromise;
}

async function loadBundledCatalog(): Promise<CatalogBundle> {
  const [manifest, official, handbookFacts] = await Promise.all([
    fetchJson<ProgramManifest>("/data/programs/index.json"),
    fetchJson<unknown>("/data/official-modules.json"),
    fetchJson<HandbookFacts>("/data/handbook-facts.json"),
  ]);
  if (!isRecord(manifest) || manifest.schemaVersion !== 1 || !Array.isArray(manifest.programs)) {
    throw new Error("Das Studiengangsverzeichnis ist ungültig.");
  }

  const files = manifest.programs.filter(isSafeManifestFile);
  if (
    files.length !== manifest.programs.length ||
    files.length > 100 ||
    new Set(files).size !== files.length
  ) {
    throw new Error("Das Studiengangsverzeichnis enthält unsichere Einträge.");
  }

  if (!isRecord(handbookFacts) || !isRecord(handbookFacts.programmes)) throw new Error("Der Modulhandbuch-Abgleich ist ungültig.");
  const programs: ProgramDefinition[] = [];
  let loadedProgramBytes = 0;
  for (let offset = 0; offset < files.length; offset += PROGRAM_BATCH_SIZE) {
    const batch = files.slice(offset, offset + PROGRAM_BATCH_SIZE);
    const documents = await Promise.all(batch.map((file) => fetchCatalogFile(`/data/programs/${encodeURIComponent(file)}`)));
    for (const [index, document] of documents.entries()) {
      loadedProgramBytes += document.byteLength;
      if (loadedProgramBytes > MAX_PROGRAM_DATA_BYTES) {
        throw new Error("Die gebündelten Studiengangsdaten sind insgesamt unerwartet groß.");
      }
      const program = applyHandbookFacts(parseProgrammeDocument(catalogDecoder.decode(document)), handbookFacts.programmes[batch[index]]);
      const officialPaths = getOfficialStudyPaths(program.id);
      programs.push(officialPaths ? { ...program, recommendedPlans: officialPaths } : program);
    }
  }

  if (
    !isRecord(official) ||
    official.schemaVersion !== 1 ||
    !Array.isArray(official.modules)
  ) {
    throw new Error("Der amtliche Modulkatalog ist ungültig.");
  }

  const officialModules = new Map<string, CatalogModule>();
  for (const candidate of official.modules) {
    if (!isValidOfficialModule(candidate)) continue;
    const module = candidate;
    officialModules.set(module.code, pickNewerModule(officialModules.get(module.code), module));
  }

  return {
    programs: programs.sort((a, b) => a.name.localeCompare(b.name, "de")),
    officialModules,
    loadedAt: new Date().toISOString(),
  };
}

export function modulesForProgram(
  program: ProgramDefinition,
  officialModules: ReadonlyMap<string, CatalogModule>,
): CatalogModule[] {
  const seen = new Set<string>();
  const result: CatalogModule[] = [];
  const currentCodes = new Set(program.modules.filter((module) => module.edition !== "LEGACY").map((module) => module.code.trim().toLocaleUpperCase("de")));

  for (const configured of program.modules) {
    const normalizedCode = configured.code.trim().toLocaleUpperCase("de");
    const historical = configured.edition === "LEGACY";
    const key = historical ? `${normalizedCode}:legacy` : normalizedCode;
    if (!normalizedCode || seen.has(key)) continue;
    seen.add(key);
    const official = historical ? undefined : officialModules.get(normalizedCode) ?? officialModules.get(configured.code);
    result.push({
      ...official,
      ...configured,
      id: historical && currentCodes.has(normalizedCode) ? `${program.id}:${configured.code}:legacy` : configured.id ?? official?.id,
      description: configured.description || official?.description || "",
      offered: configured.offered || official?.offered || "Nicht angegeben",
      grading: configured.grading || official?.grading || "NUMERIC",
      category: configured.category || "Weitere Module",
    });
  }

  return result;
}

export interface HandbookFacts {
  readonly checkedAt: string;
  readonly programmes: Record<string, {
    readonly handbook: string;
    readonly sha256: string;
    readonly modules: Record<string, { code: string; credits: number; sws: number; page: number; version?: number; name?: string; offered?: string }>;
  }>;
}

export function applyHandbookFacts(program: ProgramDefinition, book: HandbookFacts["programmes"][string] | undefined): ProgramDefinition {
  if (!book) return program;
  const sourceUrl = [...economicSources.sources, ...subjectSources.sources].find((source) => book.handbook.endsWith(source.file))?.url;
  const year = Number(book.handbook.match(/(20\d{2})\.pdf$/)?.[1]);
  return {
    ...program,
    modules: program.modules.map((module) => {
      if (module.edition === "LEGACY") return { ...module, catalogueStatus: "HISTORIC" };
      const fact = book.modules[module.code.toLocaleUpperCase("de")];
      if (!fact) return { ...module, catalogueStatus: "UNVERIFIED", source: `${module.source ?? "Katalogeintrag"} · Im zugeordneten Modulhandbuch nicht bestätigt; Anrechnung manuell prüfen.` };
      return { ...module, name: fact.name || module.name, offered: fact.offered || module.offered, credits: fact.credits, sws: fact.sws, moduleVersion: fact.version, catalogueYears: year ? [year] : [], sourceUrl, sourcePage: fact.page, catalogueStatus: "FACTS_CHECKED", source: `${book.handbook.split("/").pop()} · PDF-Seite ${fact.page}` };
    }),
  };
}

function isValidOfficialModule(value: unknown): value is CatalogModule {
  return isRecord(value) &&
    isNonEmptyString(value.code) &&
    isNonEmptyString(value.name) &&
    isIntegerInRange(value.credits, 1, 10_000) &&
    (value.sws === undefined || isIntegerInRange(value.sws, 0, 10_000)) &&
    (value.sourceYear === undefined || isIntegerInRange(value.sourceYear, 0, 10_000)) &&
    (value.moduleVersion === undefined || isIntegerInRange(value.moduleVersion, 0, 10_000));
}

export function programmeAreas(program: ProgramDefinition, profileId?: string) {
  if (profileId && program.programProfiles?.[profileId]) {
    return [...program.programProfiles[profileId].areas].sort(
      (a, b) => (a.priority ?? 999) - (b.priority ?? 999),
    );
  }
  return [...program.areas].sort(
    (a, b) => (a.priority ?? 999) - (b.priority ?? 999),
  );
}

export function displayDegree(degree: DegreeDefinition): string {
  const names: Record<DegreeDefinition["level"], string> = {
    BACHELOR: "Bachelor",
    MASTER: "Master",
    STATE_EXAM: "Staatsexamen",
    CERTIFICATE: "Zertifikat",
    LEGACY: "Studiengang",
  };
  return `${names[degree.level]} · ${degree.credits} C · ${degree.semesters} Semester`;
}
export function toDomainProgramme(
  programme: ProgramDefinition,
  officialModules: ReadonlyMap<string, CatalogModule>,
): ProgrammeV3 {
  const modules = modulesForProgram(programme, officialModules).map((module) => ({
    ...module,
    category: module.category || "Weitere Module",
    grading: module.grading ?? "NUMERIC",
    edition: module.edition ?? "CURRENT",
  }));
  return {
    ...programme,
    origin: programme.origin ?? "BUNDLED",
    modules,
  } as unknown as ProgrammeV3;
}
