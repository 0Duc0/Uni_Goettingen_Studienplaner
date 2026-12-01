import { useEffect, useRef, useState } from "react";
import type { StudyPeriod, StudyPlan } from "../domain/models";
import { Button, Modal } from "../ui";

const MAX_PLAN_NAME_LENGTH = 120;

export function copyPlanName(name: string, existing: readonly string[]): string {
  const names = new Set(existing.map((value) => value.trim().toLocaleLowerCase("de")));
  const characters = [...name.trim()];
  const withSuffix = (suffix: string) => characters.slice(0, MAX_PLAN_NAME_LENGTH - suffix.length).join("").trimEnd() + suffix;
  let result = withSuffix(" (Kopie)");
  let number = 2;
  while (names.has(result.toLocaleLowerCase("de"))) {
    result = withSuffix(` (Kopie ${number})`);
    number += 1;
  }
  return result;
}

export function PlanDetailsDialog({ plan, mode, onClose, onSave }: {
  plan: StudyPlan | null; mode: "rename" | "edit" | null; onClose: () => void;
  onSave: (value: { name: string; studyStart?: StudyPeriod }) => void;
}) {
  const [name, setName] = useState("");
  const [year, setYear] = useState(2026);
  const [season, setSeason] = useState<StudyPeriod["season"]>("WINTER");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (mode && plan) { setName(plan.name); setYear(plan.studyStart.year); setSeason(plan.studyStart.season); } }, [mode, plan?.id]);
  const oldVariant = plan?.programme?.mode === "SINGLE" && plan.programme.variantId === "OPTION_A_UEBERGANG";
  const invalidCohort = mode === "edit" && oldVariant && (year > 2026 || year === 2026 && season === "WINTER");
  const nameTooLong = [...name.trim()].length > MAX_PLAN_NAME_LENGTH;
  const valid = Boolean(name.trim() && !nameTooLong && (mode === "rename" || Number.isInteger(year) && year >= 1900 && year <= 2200 && !invalidCohort));
  const save = () => { if (valid) { onSave({ name: name.trim(), ...(mode === "edit" ? { studyStart: { year, season } } : {}) }); onClose(); } };
  return <Modal initialFocusRef={input} open={Boolean(mode && plan)} onClose={onClose} title={mode === "rename" ? "Studienplan umbenennen" : "Studienplan bearbeiten"} size="small" footer={<><Button variant="ghost" onClick={onClose}>Abbrechen</Button><Button disabled={!valid} onClick={save}>Speichern</Button></>}>
    <form className="plan-details-form" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <div className="form-field">
        <label htmlFor="plan-name">Name des Studienplans</label>
        <input aria-describedby={nameTooLong ? "plan-name-error" : undefined} aria-invalid={nameTooLong} id="plan-name" onChange={(event) => setName(event.currentTarget.value)} ref={input} value={name} />
        {nameTooLong ? <p className="form-error" id="plan-name-error">Der Name darf höchstens {MAX_PLAN_NAME_LENGTH} Zeichen lang sein.</p> : null}
      </div>
      {mode === "edit" ? <><div className="form-grid"><div className="form-field"><label htmlFor="plan-start-season">Studienbeginn</label><select id="plan-start-season" onChange={(event) => setSeason(event.currentTarget.value as StudyPeriod["season"])} value={season}><option value="WINTER">Wintersemester</option><option value="SUMMER">Sommersemester</option></select></div><div className="form-field"><label htmlFor="plan-start-year">Startjahr</label><input id="plan-start-year" type="number" min={1900} max={2200} value={year} onChange={(event) => setYear(Number(event.currentTarget.value))} /></div></div><p className="field-help">Die Semesterbezeichnungen werden angepasst. Deine Module und Ergebnisse bleiben erhalten. Die Studienordnung änderst du separat im Planmenü.</p>{invalidCohort ? <p className="form-error" role="alert">Die gewählte Übergangsordnung gilt nur bei Studienbeginn vor dem Wintersemester 2026/27.</p> : null}</> : null}
    </form>
  </Modal>;
}
