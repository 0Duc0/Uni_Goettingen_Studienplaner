import type { AppView } from "../services/workspace-preferences";
import { semesterPeriod } from "../domain/academic-terms";
import { calculateGradeSummary, effectiveExamAttempt, hasExamResult, isModulePassed } from "../domain/grades";
import { checkModuleOffering } from "../domain/offering";
import { calculatePlanProgress } from "../domain/progress";
import type { PlannedModule, ProgrammeV3, StudyPlan } from "../domain/models";
import { Button, DualProgressBar, ProgressRing, StatusBadge } from "../ui";
import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  GraduationCapIcon,
  ModulesIcon,
  PlanIcon,
  PlusIcon,
  WarningIcon,
} from "../ui/icons";
import { daysUntilExam, examCalendarDate } from "./exam-dates";
import "./progress-view.css";



interface OverviewViewProps {
  readonly plan: StudyPlan;
  readonly programme: ProgrammeV3 | null;
  readonly onBrowseArea?: (areaId: string) => void;
  readonly onNavigate: (view: AppView) => void;
  readonly onOpenCatalog: () => void;
  readonly onOpenModule?: (plannedModuleId: string) => void;
}

interface DatedExam {
  readonly module: PlannedModule;
  readonly attemptId: string;
  readonly date: Date;
  readonly days: number;
}

function allModules(plan: StudyPlan): PlannedModule[] {
  return plan.semesters.flatMap((semester) => semester.modules);
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export function OverviewView({
  plan,
  programme,
  onBrowseArea,
  onNavigate,
  onOpenCatalog,
  onOpenModule,
}: OverviewViewProps) {
  const modules = allModules(plan);
  const progress = programme ? calculatePlanProgress(plan, programme) : null;
  const grade = progress?.grade ?? calculateGradeSummary(modules);
  const plannedCredits = progress?.plannedCredits ?? modules.reduce((sum, module) => sum + module.module.credits, 0);
  const targetCredits = programme?.degree.credits || 180;
  const creditedPassedCredits = progress?.allocatedPassedCredits ?? grade.passedCredits;
  const progressHeadline = progress
    ? progress.passedCompletionMet
      ? "Alle hinterlegten Planungsanforderungen erfüllt"
      : progress.remainingToPass > 0
        ? `${progress.remainingToPass} Credits bis zum Planungsziel`
        : "Credit-Ziel erreicht – weitere Anforderungen offen"
    : creditedPassedCredits >= targetCredits
      ? "Credit-Ziel erreicht"
      : `${Math.max(0, targetCredits - creditedPassedCredits)} Credits bis zum Ziel`;
  const today = new Date();
  const exams: DatedExam[] = modules
    .flatMap((module) =>
      module.examAttempts.flatMap((attempt) => {
        const date = attempt.examDate && !hasExamResult(attempt) ? examCalendarDate(attempt.examDate) : null;
        if (!date) return [];
        const days = daysUntilExam(date, today);
        return days < 0 ? [] : [{ module, attemptId: attempt.id, date, days }];
      }),
    )
    .sort((left, right) => left.days - right.days);

  const offeringWarnings = plan.semesters.flatMap((semester) => {
    const period = semesterPeriod(plan.studyStart, plan.semesters, semester.id);
    if (!period) return [];
    return semester.modules.flatMap((module) => {
      const result = checkModuleOffering(module.module, period);
      return result.compatible || result.reason === "UNKNOWN" || result.reason === "IRREGULAR"
        ? []
        : [{ module, message: result.message }];
    });
  });
  const unassignedCount = progress?.unassignedModuleIds.length ?? modules.filter((module) => !module.assignedAreaId).length;
  const invalidAssignmentCount = progress?.invalidAssignmentModuleIds.length ?? 0;
  const manualReviewCount = progress?.manualReviewModuleIds.length ?? 0;
  const duplicateCount = progress?.duplicateModuleIds.length ?? 0;
  const reviewCount = progress
    ? new Set([
      ...progress.unassignedModuleIds,
      ...progress.invalidAssignmentModuleIds,
      ...progress.manualReviewModuleIds,
      ...progress.duplicateModuleIds,
    ]).size
    : unassignedCount;
  const failed = modules.filter((module) => {
    const attempt = effectiveExamAttempt(module);
    return attempt?.gradeMode === "NUMERIC"
      ? attempt.numericGrade !== null && attempt.numericGrade > 4
      : attempt?.passStatus === "FAILED";
  });
  const areas = progress?.areas ?? [];

  return (
    <div className="view-scroll overview-view">
      <header className="page-heading page-heading--welcome">
        <div>
          <p className="eyebrow">Dein Studium auf einen Blick</p>
          <h1>Guten Tag</h1>
          <p>{plan.name} ist bereit. Hier siehst du, was als Nächstes wichtig ist.</p>
        </div>
        <Button onClick={onOpenCatalog} startIcon={<PlusIcon />} variant="primary">
          Modul einplanen
        </Button>
      </header>

      <section className="overview-hero surface-card">
        <div className="overview-hero__ring">
          <ProgressRing
            label={progress ? "Bestandene Credits laut Planungsrechnung" : "Bestandene Credits"}
            max={targetCredits}
            size={132}
            tone="success"
            value={creditedPassedCredits}
            valueLabel={<><strong>{creditedPassedCredits}</strong><small>von {targetCredits} C</small></>}
          />
        </div>
        <div className="overview-hero__content">
          <span className="metric-label">Studienfortschritt</span>
          <h2>{progressHeadline}</h2>
          <p>{plannedCredits} Credits sind eingeplant, {grade.passedCredits} davon bestanden.{progress ? ` Nach Bereichsgrenzen zählen in der Planungsrechnung ${progress.allocatedPassedCredits} bestandene Credits.` : ""}{manualReviewCount ? " Ein Teil der Zuordnungen ist vorläufig." : ""}</p>
          <DualProgressBar
            label={progress ? "Anrechenbarer Gesamtfortschritt" : "Gesamtfortschritt"}
            max={targetCredits}
            passedValue={creditedPassedCredits}
            plannedValue={progress?.allocatedPlannedCredits ?? plannedCredits}
          />
          <div className="inline-actions">
            <Button onClick={() => onNavigate("progress")} variant="secondary">Fortschritt öffnen</Button>
            <Button onClick={() => onNavigate("plan")} variant="ghost">Zum Semesterplan</Button>
          </div>
        </div>
        <dl className="overview-metrics">
          <div><dt>Planungsschnitt</dt><dd>{grade.average?.toFixed(2).replace(".", ",") ?? "–"}</dd><small>{grade.gradedCredits} benotete C</small></div>
          <div><dt>Module</dt><dd>{modules.length}</dd><small>{modules.filter(isModulePassed).length} bestanden</small></div>
          <div><dt>Nächste Prüfung</dt><dd>{exams[0] ? (exams[0].days === 0 ? "Heute" : `${exams[0].days} T`) : "–"}</dd><small>{exams[0]?.module.module.code ?? "keine geplant"}</small></div>
        </dl>
      </section>

      <div className="dashboard-grid">
        <section className="surface-card dashboard-panel">
          <header className="panel-heading">
            <div><span className="panel-heading__icon"><CalendarIcon /></span><div><h2>Nächste Prüfungen</h2><p>Deine kommenden Termine</p></div></div>
            <Button onClick={() => onNavigate("exams")} size="small" variant="ghost">Alle anzeigen</Button>
          </header>
          {exams.length ? (
            <ol className="timeline-list">
              {exams.slice(0, 4).map((exam) => {
                const moduleCopy = <><strong>{exam.module.module.name}</strong><span>{exam.module.module.code} · {formatDate(exam.date)}</span></>;
                return <li key={`${exam.module.id}:${exam.attemptId}`}><div className="timeline-date"><strong>{exam.date.getDate()}</strong><span>{new Intl.DateTimeFormat("de-DE", { month: "short" }).format(exam.date)}</span></div><div className="timeline-content">{onOpenModule ? <button className="timeline-module-button" onClick={() => onOpenModule(exam.module.id)} type="button">{moduleCopy}</button> : moduleCopy}</div><StatusBadge icon={<ClockIcon />} tone={exam.days <= 7 ? "warning" : "neutral"}>{exam.days === 0 ? "Heute" : exam.days === 1 ? "Morgen" : `in ${exam.days} Tagen`}</StatusBadge></li>;
              })}
            </ol>
          ) : (
            <div className="compact-empty"><CalendarIcon /><div><strong>Noch keine Prüfungen geplant</strong><p>Lege einen Termin direkt in einem eingeplanten Modul an.</p></div></div>
          )}
        </section>

        <section className="surface-card dashboard-panel">
          <header className="panel-heading"><div><span className="panel-heading__icon"><WarningIcon /></span><div><h2>Aufmerksamkeit</h2><p>Hinweise, die du prüfen solltest</p></div></div></header>
          {offeringWarnings.length || reviewCount || failed.length || progress?.regulationIssues.length ? (
            <ul className="attention-list">
              {progress?.regulationIssues[0] ? <li><WarningIcon /><div><strong>Regelungsfrage offen</strong><p>{progress.regulationIssues[0]}{progress.regulationIssues.length > 1 ? ` · ${progress.regulationIssues.length - 1} weitere` : ""}</p></div></li> : null}
              {offeringWarnings.slice(0, 3).map(({ module, message }) => <li key={`offer-${module.id}`}><WarningIcon /><div><strong>{module.module.name}</strong><p>{module.module.code} · {message}</p></div></li>)}
              {reviewCount ? <li><ModulesIcon /><div><strong>{reviewCount} {reviewCount === 1 ? "Modul" : "Module"} noch zu prüfen</strong><p>{unassignedCount ? `${unassignedCount} ohne Bereich` : ""}{unassignedCount && invalidAssignmentCount ? " · " : ""}{invalidAssignmentCount ? `${invalidAssignmentCount} unzulässig zugeordnet` : ""}{(unassignedCount || invalidAssignmentCount) && manualReviewCount ? " · " : ""}{manualReviewCount ? `${manualReviewCount} Anrechnung offen` : ""}{(unassignedCount || invalidAssignmentCount || manualReviewCount) && duplicateCount ? " · " : ""}{duplicateCount ? `${duplicateCount} mögliche Dubletten` : ""}</p></div></li> : null}
              {failed.length ? <li><ClockIcon /><div><strong>{failed.length} offene Wiederholungen</strong><p>Lege für nicht bestandene Module einen neuen Versuch an.</p></div></li> : null}
            </ul>
          ) : <div className="compact-empty compact-empty--success"><CheckIcon /><div><strong>Alles im grünen Bereich</strong><p>Aktuell gibt es keine dringenden Hinweise.</p></div></div>}
        </section>
      </div>

      {areas.length ? (
        <section className="surface-card area-preview">
          <header className="panel-heading"><div><span className="panel-heading__icon"><GraduationCapIcon /></span><div><h2>Studienbereiche</h2><p>Geplante und bestandene Credits nach Prüfungsordnung</p></div></div><Button onClick={() => onNavigate("progress")} size="small" variant="ghost">Details</Button></header>
          <div className="area-preview__grid">
            {areas.slice(0, 6).map((area) => {
              const target = area.minimumCredits || area.maximumCredits || 1;
              return <div className="area-preview__item" key={area.areaId}><div className="area-preview__item-header">{onBrowseArea ? <button className="area-preview__area-button" onClick={() => onBrowseArea(area.areaId)} type="button">{area.name}</button> : <strong>{area.name}</strong>}<StatusBadge tone={area.remainingPassedCredits === 0 && area.passedRequirementsMet ? "success" : "info"}>{area.remainingPlannedCredits ? `${area.remainingPlannedCredits} C einplanen` : area.remainingPassedCredits ? `${area.remainingPassedCredits} C offen` : "Erfüllt"}</StatusBadge></div><DualProgressBar label={`${area.name}: Fortschritt`} max={target} passedValue={area.creditedPassedCredits} plannedValue={area.creditedPlannedCredits} showValues={false} /></div>;
            })}
          </div>
        </section>
      ) : null}

      {!modules.length ? (
        <section className="getting-started surface-card">
          <div className="getting-started__icon"><PlanIcon /></div><div><p className="eyebrow">Erste Schritte</p><h2>Baue deinen Studienplan auf</h2><p>Wähle ein Modul aus dem Katalog und ordne es einem Semester zu. Du kannst alles später per Drag-and-drop verschieben.</p></div><Button onClick={onOpenCatalog} startIcon={<PlusIcon />} variant="primary">Erstes Modul hinzufügen</Button>
        </section>
      ) : null}
    </div>
  );
}
