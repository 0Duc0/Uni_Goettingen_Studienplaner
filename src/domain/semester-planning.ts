import { defaultRegularSemesterTitle } from "./academic-terms";
import { effectiveExamAttempt, examResultState, isModulePassed } from "./grades";
import type { PlannedModule, Semester, StudyPeriod, StudyPlan } from "./models";

export interface SemesterMove {
  readonly moduleId: string;
  readonly targetSemesterId: string;
  readonly beforeModuleId?: string;
  readonly sourceSemesterId?: string;
  readonly planId?: string;
}

export function movePlannedModule(plan: StudyPlan, move: SemesterMove): StudyPlan {
  if (move.planId !== undefined && move.planId !== plan.id) return plan;
  const source = plan.semesters.find((semester) => semester.modules.some((module) => module.id === move.moduleId));
  const target = plan.semesters.find((semester) => semester.id === move.targetSemesterId);
  if (!source || !target || (move.sourceSemesterId !== undefined && source.id !== move.sourceSemesterId)) return plan;
  const originalIndex = source.modules.findIndex((module) => module.id === move.moduleId);
  const moving = source.modules[originalIndex];
  const remaining = source.modules.filter((module) => module.id !== move.moduleId);
  const destination = source === target ? [...remaining] : [...target.modules];
  const targetIndex = move.beforeModuleId === undefined
    ? destination.length
    : destination.findIndex((module) => module.id === move.beforeModuleId);
  if (targetIndex < 0 || (source === target && targetIndex === originalIndex)) return plan;
  destination.splice(targetIndex, 0, moving);
  return {
    ...plan,
    semesters: plan.semesters.map((semester) => {
      if (semester === target) return { ...semester, modules: destination };
      if (semester === source) return { ...semester, modules: remaining };
      return semester;
    }),
  };
}

export function semesterTitle(semester: Semester, period: StudyPeriod | null): string {
  const number = semester.subjectSemesterNumber;
  return period && semester.kind === "REGULAR" && number && semester.title === defaultRegularSemesterTitle(number, period)
    ? `${number}. Semester`
    : semester.title;
}

export function semesterTotals(semester: Semester): { planned: number; passed: number } {
  return semester.modules.reduce((total, module) => ({
    planned: total.planned + module.module.credits,
    passed: total.passed + (isModulePassed(module) ? module.module.credits : 0),
  }), { planned: 0, passed: 0 });
}

export function semesterModuleStatus(module: PlannedModule): { label: string; tone: "neutral" | "info" | "success" | "danger" } {
  const attempt = effectiveExamAttempt(module);
  if (attempt) {
    const result = examResultState(attempt);
    if (result === "PASSED") return { label: attempt.gradeMode === "NUMERIC" ? `Bestanden · ${attempt.numericGrade?.toFixed(1).replace(".", ",")}` : "Bestanden", tone: "success" };
    if (result === "FAILED") return { label: "Nicht bestanden", tone: "danger" };
  }
  if (module.examAttempts.some((entry) => entry.examDate)) return { label: "Termin geplant", tone: "info" };
  return module.examAttempts.length
    ? { label: "Ergebnis offen", tone: "info" }
    : { label: "Geplant", tone: "neutral" };
}
