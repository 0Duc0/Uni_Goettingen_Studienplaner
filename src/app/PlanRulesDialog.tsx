import { useEffect, useMemo, useState } from "react";
import { professionalisationOptions } from "../domain/programme-composition";
import type { ProgrammeSelection, ProgrammeV3, StudyPlan } from "../domain/models";
import { Button, Modal } from "../ui";

interface PlanRulesDialogProps {
  readonly open: boolean;
  readonly plan: StudyPlan | null;
  readonly programmes: ReadonlyMap<string, ProgrammeV3>;
  readonly onClose: () => void;
  readonly onSave: (selection: ProgrammeSelection) => void;
}

export function PlanRulesDialog({ open, plan, programmes, onClose, onSave }: PlanRulesDialogProps) {
  const [selection, setSelection] = useState<ProgrammeSelection | null>(null);
  useEffect(() => { if (open) setSelection(plan?.programme ?? null); }, [open, plan?.id, plan?.programme]);
  const subjectA = selection?.mode === "TWO_SUBJECT" ? programmes.get(selection.subjectAId) : undefined;
  const subjectB = selection?.mode === "TWO_SUBJECT" ? programmes.get(selection.subjectBId) : undefined;
  const options = useMemo(() => subjectA && subjectB ? professionalisationOptions(subjectA, subjectB, programmes) : [], [subjectA, subjectB, programmes]);
  const mono = selection?.mode === "SINGLE" ? programmes.get(selection.programmeId) : null;
  const selectedProfile = selection?.mode === "TWO_SUBJECT" ? options.find((entry) => entry.id === selection.professionalProfileId) : undefined;
  const transitionAllowed = Boolean(plan && (plan.studyStart.year < 2026 || (plan.studyStart.year === 2026 && plan.studyStart.season === "SUMMER")));
  const canSave = Boolean(selection && (selection.mode === "SINGLE"
    ? mono && (!mono.variants?.length || mono.variants.some((entry) => entry.id === selection.variantId
      && (entry.id !== "OPTION_A_UEBERGANG" || transitionAllowed)))
      && (!mono.focuses?.length || mono.focuses.some((entry) => entry.id === selection.focusId))
    : selectedProfile && selection.thesisSubjectId
      && (!subjectA?.focuses?.length || subjectA.focuses.some((entry) => entry.id === selection.subjectAFocusId))
      && (!subjectB?.focuses?.length || subjectB.focuses.some((entry) => entry.id === selection.subjectBFocusId))));

  return <Modal description="Passe die Planungsregeln an deinen bereits genehmigten Studienweg an. Ein Wechsel der Prüfungsordnung oder des Lehramtsprofils erfolgt beim Prüfungsamt, nicht durch diese Einstellung." footer={<><Button onClick={onClose} variant="ghost">Abbrechen</Button><Button disabled={!canSave} onClick={() => { if (selection && canSave) onSave(selection); }} variant="primary">Planungsregeln übernehmen</Button></>} onClose={onClose} open={open} title="Studienordnung und Profil">
    {selection?.mode === "SINGLE" && mono?.variants?.length ? <div className="form-field">
      <label htmlFor="edit-variant">Studienordnung</label>
      <select id="edit-variant" onChange={(event) => setSelection({ ...selection, variantId: event.currentTarget.value })} value={selection.variantId ?? ""}>
        <option disabled value="">Bitte festlegen</option>
        {mono.variants.map((entry) => <option key={entry.id} value={entry.id} disabled={entry.id === "OPTION_A_UEBERGANG" && !transitionAllowed}>{entry.name}</option>)}
      </select>
      <p className="field-help">{mono.variants.find((entry) => entry.id === selection.variantId)?.description}</p>
      {transitionAllowed && selection.variantId === "OPTION_B_NEU" ? <p className="field-help">Für frühere Kohorten gilt Option B nach dem beantragten Wechsel beim Prüfungsamt. Welche bisherigen Leistungen übernommen werden, steht in den Wechselbestimmungen.</p> : null}
    </div> : null}
    {selection?.mode === "SINGLE" && mono?.focuses?.length ? <div className="form-field"><label htmlFor="edit-mono-focus">Fachliche Vertiefung</label><select id="edit-mono-focus" onChange={(event) => setSelection({ ...selection, focusId: event.currentTarget.value })} value={selection.focusId ?? ""}><option disabled value="">Bitte festlegen</option>{mono.focuses.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></div> : null}
    {selection?.mode === "TWO_SUBJECT" ? <div className="form-grid">
      {subjectA?.focuses?.length ? <div className="form-field"><label htmlFor="edit-focus-a">Vertiefung · {subjectA.name}</label><select id="edit-focus-a" onChange={(event) => setSelection({ ...selection, subjectAFocusId: event.currentTarget.value })} value={selection.subjectAFocusId ?? ""}>{subjectA.focuses.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></div> : null}
      {subjectB?.focuses?.length ? <div className="form-field"><label htmlFor="edit-focus-b">Vertiefung · {subjectB.name}</label><select id="edit-focus-b" onChange={(event) => setSelection({ ...selection, subjectBFocusId: event.currentTarget.value })} value={selection.subjectBFocusId ?? ""}>{subjectB.focuses.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></div> : null}
      <div className="form-field form-field--wide"><label htmlFor="edit-professional-profile">Professionalisierungsprofil</label><select id="edit-professional-profile" onChange={(event) => { const entry = options.find((option) => option.id === event.currentTarget.value); if (entry) setSelection({ ...selection, professionalisationMode: entry.mode, professionalProfileId: entry.id }); }} value={selection.professionalProfileId ?? ""}><option disabled value="">Bitte festlegen</option>{options.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></div>
      <div className="form-field form-field--wide"><label htmlFor="edit-thesis-subject">Geplantes Fach der Bachelorarbeit</label><select id="edit-thesis-subject" onChange={(event) => setSelection({ ...selection, thesisSubjectId: event.currentTarget.value })} value={selection.thesisSubjectId ?? ""}><option disabled value="">Bitte festlegen</option>{[subjectA, subjectB].filter((subject) => subject?.thesisEligible).map((subject) => <option key={subject!.id} value={subject!.id}>{subject!.name}</option>)}</select></div>
    </div> : null}
    <p className="field-help">Bereits eingeplante Module behalten ihre gespeicherten Credits und Ergebnisse. Prüfe nach einer Änderung die Bereichszuordnung; alte und neue Modulfassungen werden nicht automatisch umgerechnet.</p>
  </Modal>;
}
