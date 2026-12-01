import { useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { ModuleCsvError, parseModuleCsv } from "../domain/module-csv";
import type { CourseModule, GradeMode, ProgrammeV3, StudyPlan } from "../domain/models";
import { Button, Modal } from "../ui";
import { FileTextIcon, PlusIcon, UploadIcon } from "../ui/icons";
import { createLocalId } from "../utils/platform";
import { ModuleBrowser } from "./ModuleBrowser";

interface ModulesViewProps {
  readonly modules: readonly CourseModule[];
  readonly customModules: readonly CourseModule[];
  readonly plan: StudyPlan;
  readonly programme: ProgrammeV3 | null;
  readonly initialAreaId?: string;
  readonly onAddModule: (module: CourseModule) => void;
  readonly onAddCustom: (module: CourseModule) => boolean;
  readonly onAddCustomBatch: (modules: readonly CourseModule[]) => number;
  readonly onDeleteCustom: (moduleId: string) => void;
  readonly onNotice: (message: string, tone?: "info" | "success" | "warning" | "danger") => void;
}

export function ModulesView({ modules, customModules, plan, programme, initialAreaId, onAddModule, onAddCustom, onAddCustomBatch, onDeleteCustom, onNotice }: ModulesViewProps) {
  const [customCatalogueVisit, setCustomCatalogueVisit] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importTarget = useRef<{ planId: string; add: ModulesViewProps["onAddCustomBatch"] } | null>(null);
  useLayoutEffect(() => {
    importTarget.current = { planId: plan.id, add: onAddCustomBatch };
    return () => { importTarget.current = null; };
  }, [onAddCustomBatch, plan.id]);
  const importCsv = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotice("Die CSV-Datei ist größer als 2 MB.", "danger");
      return;
    }
    let data: readonly (readonly string[])[];
    let add: ModulesViewProps["onAddCustomBatch"];
    try {
      const contents = await file.text();
      const target = importTarget.current;
      if (target?.planId !== plan.id) return;
      data = parseModuleCsv(contents);
      add = target.add;
    } catch (error) {
      if (importTarget.current?.planId !== plan.id) return;
      onNotice(error instanceof ModuleCsvError ? error.message : "Die CSV-Datei konnte nicht gelesen werden.", "danger");
      return;
    }
    const candidates: CourseModule[] = [];
    for (const row of data) {
      const credits = Number(row[2]);
      const sws = Number(row[3]);
      const code = row[0]?.trim() ?? "";
      const name = row[1]?.trim() ?? "";
      const description = row[8]?.trim() ?? "";
      const offered = row[4]?.trim() || "Nicht angegeben";
      const category = row[5]?.trim() || "Eigene Module";
      if (!code || code.length > 100 || !name || name.length > 300 || description.length > 32_000 || offered.length > 300 || category.length > 300 || !Number.isFinite(credits) || credits <= 0 || credits > 120 || (Number.isFinite(sws) && (sws < 0 || sws > 120))) continue;
      candidates.push({
        id: createLocalId("custom"),
        code,
        equivalentCodes: [],
        name,
        credits,
        sws: Number.isFinite(sws) && sws >= 0 ? sws : 0,
        description,
        offered,
        category,
        programmeId: "custom",
        gradeMode: row[6]?.trim() === "PASS_FAIL" ? "PASS_FAIL" : "NUMERIC",
        edition: "CUSTOM",
        source: `CSV-Import · ${file.name}`,
        keywords: [],
        eligibleAreaIds: [],
        defaultAreaId: null,
        recommendedSemesters: [],
      });
    }
    const imported = add(candidates);
    if (imported === 0) {
      onNotice(candidates.length ? "Der Plan hat sein Größen- oder Modullimit erreicht." : "In der Datei wurden keine gültigen Module gefunden.", candidates.length ? "danger" : "warning");
      return;
    }
    if (imported < candidates.length) {
      onNotice(`${imported} Module wurden importiert; ${candidates.length - imported} passten nicht mehr in den sicher speicherbaren Plan.`, "warning");
    } else {
      onNotice(`${imported} eigene Module wurden importiert.`, "success");
    }
    setCustomCatalogueVisit((visit) => visit + 1);
  };

  return <div className="module-library-page">
    <header className="page-heading"><div><p className="eyebrow">Modulkatalog</p><h1>Module entdecken</h1><p>Fassungen vergleichen, das gesamte Göttinger Angebot durchsuchen und direkt einplanen.</p></div><div className="page-heading__actions"><input accept=".csv,.txt,text/csv,text/plain" aria-hidden="true" className="sr-only" onChange={importCsv} ref={fileRef} tabIndex={-1} type="file" /><Button onClick={() => fileRef.current?.click()} startIcon={<UploadIcon />} variant="secondary">CSV importieren</Button><Button onClick={() => setCreateOpen(true)} startIcon={<PlusIcon />} variant="primary">Eigenes Modul</Button></div></header>
    <ModuleBrowser key={`catalogue-${customCatalogueVisit}`} customModules={customModules} initialAreaId={customCatalogueVisit ? undefined : initialAreaId} initialScope={customCatalogueVisit ? "CUSTOM" : "PROGRAMME"} modules={modules} onAddModule={onAddModule} onDeleteCustom={onDeleteCustom} plan={plan} programme={programme} />
    {createOpen ? <CustomModuleDialog onClose={() => setCreateOpen(false)} onCreate={(module) => { if (onAddCustom(module)) { setCreateOpen(false); setCustomCatalogueVisit((visit) => visit + 1); } }} /> : null}
  </div>;
}

function CustomModuleDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (module: CourseModule) => void }) {
  const codeInput = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(""); const [name, setName] = useState(""); const [credits, setCredits] = useState(6); const [sws, setSws] = useState(4); const [offered, setOffered] = useState("Jedes Semester"); const [category, setCategory] = useState("Eigene Module"); const [gradeMode, setGradeMode] = useState<GradeMode>("NUMERIC"); const [description, setDescription] = useState("");
  const canSubmit = Boolean(code.trim() && name.trim() && Number.isFinite(credits) && credits > 0 && credits <= 1000 && Number.isFinite(sws) && sws >= 0 && sws <= 120);
  const submit = () => { if (!canSubmit) return; onCreate({ id: createLocalId("custom"), code: code.trim(), equivalentCodes: [], name: name.trim(), credits, sws, description: description.trim(), offered: offered.trim() || "Nicht angegeben", category: category.trim() || "Eigene Module", programmeId: "custom", gradeMode, edition: "CUSTOM", source: "Persönlich erstellt", keywords: [], eligibleAreaIds: [], defaultAreaId: null, recommendedSemesters: [] }); };
  return <Modal initialFocusRef={codeInput} description="Eigene Module bleiben nur in deinen lokalen Plänen und können wie Katalogmodule eingeplant werden." footer={<><Button onClick={onClose} variant="ghost">Abbrechen</Button><Button disabled={!canSubmit} onClick={submit} startIcon={<FileTextIcon />} variant="primary">Modul anlegen</Button></>} onClose={onClose} open title="Eigenes Modul"><div className="form-grid"><div className="form-field"><label htmlFor="custom-code">Modulcode</label><input ref={codeInput} id="custom-code" maxLength={80} onChange={(event) => setCode(event.currentTarget.value)} placeholder="z. B. CUSTOM.01" value={code} /></div><div className="form-field"><label htmlFor="custom-name">Modulname</label><input id="custom-name" maxLength={300} onChange={(event) => setName(event.currentTarget.value)} value={name} /></div><div className="form-field"><label htmlFor="custom-credits">Credits</label><input id="custom-credits" max="1000" min="0.25" step="0.25" onChange={(event) => setCredits(Number(event.currentTarget.value))} type="number" value={credits} /></div><div className="form-field"><label htmlFor="custom-sws">SWS</label><input id="custom-sws" max="120" min="0" onChange={(event) => setSws(Number(event.currentTarget.value))} type="number" value={sws} /></div><div className="form-field"><label htmlFor="custom-offered">Angebot</label><input id="custom-offered" maxLength={200} onChange={(event) => setOffered(event.currentTarget.value)} value={offered} /></div><div className="form-field"><label htmlFor="custom-category">Bereich</label><input id="custom-category" maxLength={200} onChange={(event) => setCategory(event.currentTarget.value)} value={category} /></div><div className="form-field"><label htmlFor="custom-grading">Bewertung</label><select id="custom-grading" onChange={(event) => setGradeMode(event.currentTarget.value as GradeMode)} value={gradeMode}><option value="NUMERIC">Numerische Note</option><option value="PASS_FAIL">Bestanden / Nicht bestanden</option></select></div><div className="form-field form-field--wide"><label htmlFor="custom-description">Beschreibung</label><textarea id="custom-description" maxLength={32000} onChange={(event) => setDescription(event.currentTarget.value)} rows={5} value={description} /></div></div></Modal>;
}
