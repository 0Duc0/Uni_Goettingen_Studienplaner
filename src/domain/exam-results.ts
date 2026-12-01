import type { ExamAttempt, PlannedModule } from "./models";

export type ExamResultState = "OPEN" | "PASSED" | "FAILED";

export function isValidNumericGrade(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value >= 1 && value <= 5;
}

export function examResultState(attempt: ExamAttempt): ExamResultState {
  if (attempt.gradeMode === "NUMERIC") {
    if (!isValidNumericGrade(attempt.numericGrade)) return "OPEN";
    return attempt.numericGrade <= 4 ? "PASSED" : "FAILED";
  }
  if (attempt.passStatus === "PASSED") return "PASSED";
  if (attempt.passStatus === "FAILED") return "FAILED";
  return "OPEN";
}

export function hasExamResult(attempt: ExamAttempt): boolean {
  return examResultState(attempt) !== "OPEN";
}

/** An empty or missing selection in an imported plan falls back to the last result. */
export function effectiveExamAttempt(module: PlannedModule): ExamAttempt | null {
  if (module.effectiveAttemptId) {
    const selected = module.examAttempts.find(
      (attempt) => attempt.id === module.effectiveAttemptId && hasExamResult(attempt),
    );
    if (selected) return selected;
  }

  for (let index = module.examAttempts.length - 1; index >= 0; index -= 1) {
    const attempt = module.examAttempts[index];
    if (hasExamResult(attempt)) return attempt;
  }
  return null;
}
