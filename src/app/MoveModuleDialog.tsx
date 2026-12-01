import { useId, useRef, useState } from "react";
import type { PlannedModule } from "../domain/models";
import { Button, Modal } from "../ui";

export interface SemesterDestination {
  readonly id: string;
  readonly title: string;
  readonly term: string;
  readonly modules: readonly PlannedModule[];
}

export function MoveModuleDialog({ moduleId, moduleName, semesterId, destinations, onClose, onMove }: {
  readonly moduleId: string;
  readonly moduleName: string;
  readonly semesterId: string;
  readonly destinations: readonly SemesterDestination[];
  readonly onClose: () => void;
  readonly onMove: (targetSemesterId: string, beforeModuleId?: string) => void;
}) {
  const fieldId = useId();
  const selectRef = useRef<HTMLSelectElement>(null);
  const [targetId, setTargetId] = useState("");
  const [beforeModuleId, setBeforeModuleId] = useState("");
  const available = destinations.filter((semester) => semester.id !== semesterId || semester.modules.length > 1);
  const target = available.find((semester) => semester.id === targetId);
  const positions = target?.modules.filter((module) => module.id !== moduleId) ?? [];
  const originalIndex = targetId === semesterId ? target?.modules.findIndex((module) => module.id === moduleId) : undefined;
  const targetIndex = beforeModuleId ? positions.findIndex((module) => module.id === beforeModuleId) : positions.length;
  const valid = Boolean(target && targetIndex >= 0 && targetIndex !== originalIndex);

  return (
    <Modal open onClose={onClose} initialFocusRef={selectRef} size="small" title="Modul verschieben" description={moduleName}
      footer={<><Button onClick={onClose} variant="ghost">Abbrechen</Button><Button disabled={!valid} form={fieldId} type="submit" variant="primary">Verschieben</Button></>}>
      <form className="sp-field move-module-fields" id={fieldId} onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        onMove(targetId, beforeModuleId || undefined);
        onClose();
      }}>
        <label className="sp-field__label" htmlFor={`${fieldId}-destination`}>Zielsemester</label>
        <select className="sp-select" id={`${fieldId}-destination`} ref={selectRef} value={targetId} onChange={(event) => {
          setTargetId(event.currentTarget.value);
          setBeforeModuleId("");
        }}>
          <option value="" disabled>Semester auswählen …</option>
          {available.map((semester) => <option key={semester.id} value={semester.id}>{semester.title} · {semester.term}{semester.id === semesterId ? " (aktuelles Semester)" : ""}</option>)}
        </select>
        {positions.length ? <>
          <label className="sp-field__label" htmlFor={`${fieldId}-position`}>Position</label>
          <select className="sp-select" id={`${fieldId}-position`} value={beforeModuleId} onChange={(event) => setBeforeModuleId(event.currentTarget.value)}>
            <option value="">Am Ende</option>
            {positions.map((entry) => <option key={entry.id} value={entry.id}>Vor {entry.module.name}</option>)}
          </select>
        </> : null}
      </form>
    </Modal>
  );
}
