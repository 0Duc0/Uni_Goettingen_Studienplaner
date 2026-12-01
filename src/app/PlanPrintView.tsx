import { formatStudyPeriod, semesterPeriod } from "../domain/academic-terms";
import {
  effectiveExamAttempt,
  examResultState,
  isModulePassed,
} from "../domain/grades";
import type {
  PlannedModule,
  ProgrammeV3,
  Semester,
  StudyPlan,
} from "../domain/models";
import "./plan-print-view.css";

interface PlanPrintViewProps {
  readonly plan: StudyPlan;
  readonly programme: ProgrammeV3 | null;
}

function semesterTotals(semester: Semester) {
  return semester.modules.reduce(
    (total, module) => ({
      planned: total.planned + module.module.credits,
      passed: total.passed + (isModulePassed(module) ? module.module.credits : 0),
    }),
    { planned: 0, passed: 0 },
  );
}

function resultLabel(module: PlannedModule): string {
  const attempt = effectiveExamAttempt(module);
  if (!attempt) return "Geplant";

  const result = examResultState(attempt);
  if (result === "PASSED") {
    return attempt.gradeMode === "NUMERIC" && attempt.numericGrade !== null
      ? `Bestanden · Note ${attempt.numericGrade.toFixed(1).replace(".", ",")}`
      : "Bestanden";
  }
  if (result === "FAILED") return "Nicht bestanden";
  if (attempt.examDate) {
    const date = new Intl.DateTimeFormat("de-DE").format(
      new Date(`${attempt.examDate}T12:00:00`),
    );
    return `Termin ${date}`;
  }
  return "Ergebnis offen";
}

export function PlanPrintView({ plan, programme }: PlanPrintViewProps) {
  const modules = plan.semesters.flatMap((semester) => semester.modules);
  const plannedCredits = modules.reduce(
    (sum, module) => sum + module.module.credits,
    0,
  );
  const passedCredits = modules
    .filter(isModulePassed)
    .reduce((sum, module) => sum + module.module.credits, 0);
  const printedAt = new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  return (
    <article className="plan-print-view">
      <header className="plan-print-header">
        <div>
          <p className="plan-print-kicker">Studienplan</p>
          <h1>{plan.name}</h1>
          <p>{programme?.name ?? "Individueller Studienplan"}</p>
        </div>
        <dl aria-label="Gesamtsummen">
          <div><dt>Semester</dt><dd>{plan.semesters.length}</dd></div>
          <div><dt>Module</dt><dd>{modules.length}</dd></div>
          <div><dt>Geplant</dt><dd>{plannedCredits} C</dd></div>
          <div><dt>Bestanden</dt><dd>{passedCredits} C</dd></div>
        </dl>
      </header>

      <div className="plan-print-semesters">
        {plan.semesters.map((semester, index) => {
          const period = semesterPeriod(plan.studyStart, plan.semesters, semester.id);
          const totals = semesterTotals(semester);
          const title = semester.title.split("·")[0]?.trim() || `Semester ${index + 1}`;
          return (
            <section className="plan-print-semester" key={semester.id}>
              <header className="plan-print-semester__header">
                <div>
                  <h2>{title}</h2>
                  <p>{period ? formatStudyPeriod(period) : semester.kind}</p>
                </div>
                <p><strong>{totals.planned} C</strong> geplant · <strong>{totals.passed} C</strong> bestanden</p>
              </header>

              {semester.modules.length ? (
                <table aria-label={`Module in ${title}`}>
                  <thead>
                    <tr><th>Modulcode</th><th>Modultitel</th><th>Credits</th><th>Ergebnis</th></tr>
                  </thead>
                  <tbody>
                    {semester.modules.map((module) => (
                      <tr key={module.id}>
                        <td>{module.module.code}</td>
                        <td>{module.module.name}</td>
                        <td>{module.module.credits} C</td>
                        <td>{resultLabel(module)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><th colSpan={2}>Semestersumme</th><td>{totals.planned} C</td><td>{totals.passed} C bestanden</td></tr>
                  </tfoot>
                </table>
              ) : <p className="plan-print-semester__empty">Keine Module eingeplant.</p>}
            </section>
          );
        })}
      </div>

      <footer className="plan-print-footer">
        <span>Stand: {printedAt}</span>
        <span>Planungshilfe – maßgeblich sind Prüfungsordnung und Prüfungsamt.</span>
      </footer>
    </article>
  );
}
