/**
 * Pure domain types shared by the UI, persistence and Tauri boundary.
 *
 * Personal plan data is intentionally separate from immutable programme data.
 * A planned module keeps a snapshot, so an updated catalogue cannot silently
 * alter credits, grades or names in an existing plan.
 */

export type ISODateString = string;
export type ISODateTimeString = string;

export type StudySeason = "WINTER" | "SUMMER";

export interface StudyPeriod {
  readonly season: StudySeason;
  /** Calendar year in which this term starts (WiSe 2025/26 => 2025). */
  readonly year: number;
}

export type DegreeLevel =
  | "BACHELOR"
  | "MASTER"
  | "STATE_EXAM"
  | "CERTIFICATE"
  | "LEGACY";

export interface DegreeMetadata {
  readonly id?: string;
  readonly level: DegreeLevel;
  readonly credits: number;
  readonly semesters: number;
  readonly initialSemesters?: number;
}

export type ProgrammeKind =
  | "MONO_PROGRAM"
  | "TWO_SUBJECT_BASE"
  | "SUBJECT"
  | "PROFILE"
  | "EXTRA";

export type ProgrammeOrigin =
  | "BUILT_IN"
  | "BUNDLED"
  | "USER"
  | "LEGACY"
  | "UNSPECIFIED";

export type ProgrammeProfileKey = "OPTION_A_UEBERGANG" | "OPTION_B_NEU";

export type ModuleEdition = "CURRENT" | "COMMON" | "LEGACY" | "CUSTOM";
export type GradeMode = "NUMERIC" | "PASS_FAIL";
export type PassStatus = "NOT_SET" | "PASSED" | "FAILED";
export type ExamAttemptType =
  | "FIRST"
  | "SECOND"
  | "REPEAT"
  | "IMPROVEMENT";

export interface ExamChecklistItem {
  readonly id: string;
  readonly text: string;
  readonly completed: boolean;
}

export interface ExamAttempt {
  readonly id: string;
  readonly type: ExamAttemptType;
  readonly examDate: ISODateString | null;
  readonly gradeMode: GradeMode;
  readonly numericGrade: number | null;
  readonly passStatus: PassStatus;
  readonly note: string;
  readonly checklist: readonly ExamChecklistItem[];
}

export interface CourseModule {
  readonly moduleVersion?: number;
  readonly catalogueYears?: readonly number[];
  readonly sourceUrl?: string;
  readonly sourcePage?: number;
  readonly programmeNames?: readonly string[];
  readonly faculty?: string;
  readonly requiresRecognition?: boolean;
  readonly gradeModeStatus?: "CONFIRMED" | "UNKNOWN" | "MIXED";
  readonly swsStatus?: "KNOWN" | "UNKNOWN";
  readonly id: string;
  /** Stable identity shared by renamed/re-coded versions, if known. */
  readonly canonicalId?: string;
  readonly code: string;
  readonly equivalentCodes: readonly string[];
  readonly name: string;
  readonly credits: number;
  readonly sws: number;
  readonly description: string;
  /** Human-readable catalogue value, parsed defensively by offering rules. */
  readonly offered: string;
  readonly category: string;
  readonly programmeId: string;
  readonly gradeMode: GradeMode;
  readonly edition: ModuleEdition;
  readonly source: string;
  readonly catalogueStatus?: "FACTS_CHECKED" | "UNVERIFIED" | "HISTORIC";
  readonly keywords: readonly string[];
  readonly eligibleAreaIds: readonly string[];
  readonly defaultAreaId: string | null;
  readonly recommendedSemesters: readonly number[];
  readonly validFrom?: StudyPeriod | null;
  readonly validUntil?: StudyPeriod | null;
}

export interface PlannedModule {
  readonly recognitionStatus?: "PENDING" | "CONFIRMED";
  readonly id: string;
  readonly module: CourseModule;
  readonly assignedAreaId: string | null;
  readonly assignmentMode: "AUTOMATIC" | "MANUAL";
  readonly examAttempts: readonly ExamAttempt[];
  readonly effectiveAttemptId: string | null;
  readonly excludedFromGradeAverage: boolean;
  readonly color: string | null;
}

export type SemesterKind =
  | "REGULAR"
  | "LEAVE"
  | "ILLNESS"
  | "ABROAD"
  | "CUSTOM";

export interface Semester {
  readonly id: string;
  readonly kind: SemesterKind;
  readonly title: string;
  readonly subjectSemesterNumber: number | null;
  readonly countsAsSubjectSemester: boolean;
  readonly modules: readonly PlannedModule[];
}

export interface SingleProgrammeSelection {
  readonly mode: "SINGLE";
  readonly programmeId: string;
  readonly revision?: string;
  readonly variantId?: string;
  readonly focusId?: string;
}

export type ProfessionalisationMode =
  | "TEACHING"
  | "SUBJECT_SPECIFIC"
  | "CAREER_ORIENTED"
  | "STUDIUM_GENERALE"
  | "NOT_DECIDED";

export interface TwoSubjectProgrammeSelection {
  readonly mode: "TWO_SUBJECT";
  readonly baseProgrammeId: string;
  readonly subjectAId: string;
  readonly subjectBId: string;
  readonly subjectAFocusId?: string;
  readonly subjectBFocusId?: string;
  readonly professionalisationMode: ProfessionalisationMode;
  readonly professionalProfileId?: string;
  readonly thesisSubjectId?: string;
  readonly displayName: string;
}

export type ProgrammeSelection =
  | SingleProgrammeSelection
  | TwoSubjectProgrammeSelection;

export interface StudyPlan {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly programme: ProgrammeSelection | null;
  readonly studyStart: StudyPeriod;
  readonly semesters: readonly Semester[];
  readonly customModules: readonly CourseModule[];
  readonly createdAt: ISODateTimeString;
  readonly updatedAt: ISODateTimeString;
}

// ---------------------------------------------------------------------------
// Programme V3 exchange model
// ---------------------------------------------------------------------------

export interface ProgrammeSourceV3 {
  readonly title: string;
  readonly url?: string;
  readonly date?: string;
  readonly pages?: string;
}

export interface AreaDefinitionV3 {
  readonly coverageRules?: readonly { readonly groups: readonly { readonly name: string; readonly codes: readonly string[] }[]; readonly minGroups: number; readonly minCredits: number }[];
  readonly creditLimits?: readonly { readonly name: string; readonly selectors: readonly string[]; readonly excludeSelectors?: readonly string[]; readonly maxCredits: number }[];
  readonly id: string;
  readonly name: string;
  readonly minCredits?: number;
  readonly maxCredits?: number;
  readonly priority?: number;
  readonly description?: string;
  readonly selectors?: readonly string[];
  /** Each inner array is an alternative group: at least one code is required. */
  readonly requiredGroups?: readonly (readonly string[])[];
  readonly moduleCountRules?: readonly {
    readonly codes: readonly string[];
    readonly minCount: number;
    readonly maxCount?: number;
  }[];
}

export interface ProgrammeProfileV3 {
  readonly creditPools?: readonly CreditPoolDefinition[];
  readonly name: string;
  readonly description?: string;
  readonly checkpoints?: readonly string[];
  readonly areas: readonly AreaDefinitionV3[];
}

export interface ProfileAssignmentV3 {
  readonly defaultArea: string;
  readonly eligibleAreas: readonly string[];
}

export interface ProgrammeModuleV3 {
  readonly moduleVersion?: number;
  readonly catalogueYears?: readonly number[];
  readonly sourceUrl?: string;
  readonly sourcePage?: number;
  readonly id?: string;
  readonly canonicalId?: string;
  readonly code: string;
  readonly equivalentCodes?: readonly string[];
  readonly name: string;
  readonly credits: number;
  readonly sws?: number;
  readonly offered?: string;
  readonly category: string;
  readonly eligibleAreas?: readonly string[];
  readonly profileAssignments?: Readonly<
    Record<ProgrammeProfileKey, ProfileAssignmentV3>
  >;
  readonly grading?: GradeMode;
  readonly edition?: ModuleEdition;
  readonly color?: string;
  readonly description?: string;
  readonly source?: string;
  readonly catalogueStatus?: "FACTS_CHECKED" | "UNVERIFIED" | "HISTORIC";
  readonly keywords?: readonly string[];
  readonly recommendedSemesters?: readonly number[];
  readonly validFrom?: StudyPeriod;
  readonly validUntil?: StudyPeriod;
}

export interface ProgrammeVariantV3 {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly validFrom?: StudyPeriod;
  readonly validUntil?: StudyPeriod;
}

export interface ProgrammeFocusV3 {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly incompatibleSubjects?: readonly string[];
  /** Active focus replaces these base-area ids or names instead of adding both. */
  readonly replacesAreas?: readonly string[];
  readonly areas?: readonly AreaDefinitionV3[];
  readonly areasByVariant?: Partial<Readonly<Record<ProgrammeProfileKey, readonly AreaDefinitionV3[]>>>;
  readonly creditPoolsByVariant?: Partial<Readonly<Record<ProgrammeProfileKey, readonly CreditPoolDefinition[]>>>;
  readonly requiredProfessionalisationMode?: ProfessionalisationMode;
  readonly excludedProfessionalisationModes?: readonly ProfessionalisationMode[];
}

export interface ProfessionalProfileV3 {
  readonly id: string;
  readonly name: string;
  readonly mode: ProfessionalisationMode;
  readonly provider?: string;
  readonly minCredits?: number;
  readonly maxCredits?: number;
  readonly description?: string;
  readonly incompatibleSubjects?: readonly string[];
  readonly areas?: readonly AreaDefinitionV3[];
}

export interface RecommendedPlanV3 {
  readonly id: string;
  readonly name: string;
  readonly startTerm: StudySeason;
  readonly semesters: readonly (readonly string[])[];
  readonly variantId?: ProgrammeProfileKey;
  readonly validFrom?: StudyPeriod;
  readonly sourceUrl?: string;
  readonly sourcePage?: number;
}

export interface ModuleEquivalenceGroupV3 {
  readonly canonicalId: string;
  readonly codes: readonly string[];
}

export interface ProgrammeV3 {
  readonly schemaVersion: 3;
  readonly id: string;
  readonly revision?: string;
  readonly kind: ProgrammeKind;
  readonly origin: ProgrammeOrigin;
  readonly name: string;
  readonly description?: string;
  readonly moduleCatalog?: string;
  readonly degree: DegreeMetadata;
  readonly startOptions?: readonly StudySeason[];
  readonly sources?: readonly ProgrammeSourceV3[];
  readonly recommendedPlans?: readonly RecommendedPlanV3[];
  readonly areas: readonly AreaDefinitionV3[];
  readonly programProfiles?: Readonly<
    Record<ProgrammeProfileKey, ProgrammeProfileV3>
  >;
  readonly modules: readonly ProgrammeModuleV3[];
  readonly variants?: readonly ProgrammeVariantV3[];
  readonly focuses?: readonly ProgrammeFocusV3[];
  readonly professionalProfiles?: readonly ProfessionalProfileV3[];
  readonly incompatibleWith?: readonly string[];
  readonly thesisEligible?: boolean;
  readonly teaching?: boolean;
  readonly requiredProfessionalisationMode?: ProfessionalisationMode;
  readonly allowedTeachingPartners?: readonly string[];
  readonly teachingDidactics?: { readonly code: string; readonly credits: number; readonly integrated: boolean };
  readonly creditTransfers?: readonly { readonly code: string; readonly credits: number; readonly fromAreaIds: readonly string[]; readonly toAreaId: string }[];
  readonly subjectCredits?: number;
  readonly moduleEquivalences?: readonly ModuleEquivalenceGroupV3[];
  readonly creditPools?: readonly CreditPoolDefinition[];
  readonly regulationNotes?: readonly string[];
  readonly regulationIssues?: readonly string[];
}

export interface CreditPoolDefinition {
  readonly id: string;
  readonly name: string;
  readonly areaIds: readonly string[];
  readonly minCredits: number;
  readonly maxCredits: number;
}
