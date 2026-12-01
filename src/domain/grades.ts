import { uniquePlannedModules } from "./duplicates";
import { effectiveExamAttempt, examResultState, isValidNumericGrade } from "./exam-results";
import type { PlannedModule, ProgrammeV3 } from "./models";

export { effectiveExamAttempt, examResultState, hasExamResult, isValidNumericGrade, type ExamResultState } from "./exam-results";

export interface GradeSummary {
  readonly average: number | null;
  readonly gradedCredits: number;
  readonly passedCredits: number;
  readonly failedCredits: number;
  readonly openCredits: number;
  readonly weightedGradeSum: number;
}

export function isModulePassed(module: PlannedModule): boolean {
  const attempt = effectiveExamAttempt(module);
  return attempt !== null && examResultState(attempt) === "PASSED";
}

export function isModuleFailed(module: PlannedModule): boolean {
  const attempt = effectiveExamAttempt(module);
  return attempt !== null && examResultState(attempt) === "FAILED";
}

export function calculateGradeSummary(
  modules: readonly PlannedModule[],
  programme?: Pick<ProgrammeV3, "moduleEquivalences"> | null,
): GradeSummary {
  let weightedGradeSum = 0;
  let gradedCredits = 0;
  let passedCredits = 0;
  let failedCredits = 0;
  let openCredits = 0;

  for (const module of uniquePlannedModules(modules, programme)) {
    const credits = module.module.credits;
    const attempt = effectiveExamAttempt(module);
    const result = attempt ? examResultState(attempt) : "OPEN";
    if (result === "OPEN") {
      openCredits += credits;
      continue;
    }
    if (result === "FAILED") {
      failedCredits += credits;
      continue;
    }

    passedCredits += credits;
    if (
      !module.excludedFromGradeAverage &&
      attempt?.gradeMode === "NUMERIC" &&
      isValidNumericGrade(attempt.numericGrade) &&
      attempt.numericGrade <= 4
    ) {
      weightedGradeSum += attempt.numericGrade * credits;
      gradedCredits += credits;
    }
  }

  return {
    average: gradedCredits > 0 ? round(weightedGradeSum / gradedCredits, 2) : null,
    gradedCredits,
    passedCredits,
    failedCredits,
    openCredits,
    weightedGradeSum: round(weightedGradeSum, 4),
  };
}

export function projectedAverage(
  currentAverage: number,
  currentCredits: number,
  addedGrade: number,
  addedCredits: number,
): number {
  if (!Number.isFinite(currentAverage) || !isValidNumericGrade(addedGrade)) {
    throw new RangeError("Für die Hochrechnung werden gültige Noten benötigt.");
  }
  if (!Number.isFinite(currentCredits) || currentCredits < 0) {
    throw new RangeError("Vorhandene Credits dürfen nicht negativ sein.");
  }
  if (!Number.isFinite(addedCredits) || addedCredits <= 0) {
    throw new RangeError("Hinzugefügte Credits müssen größer als null sein.");
  }
  return round(
    (currentAverage * currentCredits + addedGrade * addedCredits) /
      (currentCredits + addedCredits),
    2,
  );
}

export function requiredAverageForTarget(
  currentAverage: number,
  currentCredits: number,
  targetAverage: number,
  remainingCredits: number,
): number {
  if (
    !Number.isFinite(currentAverage) ||
    !Number.isFinite(targetAverage) ||
    !Number.isFinite(currentCredits) ||
    currentCredits < 0 ||
    !Number.isFinite(remainingCredits) ||
    remainingCredits <= 0
  ) {
    throw new RangeError("Die Werte für die Zielnotenberechnung sind ungültig.");
  }
  return round(
    (targetAverage * (currentCredits + remainingCredits) - currentAverage * currentCredits) /
      remainingCredits,
    2,
  );
}

/**
 * Parses the user-facing German or international decimal notation without
 * accepting JavaScript-only number formats such as hex or exponent syntax.
 * Range validation deliberately remains separate so the UI can distinguish an
 * empty field from a syntactically valid, but out-of-range grade.
 */
export function parseNumericGradeInput(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d*)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
