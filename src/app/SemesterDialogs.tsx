import { useEffect, useRef, useState } from "react";
import type { Semester, SemesterKind } from "../domain/models";
import { Button, Modal } from "../ui";
import { CheckIcon, TrashIcon, WarningIcon } from "../ui/icons";

const kindLabels: Record<SemesterKind, string> = {
  REGULAR: "Reguläres Semester",
  LEAVE: "Urlaubssemester",
  ILLNESS: "Krankheitssemester",
  ABROAD: "Auslandssemester",
  CUSTOM: "Individueller Abschnitt",
};

export function EditSemesterDialog({ semester, onClose, onSave }: { semester: Semester | null; onClose: () => void; onSave: (semester: Semester) => void }) {
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<SemesterKind>("REGULAR");
  const [counts, setCounts] = useState(false);
  useEffect(() => { if (semester) { setTitle(semester.title); setKind(semester.kind); setCounts(semester.countsAsSubjectSemester); } }, [semester]);
  const submit = () => { if (!semester || !title.trim()) return; onSave({ ...semester, title: title.trim(), kind, countsAsSubjectSemester: kind === "REGULAR" ? true : counts, subjectSemesterNumber: kind === "REGULAR" ? semester.subjectSemesterNumber ?? 1 : null }); onClose(); };
  return <Modal initialFocusRef={titleInput} description="Sondersemester können wahlweise bei der Fachsemesterzählung berücksichtigt werden." footer={<><Button onClick={onClose} variant="ghost">Abbrechen</Button><Button disabled={!title.trim()} onClick={submit} startIcon={<CheckIcon />} variant="primary">Speichern</Button></>} onClose={onClose} open={Boolean(semester)} title="Semester bearbeiten"><div className="form-grid"><div className="form-field form-field--wide"><label htmlFor="semester-title">Bezeichnung</label><input ref={titleInput} id="semester-title" maxLength={300} onChange={(event) => setTitle(event.currentTarget.value)} value={title} /></div><div className="form-field form-field--wide"><label htmlFor="semester-kind">Art</label><select id="semester-kind" onChange={(event) => setKind(event.currentTarget.value as SemesterKind)} value={kind}>{Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>{kind !== "REGULAR" ? <label className="toggle-row form-field--wide"><input checked={counts} onChange={(event) => setCounts(event.currentTarget.checked)} type="checkbox" /><span><strong>Bei Fachsemesterzählung berücksichtigen</strong><small>Das folgende reguläre Semester erhält eine entsprechend höhere Nummer.</small></span></label> : null}</div></Modal>;
}

export function DeleteSemesterDialog({ semester, alternatives, onClose, onDelete }: { semester: Semester | null; alternatives: readonly Semester[]; onClose: () => void; onDelete: (targetId?: string) => void }) {
  const [mode, setMode] = useState<"MOVE" | "DELETE">("MOVE");
  const [target, setTarget] = useState("");
  useEffect(() => {
    if (!semester) return;
    setMode(semester.modules.length ? "MOVE" : "DELETE");
    setTarget("");
  }, [semester]);
  const targetId = alternatives.some((item) => item.id === target) ? target : alternatives[0]?.id ?? "";
  const submit = () => {
    if (!semester || (mode === "MOVE" && !targetId)) return;
    onDelete(mode === "MOVE" ? targetId : undefined);
    onClose();
  };
  return <Modal description={semester ? `${semester.title} enthält ${semester.modules.length} Module.` : undefined} footer={<><Button onClick={onClose} variant="ghost">Abbrechen</Button><Button disabled={mode === "MOVE" && !targetId} onClick={submit} startIcon={<TrashIcon />} variant="danger">Semester löschen</Button></>} onClose={onClose} open={Boolean(semester)} title="Semester wirklich löschen?"><div className="warning-callout"><WarningIcon /><p>Diese Aktion lässt sich über Rückgängig wiederherstellen, solange der Plan geöffnet bleibt.</p></div>{semester?.modules.length ? <fieldset className="choice-cards"><legend>Was soll mit den Modulen geschehen?</legend><label className={`choice-card ${mode === "MOVE" ? "is-selected" : ""}`}><input checked={mode === "MOVE"} name="delete-semester-mode" onChange={() => setMode("MOVE")} type="radio" /><span><strong>Module verschieben</strong><small>Alle Module bleiben erhalten.</small></span></label>{mode === "MOVE" ? <div className="form-field choice-card__nested"><label htmlFor="move-semester-target">Zielsemester</label><select id="move-semester-target" onChange={(event) => setTarget(event.currentTarget.value)} value={targetId}>{alternatives.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></div> : null}<label className={`choice-card choice-card--danger ${mode === "DELETE" ? "is-selected" : ""}`}><input checked={mode === "DELETE"} name="delete-semester-mode" onChange={() => setMode("DELETE")} type="radio" /><span><strong>Module ebenfalls löschen</strong><small>{semester.modules.length} Einplanungen und deren Prüfungsdaten werden entfernt.</small></span></label></fieldset> : <p>Das Semester ist leer und kann sicher entfernt werden.</p>}</Modal>;
}

export function ConfirmDialog({ open, title, description, confirmLabel, danger = false, onClose, onConfirm }: { open: boolean; title: string; description: string; confirmLabel: string; danger?: boolean; onClose: () => void; onConfirm: () => void }) {
  return <Modal footer={<><Button onClick={onClose} variant="ghost">Abbrechen</Button><Button onClick={() => { onConfirm(); onClose(); }} startIcon={danger ? <TrashIcon /> : <CheckIcon />} variant={danger ? "danger" : "primary"}>{confirmLabel}</Button></>} onClose={onClose} open={open} size="small" title={title}><div className={danger ? "warning-callout" : "info-callout"}>{danger ? <WarningIcon /> : <CheckIcon />}<p>{description}</p></div></Modal>;
}
