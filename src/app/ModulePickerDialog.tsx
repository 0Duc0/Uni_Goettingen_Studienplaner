import { useEffect, useState } from "react";
import type { CourseModule, ProgrammeV3, StudyPlan } from "../domain/models";
import { Button, Modal } from "../ui";
import { ModuleBrowser } from "./ModuleBrowser";

export function ModulePickerDialog({ open, plan, programme, modules, semesterId, initialAreaId, onClose, onAdd }: {
  open: boolean; plan: StudyPlan; programme: ProgrammeV3 | null; modules: readonly CourseModule[]; semesterId: string;
  initialAreaId?: string; onClose: () => void; onAdd: (module: CourseModule, semesterId: string) => void;
}) {
  const [target, setTarget] = useState(semesterId);
  useEffect(() => { if (open) setTarget(plan.semesters.some((semester) => semester.id === semesterId) ? semesterId : plan.semesters[0]?.id ?? ""); }, [open, semesterId, plan.id]);
  return <Modal className="module-picker-dialog" description="Finde ein Modul und wähle bei Bedarf die passende Fassung aus dem amtlichen Handbuch." footer={<div className="module-picker-target"><label htmlFor="picker-semester">Einplanen in<select id="picker-semester" value={target} onChange={(event) => setTarget(event.currentTarget.value)}>{plan.semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.title}</option>)}</select></label><Button onClick={onClose} variant="secondary">Fertig</Button></div>} onClose={onClose} open={open} size="large" title="Modul auswählen">
    <ModuleBrowser customModules={plan.customModules} initialAreaId={initialAreaId} modules={modules} onAddModule={(module) => { if (target) onAdd(module, target); }} plan={plan} programme={programme} />
  </Modal>;
}

export interface ModuleAddRequest { readonly module: CourseModule; readonly areaId?: string }
export function AddModuleDialog({ request, plan, programme, onClose, onAdd }: {
  request: ModuleAddRequest | null; plan: StudyPlan | null; programme: ProgrammeV3 | null; onClose: () => void;
  onAdd: (module: CourseModule, semesterId: string, areaId?: string | null) => boolean;
}) {
  const [semesterId, setSemesterId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    setSaveError(null);
    if (!request || !plan) return;
    setSemesterId(plan.semesters.find((semester) => semester.modules.length === 0)?.id ?? plan.semesters[0]?.id ?? "");
    setAreaId(request.areaId ?? request.module.defaultAreaId ?? "");
  }, [request, plan?.id]);
  const module = request?.module;
  const hasSemesters = Boolean(plan?.semesters.length);
  const submit = () => {
    if (!module || !semesterId || !hasSemesters) return;
    setSaveError(null);
    try {
      if (onAdd(module, semesterId, areaId || null)) onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Das Modul konnte nicht eingeplant werden.");
    }
  };
  return <Modal description={module ? `${module.code} · ${module.credits} C${module.moduleVersion ? ` · Modulversion ${module.moduleVersion}` : ""}` : undefined} footer={<><Button onClick={onClose} variant="ghost">{hasSemesters ? "Abbrechen" : "Schließen"}</Button>{hasSemesters ? <Button disabled={!semesterId || !module} onClick={submit} variant="primary">Modul einplanen</Button> : null}</>} onClose={onClose} open={Boolean(module && plan)} title={module?.name ?? "Modul einplanen"}>
    {hasSemesters ? <div className="form-grid"><div className="form-field"><label htmlFor="add-module-semester">Semester</label><select id="add-module-semester" value={semesterId} onChange={(event) => setSemesterId(event.currentTarget.value)}>{plan?.semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.title}</option>)}</select></div><div className="form-field"><label htmlFor="add-module-area">Studienbereich</label><select id="add-module-area" value={areaId} onChange={(event) => setAreaId(event.currentTarget.value)}><option value="">Später zuordnen</option>{programme?.areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select></div></div> : <p>Lege im Semesterplan zuerst ein Semester an.</p>}
    {saveError ? <p className="form-error" role="alert">{saveError}</p> : null}
    {module?.requiresRecognition || module?.catalogueStatus === "UNVERIFIED" ? <p className="field-help">Die Fassung wird mit ihren ursprünglichen Credits gespeichert. Bestätige eine gegebenenfalls genehmigte Anrechnung später in den Moduldetails.</p> : null}
  </Modal>;
}
