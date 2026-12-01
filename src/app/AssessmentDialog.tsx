import { useEffect, useMemo, useRef, useState } from "react";
import { createExamAttempt } from "../domain/factories";
import {
  effectiveExamAttempt,
  examResultState,
  hasExamResult,
  isValidNumericGrade,
  parseNumericGradeInput,
} from "../domain/grades";
import type { ExamAttempt, ExamChecklistItem, ExamAttemptType, PlannedModule } from "../domain/models";
import { Button, IconButton, Modal, ProgressBar, StatusBadge } from "../ui";
import { CalendarIcon, CheckIcon, PlusIcon, TrashIcon } from "../ui/icons";
import { cloneSerializable, createLocalId } from "../utils/platform";
import { examCalendarDate } from "./exam-dates";
import "./assessment.css";

interface AssessmentDialogProps {
  readonly module: PlannedModule | null;
  readonly initialAttemptId?: string;
  readonly onClose: () => void;
  readonly onSave: (module: PlannedModule) => void;
}

const attemptLabels: Record<ExamAttemptType, string> = {
  FIRST: "1. Versuch",
  SECOND: "2. Versuch",
  REPEAT: "Wiederholung",
  IMPROVEMENT: "Verbesserung",
};

type AttemptUpdater = (recipe: (attempt: ExamAttempt) => ExamAttempt) => void;

const MAX_ATTEMPTS = 50;
const MAX_CHECKLIST_ITEMS = 200;
const MAX_CHECKLIST_TEXT = 1_000;

/**
 * React only guarantees `currentTarget` while the event handler is running.
 * Capture the value before the recipe enters a deferred state updater.
 */
export function updateAttemptFromValue(
  event: { readonly currentTarget: { readonly value: string } },
  enqueue: AttemptUpdater,
  recipe: (attempt: ExamAttempt, value: string) => ExamAttempt,
): void {
  const value = event.currentTarget.value;
  enqueue((attempt) => recipe(attempt, value));
}

export function updateAttemptFromChecked(
  event: { readonly currentTarget: { readonly checked: boolean } },
  enqueue: AttemptUpdater,
  recipe: (attempt: ExamAttempt, checked: boolean) => ExamAttempt,
): void {
  const checked = event.currentTarget.checked;
  enqueue((attempt) => recipe(attempt, checked));
}

function hasAttemptContent(attempt: ExamAttempt): boolean {
  return Boolean(
    hasExamResult(attempt) ||
      attempt.examDate ||
      attempt.note.trim() ||
      attempt.checklist.length,
  );
}

function formatGradeInput(grade: number | null): string {
  if (grade === null || !Number.isFinite(grade)) return "";
  const value = Number.isInteger(grade) ? grade.toFixed(1) : String(grade);
  return value.replace(".", ",");
}

function attemptSummary(attempt: ExamAttempt): string {
  if (attempt.gradeMode === "NUMERIC" && isValidNumericGrade(attempt.numericGrade)) {
    return `Note ${formatGradeInput(attempt.numericGrade)}`;
  }
  if (attempt.passStatus === "PASSED") return "Bestanden";
  if (attempt.passStatus === "FAILED") return "Nicht bestanden";
  if (attempt.examDate) {
    const date = examCalendarDate(attempt.examDate);
    if (date) return new Intl.DateTimeFormat("de-DE").format(date);
  }
  return "Ergebnis noch offen";
}

export function finalizeAssessmentDraft(
  draft: PlannedModule,
  transientAttemptId: string | null,
): PlannedModule {
  const examAttempts = draft.examAttempts.filter(
    (attempt) => attempt.id !== transientAttemptId || hasAttemptContent(attempt),
  );
  let effectiveAttemptId = draft.effectiveAttemptId;
  if (
    effectiveAttemptId &&
    !examAttempts.some(
      (attempt) => attempt.id === effectiveAttemptId && hasExamResult(attempt),
    )
  ) {
    effectiveAttemptId = null;
  }
  if (!effectiveAttemptId) {
    const result = [...examAttempts].reverse().find(hasExamResult);
    effectiveAttemptId = result?.id ?? null;
  }
  return { ...draft, examAttempts, effectiveAttemptId };
}

export function AssessmentDialog({ module, initialAttemptId, onClose, onSave }: AssessmentDialogProps) {
  const [draft, setDraft] = useState<PlannedModule | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transientAttemptId, setTransientAttemptId] = useState<string | null>(null);
  const [gradeInputs, setGradeInputs] = useState<Record<string, string>>({});
  const [newTask, setNewTask] = useState("");
  const gradeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!module) {
      setDraft(null);
      setSelectedId(null);
      setTransientAttemptId(null);
      setGradeInputs({});
      setNewTask("");
      return;
    }

    const copy = cloneSerializable(module);
    const firstDraftAttempt = copy.examAttempts.length
      ? null
      : createExamAttempt({ gradeMode: copy.module.gradeMode });
    const examAttempts = firstDraftAttempt
      ? [firstDraftAttempt]
      : [...copy.examAttempts];
    const nextDraft = {
      ...copy,
      examAttempts,
      effectiveAttemptId: finalizeAssessmentDraft(copy, null).effectiveAttemptId,
    };
    const requestedAttempt = examAttempts.find((attempt) => attempt.id === initialAttemptId);
    setDraft(nextDraft);
    setSelectedId(requestedAttempt?.id ?? nextDraft.effectiveAttemptId ?? examAttempts[examAttempts.length - 1]?.id ?? null);
    setTransientAttemptId(firstDraftAttempt?.id ?? null);
    setGradeInputs(
      Object.fromEntries(
        examAttempts.map((attempt) => [attempt.id, formatGradeInput(attempt.numericGrade)]),
      ),
    );
    setNewTask("");
  }, [initialAttemptId, module]);
  useEffect(() => { setNewTask(""); }, [selectedId]);

  const selected = draft?.examAttempts.find((attempt) => attempt.id === selectedId) ?? null;
  const completed = selected?.checklist.filter((item) => item.completed).length ?? 0;
  const selectedGradeInput = selected
    ? (gradeInputs[selected.id] ?? formatGradeInput(selected.numericGrade))
    : "";
  const selectedGradeInvalid = Boolean(
    selected?.gradeMode === "NUMERIC" &&
      selectedGradeInput.trim() &&
      !isValidNumericGrade(parseNumericGradeInput(selectedGradeInput)),
  );
  const invalidGrade = Boolean(
    draft?.examAttempts.some((attempt) => {
      if (attempt.gradeMode !== "NUMERIC") return false;
      const input = gradeInputs[attempt.id] ?? formatGradeInput(attempt.numericGrade);
      return Boolean(input.trim()) && !isValidNumericGrade(parseNumericGradeInput(input));
    }),
  );
  const maxAttemptsReached = (draft?.examAttempts.length ?? 0) >= MAX_ATTEMPTS;
  const maxChecklistReached = (selected?.checklist.length ?? 0) >= MAX_CHECKLIST_ITEMS;
  const invalidChecklist = Boolean(draft?.examAttempts.some((attempt) =>
    attempt.checklist.some((item) => !item.text.trim()),
  ));

  const updateAttempt = (recipe: (attempt: ExamAttempt) => ExamAttempt) => {
    if (!selectedId) return;
    setDraft((current) => current ? {
      ...current,
      examAttempts: current.examAttempts.map((attempt) => attempt.id === selectedId ? recipe(attempt) : attempt),
    } : current);
  };

  const updateResult = (recipe: (attempt: ExamAttempt) => ExamAttempt) => {
    if (!selectedId) return;
    setDraft((current) => {
      if (!current) return current;
      const existing = current.examAttempts.find((attempt) => attempt.id === selectedId);
      if (!existing) return current;
      const updatedSelected = recipe(existing);
      const examAttempts = current.examAttempts.map((attempt) =>
        attempt.id === selectedId ? updatedSelected : attempt,
      );
      let effectiveAttemptId = current.effectiveAttemptId;
      if (hasExamResult(updatedSelected)) {
        const previouslyRecorded = module?.examAttempts.some((attempt) => attempt.id === selectedId && hasExamResult(attempt));
        if (!effectiveAttemptId || (!previouslyRecorded && !hasExamResult(existing))) {
          effectiveAttemptId = selectedId;
        }
      } else if (effectiveAttemptId === selectedId) {
        effectiveAttemptId = null;
      }
      return { ...current, examAttempts, effectiveAttemptId };
    });
  };

  const changeNumericGrade = (value: string) => {
    if (!selectedId) return;
    setGradeInputs((current) => ({ ...current, [selectedId]: value }));
    const numericGrade = parseNumericGradeInput(value);
    updateResult((attempt) => ({
      ...attempt,
      numericGrade,
      passStatus: "NOT_SET",
    }));
  };

  const changeGradeMode = (gradeMode: ExamAttempt["gradeMode"]) => {
    if (!selectedId) return;
    setGradeInputs((current) => ({ ...current, [selectedId]: "" }));
    updateResult((attempt) => ({
      ...attempt,
      gradeMode,
      numericGrade: null,
      passStatus: "NOT_SET",
    }));
  };

  const addAttempt = () => {
    if (!draft || maxAttemptsReached) return;
    const transientAttempt = transientAttemptId
      ? draft.examAttempts.find((attempt) => attempt.id === transientAttemptId)
      : null;
    if (transientAttempt && !hasAttemptContent(transientAttempt)) {
      setSelectedId(transientAttempt.id);
      return;
    }
    const hasPassedAttempt = draft.examAttempts.some(
      (attempt) => examResultState(attempt) === "PASSED",
    );
    const attempt = createExamAttempt({
      type:
        draft.examAttempts.length === 0
          ? "FIRST"
          : hasPassedAttempt
            ? "IMPROVEMENT"
            : draft.examAttempts.length === 1
              ? "SECOND"
              : "REPEAT",
      gradeMode: draft.module.gradeMode,
    });
    setDraft({ ...draft, examAttempts: [...draft.examAttempts, attempt] });
    setSelectedId(attempt.id);
    setGradeInputs((current) => ({ ...current, [attempt.id]: "" }));
  };

  const removeAttempt = (id: string) => {
    if (!draft) return;
    const next = draft.examAttempts.filter((attempt) => attempt.id !== id);
    const fallbackEffectiveId = [...next].reverse().find(hasExamResult)?.id ?? null;
    const effectiveAttemptId = draft.effectiveAttemptId === id
      ? fallbackEffectiveId
      : draft.effectiveAttemptId;
    setDraft({
      ...draft,
      examAttempts: next,
      effectiveAttemptId,
    });
    if (transientAttemptId === id) setTransientAttemptId(null);
    setGradeInputs((current) => {
      const nextInputs = { ...current };
      delete nextInputs[id];
      return nextInputs;
    });
    setSelectedId(effectiveAttemptId ?? next[next.length - 1]?.id ?? null);
  };

  const addTask = () => {
    const text = newTask.trim();
    if (!text || maxChecklistReached) return;
    const item: ExamChecklistItem = {
      id: createLocalId("checklist"),
      text,
      completed: false,
    };
    updateAttempt((attempt) => ({ ...attempt, checklist: [...attempt.checklist, item] }));
    setNewTask("");
  };

  const save = () => {
    if (!draft || invalidGrade || invalidChecklist) return;
    onSave(finalizeAssessmentDraft(draft, transientAttemptId));
    onClose();
  };

  const overall = useMemo(() => {
    if (!draft) return null;
    const effective = effectiveExamAttempt(draft);
    if (!effective) return { label: "Ergebnis offen", tone: "neutral" as const };
    const state = examResultState(effective);
    return {
      label: state === "PASSED" ? "Bestanden" : state === "FAILED" ? "Nicht bestanden" : "Ergebnis offen",
      tone: state === "PASSED" ? "success" as const : state === "FAILED" ? "danger" as const : "neutral" as const,
    };
  }, [draft]);

  return (
    <Modal
      initialFocusRef={gradeRef}
      description={draft ? `${draft.module.code} · ${draft.module.name}` : undefined}
      footer={<>{invalidChecklist ? <p className="form-error" role="status">Ergänze oder lösche leere Vorbereitungsaufgaben.</p> : invalidGrade && !selectedGradeInvalid ? <p className="form-error" role="status">Prüfe die Note in den anderen Versuchen.</p> : null}<Button onClick={onClose} variant="ghost">Abbrechen</Button><Button disabled={invalidGrade || invalidChecklist || !draft} onClick={save} startIcon={<CheckIcon />} variant="primary">Speichern</Button></>}
      onClose={onClose}
      open={Boolean(module && draft)}
      size="large"
      title="Note und Prüfung"
    >
      {draft ? (
        <div className="assessment-layout">
          <aside className="attempt-sidebar">
            <div className="attempt-sidebar__summary"><span>Modulstatus</span>{overall ? <StatusBadge tone={overall.tone}>{overall.label}</StatusBadge> : null}</div>
            <div aria-label="Prüfungsversuche" className="attempt-tabs" role="group">
              {draft.examAttempts.map((attempt, index) => (
                <button aria-pressed={selectedId === attempt.id} className={selectedId === attempt.id ? "is-active" : ""} key={attempt.id} onClick={() => setSelectedId(attempt.id)} type="button">
                  <span className="attempt-number">{index + 1}</span><span><strong>{attemptLabels[attempt.type]}</strong><small>{attemptSummary(attempt)}</small></span>{draft.effectiveAttemptId === attempt.id ? <CheckIcon /> : null}
                </button>
              ))}
            </div>
            <Button disabled={maxAttemptsReached} onClick={addAttempt} startIcon={<PlusIcon />} variant="secondary">Weiteren Versuch</Button>
            {maxAttemptsReached ? <small>Pro Modul sind bis zu {MAX_ATTEMPTS} Versuche möglich.</small> : null}
          </aside>

          <section className="attempt-editor">
            {selected ? (
              <>
                <header className="attempt-editor__header"><div><p className="eyebrow">{attemptLabels[selected.type]}</p><h3>Ergebnis eintragen</h3></div><IconButton icon={<TrashIcon />} label="Versuch löschen" onClick={() => removeAttempt(selected.id)} variant="danger" /></header>

                <section className="assessment-result-card" aria-labelledby="assessment-result-title">
                  <div className="assessment-result-card__intro"><div><h4 id="assessment-result-title">{selected.gradeMode === "NUMERIC" ? "Welche Note hast du erhalten?" : "Wie ist das Ergebnis?"}</h4><p>Du kannst das Ergebnis direkt speichern. Ein Prüfungsdatum ist nicht erforderlich.</p></div>{hasExamResult(selected) ? <StatusBadge tone={examResultState(selected) === "PASSED" ? "success" : "danger"}>{examResultState(selected) === "PASSED" ? "Bestanden" : "Nicht bestanden"}</StatusBadge> : <StatusBadge tone="neutral">Noch offen</StatusBadge>}</div>
                  {selected.gradeMode === "NUMERIC" ? (
                    <div className="form-field assessment-grade-field"><label htmlFor="numeric-grade">Note</label><input ref={gradeRef} aria-describedby="numeric-grade-help" aria-invalid={selectedGradeInvalid} autoComplete="off" id="numeric-grade" inputMode="decimal" maxLength={8} onChange={(event) => changeNumericGrade(event.currentTarget.value)} placeholder="z. B. 1,7" type="text" value={selectedGradeInput} /><p className={selectedGradeInvalid ? "form-error" : "field-help"} id="numeric-grade-help">{selectedGradeInvalid ? "Die Note muss eine Zahl zwischen 1,0 und 5,0 sein." : "Zulässig sind Werte von 1,0 bis 5,0; Komma und Punkt funktionieren."}</p></div>
                  ) : (
                    <div className="form-field assessment-grade-field"><label htmlFor="pass-status">Ergebnis</label><select id="pass-status" onChange={(event) => { const value = event.currentTarget.value as ExamAttempt["passStatus"]; updateResult((attempt) => ({ ...attempt, passStatus: value, numericGrade: null })); }} value={selected.passStatus}><option value="NOT_SET">Noch offen</option><option value="PASSED">Bestanden</option><option value="FAILED">Nicht bestanden</option></select></div>
                  )}
                  <div className="assessment-effective"><CheckIcon /><div><strong>Wirksames Ergebnis</strong><small>{hasExamResult(selected) ? draft.effectiveAttemptId === selected.id ? "Dieses Ergebnis wird für Credits und Planungsschnitt verwendet." : "Ein anderes Ergebnis wird momentan verwendet." : "Trage zuerst ein Ergebnis ein."}</small></div>{hasExamResult(selected) && draft.effectiveAttemptId !== selected.id ? <Button onClick={() => setDraft((current) => current ? { ...current, effectiveAttemptId: selected.id } : current)} size="small" variant="secondary">Dieses Ergebnis werten</Button> : hasExamResult(selected) ? <StatusBadge tone="success">Wird gewertet</StatusBadge> : null}</div>
                </section>

                <details className="assessment-details" key={selected.id}>
                  <summary><span><strong>Termin und weitere Details</strong><small>Optional: Datum, Versuchsart, Notiz und Vorbereitung</small></span></summary>
                  <div className="assessment-details__content">
                    <div className="form-grid">
                      <div className="form-field"><label htmlFor="attempt-type">Art des Versuchs</label><select id="attempt-type" onChange={(event) => updateAttemptFromValue(event, updateAttempt, (attempt, value) => ({ ...attempt, type: value as ExamAttemptType }))} value={selected.type}>{Object.entries(attemptLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                      <div className="form-field"><label htmlFor="exam-date">Prüfungsdatum <span className="optional-label">optional</span></label><input id="exam-date" onChange={(event) => updateAttemptFromValue(event, updateAttempt, (attempt, value) => ({ ...attempt, examDate: value || null }))} type="date" value={selected.examDate ?? ""} /></div>
                      <div className="form-field form-field--wide"><label htmlFor="grade-mode">Bewertungsart</label><select id="grade-mode" onChange={(event) => changeGradeMode(event.currentTarget.value as ExamAttempt["gradeMode"])} value={selected.gradeMode}><option value="NUMERIC">Numerische Note</option><option value="PASS_FAIL">Bestanden / Nicht bestanden</option></select></div>
                    </div>
                    <div className="form-field"><label htmlFor="attempt-note">Notiz <span className="optional-label">optional</span></label><textarea id="attempt-note" maxLength={32000} onChange={(event) => updateAttemptFromValue(event, updateAttempt, (attempt, value) => ({ ...attempt, note: value }))} placeholder="Prüfungsform, Raum oder persönliche Hinweise" rows={3} value={selected.note} /></div>
                    <section className="checklist-editor">
                      <header><div><h4>Vorbereitung</h4><p>Deine persönliche Checkliste für diesen Versuch</p></div>{selected.checklist.length ? <span>{completed} / {selected.checklist.length}</span> : null}</header>
                      {selected.checklist.length ? <ProgressBar label="Vorbereitungsfortschritt" max={selected.checklist.length} showValue={false} tone={completed === selected.checklist.length ? "success" : "accent"} value={completed} /> : null}
                      <ul>{selected.checklist.map((item) => <li key={item.id}>
                        <input aria-label={`${item.text || "Aufgabe"} erledigt`} checked={item.completed} onChange={(event) => updateAttemptFromChecked(event, updateAttempt, (attempt, checked) => ({ ...attempt, checklist: attempt.checklist.map((current) => current.id === item.id ? { ...current, completed: checked } : current) }))} type="checkbox" />
                        <input aria-invalid={!item.text.trim()} aria-label="Aufgabe" maxLength={MAX_CHECKLIST_TEXT} onChange={(event) => updateAttemptFromValue(event, updateAttempt, (attempt, value) => ({ ...attempt, checklist: attempt.checklist.map((current) => current.id === item.id ? { ...current, text: value } : current) }))} type="text" value={item.text} />
                        <IconButton icon={<TrashIcon />} label="Aufgabe löschen" onClick={() => updateAttempt((attempt) => ({ ...attempt, checklist: attempt.checklist.filter((current) => current.id !== item.id) }))} size="small" />
                      </li>)}</ul>
                      <div className="checklist-add"><input aria-label="Neue Vorbereitungsaufgabe" disabled={maxChecklistReached} maxLength={MAX_CHECKLIST_TEXT} onChange={(event) => setNewTask(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addTask(); } }} placeholder="Neue Aufgabe hinzufügen" value={newTask} /><Button disabled={maxChecklistReached || !newTask.trim()} onClick={addTask} size="small" startIcon={<PlusIcon />} variant="secondary">Hinzufügen</Button></div>
                      {maxChecklistReached ? <p className="field-help">Pro Versuch sind bis zu {MAX_CHECKLIST_ITEMS} Aufgaben möglich.</p> : null}
                    </section>
                  </div>
                </details>
              </>
            ) : <div className="assessment-empty"><CalendarIcon /><h3>Noch kein Ergebnis</h3><p>Lege einen Versuch an und trage direkt eine Note oder „Bestanden“ ein. Ein Termin bleibt optional.</p><Button onClick={addAttempt} startIcon={<PlusIcon />} variant="primary">Versuch anlegen</Button></div>}
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
