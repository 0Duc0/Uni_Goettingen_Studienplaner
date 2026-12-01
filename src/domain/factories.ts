import {
  defaultRegularSemesterTitle,
  defaultSpecialSemesterTitle,
  inferCurrentStudyPeriod,
  periodAtOffset,
} from "./academic-terms";
import type {
  CourseModule,
  ExamAttempt,
  ExamAttemptType,
  GradeMode,
  PassStatus,
  PlannedModule,
  ProgrammeModuleV3,
  ProgrammeProfileKey,
  ProgrammeSelection,
  ProgrammeV3,
  Semester,
  SemesterKind,
  StudyPeriod,
  StudyPlan,
} from "./models";

export type IdFactory = (prefix: string) => string;

export const defaultIdFactory: IdFactory = (prefix) => {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi) {
    throw new Error("Die Plattform stellt keine kryptografisch sicheren UUIDs bereit.");
  }
  const randomUuid = cryptoApi.randomUUID?.() ?? uuidFromRandomValues(cryptoApi);
  return `${prefix}_${randomUuid}`;
};

export interface CreateSemesterOptions {
  readonly kind?: SemesterKind;
  readonly title?: string;
  readonly countsAsSubjectSemester?: boolean;
  readonly subjectSemesterNumber?: number;
  readonly studyStart: StudyPeriod;
  readonly visualIndex: number;
  readonly idFactory?: IdFactory;
}

export function createSemester(options: CreateSemesterOptions): Semester {
  const kind = options.kind ?? "REGULAR";
  const idFactory = options.idFactory ?? defaultIdFactory;
  if (!Number.isInteger(options.visualIndex) || options.visualIndex < 0) {
    throw new RangeError("Der Semesterindex darf nicht negativ sein.");
  }

  if (kind === "REGULAR") {
    const number = options.subjectSemesterNumber ?? options.visualIndex + 1;
    return {
      id: idFactory("semester"),
      kind,
      title:
        options.title?.trim() ||
        defaultRegularSemesterTitle(number, periodAtOffset(options.studyStart, options.visualIndex)),
      subjectSemesterNumber: number,
      countsAsSubjectSemester: true,
      modules: [],
    };
  }

  return {
    id: idFactory("semester"),
    kind,
    title: options.title?.trim() || defaultSpecialSemesterTitle(kind),
    subjectSemesterNumber: null,
    countsAsSubjectSemester: options.countsAsSubjectSemester ?? false,
    modules: [],
  };
}

export interface CreateStudyPlanOptions {
  readonly name?: string;
  readonly programme?: ProgrammeV3 | null;
  readonly programmeSelection?: ProgrammeSelection | null;
  readonly studyStart?: StudyPeriod;
  readonly semesterCount?: number;
  readonly now?: Date;
  readonly idFactory?: IdFactory;
}

export function createStudyPlan(options: CreateStudyPlanOptions = {}): StudyPlan {
  const idFactory = options.idFactory ?? defaultIdFactory;
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) {
    throw new TypeError("Der Erstellungszeitpunkt des Plans ist ungültig.");
  }

  const name = options.name?.trim() || "Mein Studienplan";
  const studyStart = options.studyStart ?? inferCurrentStudyPeriod(now);
  const programme = options.programme ?? null;
  const programmeSelection =
    options.programmeSelection ?? defaultProgrammeSelection(programme);
  const requestedCount =
    options.semesterCount ??
    programme?.degree.initialSemesters ??
    programme?.degree.semesters ??
    6;
  if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 100) {
    throw new RangeError("Ein neuer Plan benötigt zwischen 1 und 100 Semestern.");
  }

  const semesters = Array.from({ length: requestedCount }, (_, visualIndex) =>
    createSemester({
      studyStart,
      visualIndex,
      subjectSemesterNumber: visualIndex + 1,
      idFactory,
    }),
  );
  const timestamp = now.toISOString();
  return {
    schemaVersion: 1,
    id: idFactory("plan"),
    name,
    programme: programmeSelection,
    studyStart,
    semesters,
    customModules: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function defaultProgrammeSelection(programme: ProgrammeV3 | null): ProgrammeSelection | null {
  if (!programme || programme.kind !== "MONO_PROGRAM") {
    return null;
  }
  return {
    mode: "SINGLE",
    programmeId: programme.id,
    revision: programme.revision,
  };
}

export interface CreatePlannedModuleOptions {
  readonly assignedAreaId?: string | null;
  readonly assignmentMode?: PlannedModule["assignmentMode"];
  readonly color?: string | null;
  readonly idFactory?: IdFactory;
}

export function createPlannedModule(
  module: CourseModule,
  options: CreatePlannedModuleOptions = {},
): PlannedModule {
  validateCourseModule(module);
  const idFactory = options.idFactory ?? defaultIdFactory;
  return {
    id: idFactory("planned-module"),
    module,
    assignedAreaId: options.assignedAreaId !== undefined ? options.assignedAreaId : module.defaultAreaId,
    assignmentMode: options.assignmentMode ?? "AUTOMATIC",
    examAttempts: [],
    effectiveAttemptId: null,
    excludedFromGradeAverage: false,
    color: options.color ?? null,
  };
}

export interface CreateExamAttemptOptions {
  readonly type?: ExamAttemptType;
  readonly examDate?: string | null;
  readonly gradeMode?: GradeMode;
  readonly numericGrade?: number | null;
  readonly passStatus?: PassStatus;
  readonly note?: string;
  readonly idFactory?: IdFactory;
}

export function createExamAttempt(options: CreateExamAttemptOptions = {}): ExamAttempt {
  const idFactory = options.idFactory ?? defaultIdFactory;
  const gradeMode = options.gradeMode ?? "NUMERIC";
  const numericGrade = options.numericGrade ?? null;
  if (numericGrade !== null && (!Number.isFinite(numericGrade) || numericGrade < 1 || numericGrade > 5)) {
    throw new RangeError("Eine numerische Note muss zwischen 1,0 und 5,0 liegen.");
  }

  return {
    id: idFactory("exam"),
    type: options.type ?? "FIRST",
    examDate: normalizeExamDate(options.examDate ?? null),
    gradeMode,
    numericGrade: gradeMode === "NUMERIC" ? numericGrade : null,
    passStatus: gradeMode === "PASS_FAIL" ? options.passStatus ?? "NOT_SET" : "NOT_SET",
    note: options.note?.trim() ?? "",
    checklist: [],
  };
}

/**
 * Recomputes regular semester numbers after insert, move, delete or kind change.
 * Special semesters consume a calendar term and may optionally increment the
 * following subject-semester number. Titles keep their prior wording unless
 * they match the default used before the edit.
 */
export function renumberSemesters(
  semesters: readonly Semester[],
  studyStart: StudyPeriod,
  previousPlan: Pick<StudyPlan, "semesters" | "studyStart">,
): readonly Semester[] {
  const previousPositions = new Map(
    previousPlan.semesters.map((semester, index) => [semester.id, { semester, index }]),
  );
  let nextSubjectSemester = 1;
  return semesters.map((semester, visualIndex) => {
    const previousPosition = previousPositions.get(semester.id);
    const previousSemester = previousPosition?.semester ?? semester;
    const previousNumber = previousSemester.subjectSemesterNumber;
    const previousDefaultTitle = previousSemester.kind === "REGULAR" && previousNumber !== null
      ? defaultRegularSemesterTitle(
          previousNumber,
          periodAtOffset(
            previousPosition ? previousPlan.studyStart : studyStart,
            previousPosition?.index ?? visualIndex,
          ),
        )
      : defaultSpecialSemesterTitle(previousSemester.kind);
    const usesLegacyDefaultTitle =
      previousSemester.kind === "REGULAR" &&
      previousNumber !== null &&
      semester.title === previousSemester.title &&
      semester.title === `${previousNumber}. Semester`;
    const usesDefaultTitle = semester.title === previousDefaultTitle || usesLegacyDefaultTitle;

    if (semester.kind === "REGULAR") {
      const number = nextSubjectSemester;
      nextSubjectSemester += 1;
      return {
        ...semester,
        title: usesDefaultTitle
          ? defaultRegularSemesterTitle(number, periodAtOffset(studyStart, visualIndex))
          : semester.title,
        subjectSemesterNumber: number,
        countsAsSubjectSemester: true,
      };
    }

    if (semester.countsAsSubjectSemester) {
      nextSubjectSemester += 1;
    }
    return {
      ...semester,
      title: usesDefaultTitle ? defaultSpecialSemesterTitle(semester.kind) : semester.title,
      subjectSemesterNumber: null,
    };
  });
}

export function programmeModuleToCourseModule(
  programme: ProgrammeV3,
  module: ProgrammeModuleV3,
  profile: ProgrammeProfileKey = "OPTION_B_NEU",
): CourseModule {
  if (!module.code.trim() || !module.name.trim()) {
    throw new TypeError("Modulcode und Modulname dürfen nicht leer sein.");
  }
  if (!Number.isFinite(module.credits) || module.credits <= 0) {
    throw new RangeError(`Ungültige Credits für ${module.code}.`);
  }

  const areas = programme.programProfiles?.[profile]?.areas ?? programme.areas;
  const resolveArea = (reference: string | undefined): string | null => {
    if (!reference?.trim()) return null;
    const normalized = normalizeText(reference);
    const match = areas.find(
      (area) => normalizeText(area.id) === normalized || normalizeText(area.name) === normalized,
    );
    return match?.id ?? reference.trim();
  };
  const assignment = module.profileAssignments?.[profile];
  const eligibleReferences = assignment?.eligibleAreas ?? module.eligibleAreas ?? [module.category];
  const equivalence = programme.moduleEquivalences?.find((group) =>
    group.codes.some((code) => normalizeText(code) === normalizeText(module.code)),
  );
  const recommendedFromPlans = programme.recommendedPlans
    ?.flatMap((plan) =>
      plan.semesters.flatMap((codes, index) =>
        codes.some((code) => normalizeText(code) === normalizeText(module.code)) ? [index + 1] : [],
      ),
    ) ?? [];

  const courseModule: CourseModule = {
    id: module.id?.trim() || `${programme.id}:${module.code.trim()}`,
    moduleVersion: module.moduleVersion,
    catalogueYears: module.catalogueYears,
    sourceUrl: module.sourceUrl,
    sourcePage: module.sourcePage,
    programmeNames: [programme.name],
    canonicalId: module.canonicalId ?? equivalence?.canonicalId,
    code: module.code.trim(),
    equivalentCodes: uniqueStrings([
      ...(module.equivalentCodes ?? []),
      ...(equivalence?.codes ?? []),
    ]).filter((code) => normalizeText(code) !== normalizeText(module.code)),
    name: module.name.trim(),
    credits: module.credits,
    sws: module.sws ?? 0,
    description: module.description?.trim() ?? "",
    offered: module.offered?.trim() || "Nicht angegeben",
    category: module.category.trim(),
    programmeId: programme.id,
    gradeMode: module.grading ?? "NUMERIC",
    edition: module.edition ?? "CURRENT",
    source: module.source?.trim() ?? "",
    catalogueStatus: module.catalogueStatus,
    keywords: uniqueStrings(module.keywords ?? []),
    eligibleAreaIds: uniqueStrings(
      eligibleReferences.map((reference) => resolveArea(reference) ?? reference),
    ),
    defaultAreaId: module.catalogueStatus === "UNVERIFIED" ? null : resolveArea(assignment?.defaultArea ?? module.category),
    recommendedSemesters: uniqueNumbers([
      ...(module.recommendedSemesters ?? []),
      ...recommendedFromPlans,
    ]),
    validFrom: module.validFrom ?? null,
    validUntil: module.validUntil ?? null,
  };
  validateCourseModule(courseModule);
  return courseModule;
}

export function validateCourseModule(module: CourseModule): void {
  if (!module.id.trim() || !module.code.trim() || !module.name.trim()) {
    throw new TypeError("Modul-ID, Modulcode und Modulname dürfen nicht leer sein.");
  }
  if (!Number.isFinite(module.credits) || module.credits < 0 || module.credits > 1000) {
    throw new RangeError("Modulcredits müssen zwischen 0 und 1000 liegen.");
  }
  if (!Number.isFinite(module.sws) || module.sws < 0 || module.sws > 120) {
    throw new RangeError("SWS dürfen nicht negativ sein.");
  }
}

function normalizeExamDate(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new TypeError("Ein Prüfungsdatum muss das Format JJJJ-MM-TT verwenden.");
  }
  const [year, month, day] = trimmed.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 0));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new TypeError("Das Prüfungsdatum existiert nicht.");
  }
  return trimmed;
}

function uuidFromRandomValues(cryptoApi: Crypto): string {
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase("de-DE");
}

function uniqueStrings(values: readonly string[]): readonly string[] {
  const result = new Map<string, string>();
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed) result.set(normalizeText(trimmed), trimmed);
  }
  return [...result.values()];
}

function uniqueNumbers(values: readonly number[]): readonly number[] {
  return [...new Set(values.filter((value) => Number.isInteger(value) && value > 0))].sort(
    (left, right) => left - right,
  );
}
