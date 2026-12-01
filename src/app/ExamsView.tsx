import { useMemo, useState } from "react";
import { calculateGradeSummary, examResultState, isValidNumericGrade, projectedAverage, requiredAverageForTarget } from "../domain/grades";
import type { ExamAttempt, PlannedModule, ProgrammeV3, StudyPlan } from "../domain/models";
import { Button, EmptyState, ProgressBar, StatusBadge } from "../ui";
import { CalendarIcon, CheckIcon, ClockIcon, EditIcon, PlusIcon } from "../ui/icons";
import { daysUntilExam, examCalendarDate } from "./exam-dates";
import "./assessment.css";

interface ExamsViewProps {
  readonly plan: StudyPlan;
  readonly programme?: ProgrammeV3 | null;
  readonly onEdit: (module: PlannedModule, attemptId?: string) => void;
}

type ExamFilter = "UPCOMING" | "ALL" | "RESULTS";

interface ExamEntry {
  readonly module: PlannedModule;
  readonly attempt: ExamAttempt;
  readonly date: Date | null;
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(date);
}

function relativeDate(days: number): string {
  if (days === 0) return "heute";
  if (days === 1) return "morgen";
  if (days === -1) return "gestern";
  return days > 0 ? `in ${days} Tagen` : `vor ${Math.abs(days)} Tagen`;
}

function resultLabel(attempt: ExamAttempt): string {
  const state = examResultState(attempt);
  if (state === "OPEN") return "Ergebnis offen";
  if (attempt.gradeMode === "NUMERIC" && attempt.numericGrade !== null) {
    return `Note ${attempt.numericGrade.toFixed(1).replace(".", ",")}`;
  }
  return state === "PASSED" ? "Bestanden" : "Nicht bestanden";
}

export function ExamsView({ plan, programme, onEdit }: ExamsViewProps) {
  const modules = useMemo(() => plan.semesters.flatMap((semester) => semester.modules), [plan.semesters]);
  const [filter, setFilter] = useState<ExamFilter>("ALL");
  const entries: ExamEntry[] = useMemo(
    () => modules.flatMap((module) => module.examAttempts.map((attempt) => ({
      module,
      attempt,
      date: attempt.examDate ? examCalendarDate(attempt.examDate) : null,
    }))),
    [modules],
  );
  const modulesWithoutAttempts = modules.filter((module) => module.examAttempts.length === 0);
  const today = new Date();
  const upcoming = entries.filter(({ attempt, date }) => date && daysUntilExam(date, today) >= 0 && examResultState(attempt) === "OPEN");
  const results = entries.filter(({ attempt }) => examResultState(attempt) !== "OPEN");
  const filtered = [...(filter === "UPCOMING" ? upcoming : filter === "RESULTS" ? results : entries)]
    .sort((left, right) => {
      if (!left.date || !right.date) return Number(Boolean(right.date)) - Number(Boolean(left.date));
      const byDate = left.date.getTime() - right.date.getTime();
      return filter === "RESULTS" ? -byDate : byDate;
    });
  const grade = calculateGradeSummary(modules, programme);

  return (
    <div className="view-scroll exams-view">
      <header className="page-heading"><div><p className="eyebrow">Prüfungen</p><h1>Noten und Prüfungen</h1><p>Trage Ergebnisse direkt ein – ein Prüfungstermin ist optional. Wiederholungen und Verbesserungen bleiben vollständig erhalten.</p></div></header>
      <div className="exam-layout">
        <main className="surface-card exam-list-panel">
          <div className="view-tabs" role="tablist" aria-label="Prüfungsfilter">
            <button aria-selected={filter === "ALL"} className={filter === "ALL" ? "is-active" : ""} onClick={() => setFilter("ALL")} role="tab" type="button">Alle <span>{entries.length}</span></button>
            <button aria-selected={filter === "RESULTS"} className={filter === "RESULTS" ? "is-active" : ""} onClick={() => setFilter("RESULTS")} role="tab" type="button">Ergebnisse <span>{results.length}</span></button>
            <button aria-selected={filter === "UPCOMING"} className={filter === "UPCOMING" ? "is-active" : ""} onClick={() => setFilter("UPCOMING")} role="tab" type="button">Anstehend <span>{upcoming.length}</span></button>
          </div>
          {filtered.length ? (
            <div className="exam-cards">
              {filtered.map(({ module, attempt, date }) => {
                const state = examResultState(attempt);
                const checked = attempt.checklist.filter((item) => item.completed).length;
                const days = date ? daysUntilExam(date, today) : null;
                return <article className="exam-card" key={`${module.id}:${attempt.id}`}>
                  <div className={`exam-card__date ${days !== null && days < 0 ? "is-past" : ""}`}><CalendarIcon /><strong>{date?.getDate() ?? "–"}</strong><span>{date ? new Intl.DateTimeFormat("de-DE", { month: "short" }).format(date) : "offen"}</span></div>
                  <div className="exam-card__content"><div className="exam-card__title"><div><span className="module-code">{module.module.code}</span><h2>{module.module.name}</h2></div><StatusBadge tone={state === "PASSED" ? "success" : state === "FAILED" ? "danger" : date ? "warning" : "neutral"}>{resultLabel(attempt)}</StatusBadge></div><p>{date && days !== null ? `${formatDate(date)} · ${relativeDate(days)}` : state === "OPEN" ? "Termin noch nicht festgelegt" : "Ergebnis ohne Prüfungstermin gespeichert"}</p>{attempt.note ? <p className="exam-note">{attempt.note}</p> : null}{attempt.checklist.length ? <ProgressBar label="Vorbereitung" max={attempt.checklist.length} tone={checked === attempt.checklist.length ? "success" : "accent"} value={checked} valueLabel={`${checked} / ${attempt.checklist.length}`} /> : null}</div>
                  <Button onClick={() => onEdit(module, attempt.id)} startIcon={<EditIcon />} variant="ghost">{state === "OPEN" ? "Bearbeiten" : "Ergebnis bearbeiten"}</Button>
                </article>;
              })}
            </div>
          ) : filter === "ALL" && modulesWithoutAttempts.length ? null : <EmptyState action={modules.length ? <Button onClick={() => onEdit(modules[0]!)} startIcon={<PlusIcon />} variant="primary">Note oder Prüfung eintragen</Button> : undefined} description={modules.length ? filter === "UPCOMING" ? "Aktuell ist kein zukünftiger Prüfungstermin hinterlegt." : "Wähle ein Modul und trage das Ergebnis direkt ein." : "Plane zuerst ein Modul in einem Semester ein."} icon={<CalendarIcon />} title={filter === "UPCOMING" ? "Keine anstehenden Prüfungen" : filter === "RESULTS" ? "Noch keine Ergebnisse" : "Noch keine Prüfungseinträge"} />}
          {filter === "ALL" && modulesWithoutAttempts.length ? <section className="exam-quick-entry"><header><div><h3>Ergebnis eintragen</h3><p>Diese Module haben noch keinen Versuch. Note oder Bestanden-Status genügen; ein Datum kannst du später ergänzen.</p></div><StatusBadge tone="info">{modulesWithoutAttempts.length} offen</StatusBadge></header><div className="exam-quick-entry__list">{modulesWithoutAttempts.map((module) => <div className="exam-quick-entry__item" key={module.id}><div><strong>{module.module.name}</strong><small>{module.module.code} · {module.module.credits} C</small></div><Button onClick={() => onEdit(module)} size="small" startIcon={<PlusIcon />} variant="secondary">Eintragen</Button></div>)}</div></section> : null}
        </main>
        <aside className="exam-sidebar">
          <section className="surface-card grade-summary"><p className="eyebrow">Leistungsstand</p><div className="grade-summary__value"><strong>{grade.average?.toFixed(2).replace(".", ",") ?? "–"}</strong><span>Planungsschnitt</span></div><dl><div><dt>Benotete Credits</dt><dd>{grade.gradedCredits}</dd></div><div><dt>Bestandene Credits</dt><dd>{grade.passedCredits}</dd></div><div><dt>Offene Credits</dt><dd>{grade.openCredits}</dd></div></dl></section>
          <GradeCalculator currentAverage={grade.average} currentCredits={grade.gradedCredits} />
          <section className="surface-card exam-tip"><ClockIcon /><div><h3>Datum noch unbekannt?</h3><p>Kein Problem: Speichere zuerst nur dein Ergebnis. Termin, Notiz und Checkliste sind optionale Details.</p></div></section>
        </aside>
      </div>
    </div>
  );
}

function GradeCalculator({ currentAverage, currentCredits }: { currentAverage: number | null; currentCredits: number }) {
  const [gradeInput, setGradeInput] = useState("1.7");
  const [creditsInput, setCreditsInput] = useState("6");
  const [targetInput, setTargetInput] = useState("2");
  const grade = Number(gradeInput);
  const credits = Number(creditsInput);
  const target = Number(targetInput);
  const validGrade = isValidNumericGrade(grade);
  const validCredits = Number.isFinite(credits) && credits >= 1 && credits <= 60;
  const validTarget = Number.isFinite(target) && target >= 1 && target <= 4;
  const projected = validGrade && validCredits
    ? currentAverage === null ? grade : projectedAverage(currentAverage, currentCredits, grade, credits)
    : null;
  const needed = validTarget && validCredits && currentAverage !== null && currentCredits > 0
    ? requiredAverageForTarget(currentAverage, currentCredits, target, credits)
    : null;

  return <section className="surface-card grade-calculator">
    <header><div><p className="eyebrow">Szenario</p><h3>Notenrechner</h3></div><StatusBadge tone="info">unverbindlich</StatusBadge></header>
    <div className="form-grid form-grid--compact">
      <div className="form-field"><label htmlFor="calc-grade">Nächste Note</label><input aria-invalid={Boolean(gradeInput) && !validGrade} id="calc-grade" max="5" min="1" onChange={(event) => setGradeInput(event.currentTarget.value)} step="0.1" type="number" value={gradeInput} /></div>
      <div className="form-field"><label htmlFor="calc-credits">Credits</label><input aria-invalid={Boolean(creditsInput) && !validCredits} id="calc-credits" max="60" min="1" onChange={(event) => setCreditsInput(event.currentTarget.value)} step="any" type="number" value={creditsInput} /></div>
      <div className="form-field"><label htmlFor="calc-target">Zielschnitt</label><input aria-invalid={Boolean(targetInput) && !validTarget} id="calc-target" max="4" min="1" onChange={(event) => setTargetInput(event.currentTarget.value)} step="0.1" type="number" value={targetInput} /></div>
    </div>
    <div className="calculator-result"><CheckIcon /><div>
      <span>Prognose danach</span>
      <strong>{projected?.toFixed(2).replace(".", ",") ?? "–"}</strong>
      {needed !== null ? <small>{needed < 1 ? "Der Zielschnitt ist mit diesen Credits nicht erreichbar." : needed >= 4 ? "Für den Zielschnitt genügt jede bestandene Note." : `Für den Zielschnitt ${target.toFixed(1).replace(".", ",")} brauchst du ${needed.toFixed(2).replace(".", ",")} oder besser.`}</small> : null}
    </div></div>
  </section>;
}
