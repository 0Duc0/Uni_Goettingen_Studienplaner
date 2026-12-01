import { useEffect, useMemo, useState, type DragEvent } from "react";
import { formatStudyPeriod, periodAtOffset, semesterPeriod } from "../domain/academic-terms";
import { isModulePassed } from "../domain/grades";
import { checkModuleOffering } from "../domain/offering";
import { semesterModuleStatus as statusFor, semesterTitle, semesterTotals as totals, type SemesterMove } from "../domain/semester-planning";
import type { CourseModule, PlannedModule, ProgrammeV3, Semester, StudyPlan } from "../domain/models";
import type { BoardDensity, PlanLayout } from "../services/workspace-preferences";
import { Button, DualProgressBar, EmptyState, IconButton, Modal, StatusBadge } from "../ui";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, EditIcon, ModulesIcon, MoreIcon, PlusIcon, TrashIcon, WarningIcon } from "../ui/icons";
import { SemesterBoard } from "./SemesterBoard";
import { OfficialSourceLink } from "../ui/OfficialSourceLink";
import { MoveModuleDialog } from "./MoveModuleDialog";
import { ModulePickerDialog } from "./ModulePickerDialog";
import { PlanPrintView } from "./PlanPrintView";
import type { AddModuleResult } from "./usePlanEditor";
import "./planner.css";

const planLayouts = [
  { id: "LIST", label: "Semesterliste" },
  { id: "OVERVIEW", label: "Alle Semester" },
  { id: "BOARD", label: "Semesterboard" },
] as const;

interface PlanViewProps {
  readonly plan: StudyPlan; readonly programme: ProgrammeV3 | null; readonly catalogModules: readonly CourseModule[];
  readonly catalogOpen: boolean; readonly onCatalogOpenChange: (open: boolean) => void;
  readonly initialAreaId?: string; readonly focusedModuleId?: string | null;
  readonly onModuleFocusConsumed?: () => void;
  readonly layout: PlanLayout;
  readonly onLayoutChange: (layout: PlanLayout) => void;
  readonly boardDensity: BoardDensity;
  readonly onBoardDensityChange: (density: BoardDensity) => void;
  readonly onAddModule: (module: CourseModule, semesterId: string) => AddModuleResult;
  readonly onMoveModule: (move: SemesterMove) => void;
  readonly reducedMotion?: boolean;
  readonly onRemoveModule: (plannedId: string) => void;
  readonly onUpdateModule: (plannedId: string, recipe: (module: PlannedModule) => PlannedModule) => void;
  readonly onAddSemester: (afterId: string | null) => void; readonly onEditSemester: (semester: Semester) => void;
  readonly onMoveSemester: (semesterId: string, offset: -1 | 1) => void; readonly onDeleteSemester: (semester: Semester) => void;
  readonly onOpenAssessment: (module: PlannedModule) => void;
  readonly onNotice: (message: string, tone?: "info" | "success" | "warning" | "danger") => void;
}

export function PlanView({ plan, programme, catalogModules, catalogOpen, onCatalogOpenChange, initialAreaId, focusedModuleId, onModuleFocusConsumed, layout, onLayoutChange, boardDensity, onBoardDensityChange, onAddModule, onMoveModule, reducedMotion = false, onRemoveModule, onUpdateModule, onAddSemester, onEditSemester, onMoveSemester, onDeleteSemester, onOpenAssessment, onNotice }: PlanViewProps) {
  const [activeId, setActiveId] = useState(plan.semesters[0]?.id ?? "");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [semesterActionsId, setSemesterActionsId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [moveRequest, setMoveRequest] = useState<{ module: PlannedModule; semesterId: string } | null>(null);
  useEffect(() => { setActiveId(plan.semesters[0]?.id ?? ""); setSelectedId(null); }, [plan.id]);
  useEffect(() => { if (!plan.semesters.some((semester) => semester.id === activeId)) setActiveId(plan.semesters[0]?.id ?? ""); }, [plan.semesters, activeId]);
  useEffect(() => {
    if (!focusedModuleId) return;
    const semester = plan.semesters.find((entry) => entry.modules.some((module) => module.id === focusedModuleId));
    if (semester) {
      setActiveId(semester.id);
      setSelectedId(focusedModuleId);
    }
    onModuleFocusConsumed?.();
  }, [focusedModuleId, plan.semesters, onModuleFocusConsumed]);
  const active = plan.semesters.find((semester) => semester.id === activeId) ?? plan.semesters[0];
  const semesterForActions = plan.semesters.find((semester) => semester.id === semesterActionsId);
  const activeIndex = plan.semesters.findIndex((semester) => semester.id === active?.id);
  const selectedSemester = plan.semesters.find((semester) => semester.modules.some((module) => module.id === selectedId));
  const selected = selectedSemester?.modules.find((module) => module.id === selectedId);
  const areas = programme?.areas ?? [];
  const areaNames = useMemo(() => new Map(areas.map((area) => [area.id, area.name])), [areas]);
  const labelForArea = (module: PlannedModule) => areaNames.get(module.assignedAreaId ?? "") ?? (module.assignedAreaId ? "Zuordnung prüfen" : "Noch nicht zugeordnet");
  const period = active ? semesterPeriod(plan.studyStart, plan.semesters, active.id) : null;
  const warnings = active?.modules.flatMap((module) => { const result = period ? checkModuleOffering(module.module, period) : null; return result && !result.compatible && result.reason !== "UNKNOWN" ? [{ module, message: result.message }] : []; }) ?? [];
  const summary = active ? totals(active) : { planned: 0, passed: 0 };
  const averageCredits = Math.max(1, (programme?.degree.credits ?? 180) / (programme?.degree.semesters ?? 6));
  const openCatalogFor = (semesterId: string) => {
    setActiveId(semesterId);
    onCatalogOpenChange(true);
  };
  const place = (module: CourseModule, semesterId: string) => {
    try {
      const result = onAddModule(module, semesterId);
      onNotice(result.ok ? `${module.code} wurde eingeplant.` : result.duplicate ? "Diese Modulleistung ist bereits eingeplant." : "Das Modul konnte nicht eingeplant werden.", result.ok ? "success" : "warning");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Das Modul konnte nicht eingeplant werden.", "danger");
    }
  };
  const drop = (event: DragEvent, semesterId: string, beforeModuleId?: string) => {
    event.preventDefault(); setDragOver(null);
    const data = event.dataTransfer.getData("text/plain");
    if (data.startsWith("planned:")) onMoveModule({ planId: plan.id, moduleId: data.slice(8), targetSemesterId: semesterId, beforeModuleId });
  };
  const dragTarget = (semesterId: string) => ({ onDragOver: (event: DragEvent) => { event.preventDefault(); setDragOver(semesterId); }, onDragLeave: () => setDragOver(null), onDrop: (event: DragEvent) => drop(event, semesterId) });
  const semesterActions = (semester: Semester) => (
    <IconButton icon={<MoreIcon />} label={`Semesteraktionen: ${semester.title}`} onClick={() => setSemesterActionsId(semester.id)} size="small" />
  );
  const runSemesterAction = (action: () => void) => {
    setSemesterActionsId(null);
    action();
  };
  return <div className="planner-page">
    <PlanPrintView plan={plan} programme={programme} />
    <header className="planner-toolbar">
      <div><p className="eyebrow">Dein Studienverlauf</p><h1>Semesterplan</h1></div>
      {active ? <div className="planner-toolbar__actions">
        <div className="view-tabs" aria-label="Planansicht" role="tablist" onKeyDown={(event) => {
          const index = planLayouts.findIndex((choice) => choice.id === layout);
          const last = planLayouts.length - 1;
          let next: number;
          switch (event.key) {
            case "ArrowLeft": next = index === 0 ? last : index - 1; break;
            case "ArrowRight": next = index === last ? 0 : index + 1; break;
            case "Home": next = 0; break;
            case "End": next = last; break;
            default: return;
          }
          event.preventDefault();
          onLayoutChange(planLayouts[next].id);
          event.currentTarget.querySelectorAll("button")[next]?.focus();
        }}>
          {planLayouts.map((choice) => (
            <button aria-controls="planner-view-panel" aria-selected={layout === choice.id} className={layout === choice.id ? "is-active" : ""}
              id={`planner-tab-${choice.id}`} key={choice.id} onClick={() => onLayoutChange(choice.id)}
              role="tab" tabIndex={layout === choice.id ? 0 : -1} type="button">{choice.label}</button>
          ))}
        </div>
        <Button aria-label="Modul einplanen" title="Modul einplanen" onClick={() => onCatalogOpenChange(true)} startIcon={<PlusIcon />} variant="primary">Modul einplanen</Button>
      </div> : null}
    </header>
    <div className="planner-view-panel" id="planner-view-panel" role={active ? "tabpanel" : undefined} aria-labelledby={active ? `planner-tab-${layout}` : undefined}>
    {!active ? <main className="planner-semester-detail" aria-label="Semesterplan">
      <EmptyState
        action={<Button onClick={() => { onCatalogOpenChange(false); onAddSemester(null); }} startIcon={<PlusIcon />} variant="primary">Erstes Semester anlegen</Button>}
        description="Lege ein Semester an, um Module einzuplanen."
        icon={<CalendarIcon />}
        title="Noch keine Semester"
      />
    </main> : layout === "BOARD" ? (
      <SemesterBoard
        plan={plan}
        density={boardDensity}
        onDensityChange={onBoardDensityChange}
        averageCredits={averageCredits}
        reducedMotion={reducedMotion}
        labelForArea={labelForArea}
        renderSemesterActions={(semester) => <>
          <IconButton icon={<PlusIcon />} label={`Module in ${semester.title} einplanen`} onClick={() => openCatalogFor(semester.id)} size="small" />
          {semesterActions(semester)}
        </>}
        onOpenModule={setSelectedId}
        onOpenAssessment={onOpenAssessment}
        onRemoveModule={onRemoveModule}
        onMove={onMoveModule}
      />
    ) : layout === "LIST" ? <div className="planner-layout">
      <nav className="planner-semesters" aria-label="Semester auswählen">{plan.semesters.map((semester) => {
        const value = totals(semester); const term = semesterPeriod(plan.studyStart, plan.semesters, semester.id);
        return <button aria-current={activeId === semester.id ? "page" : undefined} className={`${activeId === semester.id ? "is-active" : ""} ${dragOver === semester.id ? "is-drag-over" : ""}`} key={semester.id} onClick={() => setActiveId(semester.id)} type="button" {...dragTarget(semester.id)}><strong>{semesterTitle(semester, term)}</strong><span>{term ? formatStudyPeriod(term) : semester.kind}</span><small>{value.planned} C geplant · {value.passed} C bestanden</small><DualProgressBar aria-hidden="true" label="" max={Math.max(averageCredits, value.planned)} passedValue={value.passed} plannedValue={value.planned} showValues={false} /></button>;
      })}</nav>
      <main className="planner-semester-detail" aria-label="Semesterplan">
        <header className="planner-semester-heading"><div className="planner-semester-heading__copy"><p>{period ? formatStudyPeriod(period) : "Semester"}</p><h2>{semesterTitle(active, period)}</h2><span>{active.modules.length} {active.modules.length === 1 ? "Modul" : "Module"} · {summary.planned} C geplant · {summary.passed} C bestanden</span></div><div className="planner-semester-heading__actions"><div className="planner-semester-pagination"><IconButton disabled={activeIndex === 0} icon={<ChevronLeftIcon />} label="Vorheriges Semester anzeigen" onClick={() => setActiveId(plan.semesters[activeIndex - 1].id)} size="small" /><IconButton disabled={activeIndex === plan.semesters.length - 1} icon={<ChevronRightIcon />} label="Nächstes Semester anzeigen" onClick={() => setActiveId(plan.semesters[activeIndex + 1].id)} size="small" /></div><Button onClick={() => onCatalogOpenChange(true)} size="small" startIcon={<PlusIcon />} variant="secondary">Modul hinzufügen</Button>{semesterActions(active)}</div></header>
        <div className={`planner-module-scroll ${dragOver === active.id ? "is-drag-over" : ""}`} {...dragTarget(active.id)}>
          {active.modules.length ? <table className="planner-module-table"><thead><tr><th>Modul</th><th>Credits</th><th>Ergebnis</th><th>Aktionen</th></tr></thead><tbody>{active.modules.map((module) => {
            const status = statusFor(module);
            return <tr draggable key={module.id} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", `planned:${module.id}`); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.stopPropagation(); drop(event, active.id, module.id); }}>
              <td><button className="planner-module-link" onClick={() => setSelectedId(module.id)} type="button"><span className="module-code">{module.module.code}</span><strong>{module.module.name}</strong><small>{labelForArea(module)}</small></button></td><td>{module.module.credits} C</td><td><StatusBadge tone={status.tone}>{status.label}</StatusBadge></td><td><div className="planner-row-actions"><Button aria-label={`${module.module.code}: Note oder Ergebnis bearbeiten`} onClick={() => onOpenAssessment(module)} size="small" variant="secondary">Ergebnis</Button><IconButton disabled={plan.semesters.length < 2 && active.modules.length < 2} icon={<ChevronRightIcon />} label={`${module.module.code} verschieben`} onClick={() => setMoveRequest({ module, semesterId: active.id })} size="small" /><IconButton icon={<TrashIcon />} label={`${module.module.code} entfernen`} onClick={() => onRemoveModule(module.id)} size="small" variant="ghost" /></div></td>
            </tr>;
          })}</tbody></table> : <EmptyState action={<Button onClick={() => onCatalogOpenChange(true)} startIcon={<PlusIcon />} variant="primary">Module auswählen</Button>} description="Wähle passende Module aus dem Katalog. Zwischen Semestern verschiebst du sie per Ziehen oder in den Moduldetails." icon={<ModulesIcon />} title="Dieses Semester ist noch frei" />}
        </div>
        <footer className="planner-semester-footer"><DualProgressBar label="Semesterfortschritt" max={Math.max(averageCredits, summary.planned)} passedValue={summary.passed} plannedValue={summary.planned} /></footer>
        {warnings.length ? <details className="planner-offering-notes"><summary><WarningIcon /> Angebot bei {warnings.length} {warnings.length === 1 ? "Modul" : "Modulen"} prüfen</summary><ul>{warnings.map(({ module, message }) => <li key={module.id}><strong>{module.module.name}:</strong> {message}</li>)}</ul></details> : null}
      </main>
    </div> : <main className="planner-overview" aria-label="Alle Semester">{plan.semesters.map((semester) => {
      const value = totals(semester); const term = semesterPeriod(plan.studyStart, plan.semesters, semester.id);
      return <section className={`planner-overview-card ${dragOver === semester.id ? "is-drag-over" : ""}`} key={semester.id} {...dragTarget(semester.id)}><header><button onClick={() => { setActiveId(semester.id); onLayoutChange("LIST"); }} type="button"><span>{term ? formatStudyPeriod(term) : semester.kind}</span><h2>{semesterTitle(semester, term)}</h2></button><IconButton icon={<PlusIcon />} label={`Module in ${semester.title} einplanen`} onClick={() => openCatalogFor(semester.id)} size="small" /></header><DualProgressBar label={`${semester.modules.length} ${semester.modules.length === 1 ? "Modul" : "Module"}`} max={Math.max(averageCredits, value.planned)} passedValue={value.passed} plannedValue={value.planned} /><ul>{semester.modules.slice(0, 4).map((module) => <li key={module.id}><button onClick={() => { setActiveId(semester.id); setSelectedId(module.id); }} type="button"><span>{module.module.name}</span><strong className={isModulePassed(module) ? "is-passed" : ""}>{module.module.credits} C</strong></button></li>)}</ul><Button onClick={() => { setActiveId(semester.id); onLayoutChange("LIST"); }} size="small" variant="ghost">{semester.modules.length > 4 ? `Alle ${semester.modules.length} Module anzeigen` : "Semester öffnen"}</Button></section>;
    })}</main>}
    </div>
    {active ? <ModulePickerDialog initialAreaId={initialAreaId} modules={catalogModules} onAdd={place} onClose={() => onCatalogOpenChange(false)} open={catalogOpen} plan={plan} programme={programme} semesterId={active.id} /> : null}
    {semesterForActions ? <Modal open onClose={() => setSemesterActionsId(null)} size="small" title="Semesteraktionen" description={semesterForActions.title}>
      <div className="planner-semester-actions">
        <Button startIcon={<EditIcon />} onClick={() => runSemesterAction(() => onEditSemester(semesterForActions))}>Semester bearbeiten</Button>
        <Button startIcon={<ChevronLeftIcon />} disabled={plan.semesters[0] === semesterForActions} onClick={() => runSemesterAction(() => onMoveSemester(semesterForActions.id, -1))}>Früher einordnen</Button>
        <Button startIcon={<ChevronRightIcon />} disabled={plan.semesters[plan.semesters.length - 1] === semesterForActions} onClick={() => runSemesterAction(() => onMoveSemester(semesterForActions.id, 1))}>Später einordnen</Button>
        <Button startIcon={<PlusIcon />} onClick={() => runSemesterAction(() => onAddSemester(semesterForActions.id))}>Semester danach einfügen</Button>
        <Button startIcon={<TrashIcon />} disabled={plan.semesters.length <= 1} variant="danger" onClick={() => runSemesterAction(() => onDeleteSemester(semesterForActions))}>Semester löschen</Button>
      </div>
    </Modal> : null}
    {moveRequest ? <MoveModuleDialog
      moduleId={moveRequest.module.id}
      moduleName={moveRequest.module.module.name}
      semesterId={moveRequest.semesterId}
      destinations={plan.semesters.map((semester, index) => {
        const period = periodAtOffset(plan.studyStart, index);
        return { id: semester.id, title: semesterTitle(semester, period), term: formatStudyPeriod(period), modules: semester.modules };
      })}
      onClose={() => setMoveRequest(null)}
      onMove={(targetSemesterId, beforeModuleId) => onMoveModule({ planId: plan.id, moduleId: moveRequest.module.id, sourceSemesterId: moveRequest.semesterId, targetSemesterId, beforeModuleId })}
    /> : null}
    <Modal description={selected ? `${selected.module.code} · ${selected.module.credits} C` : undefined} footer={<Button onClick={() => setSelectedId(null)} variant="secondary">Schließen</Button>} onClose={() => setSelectedId(null)} open={Boolean(selected)} size="medium" title={selected?.module.name ?? "Moduldetails"}>
      {selected ? <div className="planner-module-details"><div className="form-grid"><div className="form-field"><label htmlFor="planned-module-semester">Semester</label><select id="planned-module-semester" onChange={(event) => onMoveModule({ planId: plan.id, moduleId: selected.id, targetSemesterId: event.currentTarget.value })} value={selectedSemester?.id}>{plan.semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.title}</option>)}</select></div><div className="form-field"><label htmlFor="planned-module-area">Studienbereich</label><select id="planned-module-area" onChange={(event) => { const assignedAreaId = event.currentTarget.value || null; onUpdateModule(selected.id, (module) => ({
          ...module,
          assignedAreaId,
          assignmentMode: "MANUAL",
          recognitionStatus: assignedAreaId !== module.assignedAreaId && module.recognitionStatus === "CONFIRMED" ? "PENDING" : module.recognitionStatus,
        })); }} value={selected.assignedAreaId ?? ""}><option value="">Nicht zugeordnet</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select></div></div>
        {(selected.module.requiresRecognition || selected.module.catalogueStatus === "UNVERIFIED" || selected.module.edition === "CUSTOM") && selected.assignmentMode === "MANUAL" ? <label className="toggle-row"><input checked={selected.recognitionStatus === "CONFIRMED"} onChange={(event) => { const confirmed = event.currentTarget.checked; onUpdateModule(selected.id, (module) => ({ ...module, recognitionStatus: confirmed ? "CONFIRMED" : "PENDING" })); }} type="checkbox" /><span><strong>Anrechnung ist nachgewiesen</strong><small>Nur markieren, wenn die Zuordnung nach deiner Ordnung oder einem Anerkennungsbescheid bestätigt ist.</small></span></label> : null}
        <div className="planner-result-line"><StatusBadge tone={statusFor(selected).tone}>{statusFor(selected).label}</StatusBadge><Button onClick={() => { onOpenAssessment(selected); setSelectedId(null); }} startIcon={<CalendarIcon />} variant="primary">Note / Ergebnis eintragen</Button></div>
        <section className="planner-module-description" aria-labelledby="planned-module-description">
          <h3 id="planned-module-description">Beschreibung und Angebot</h3>
          <p className="planner-module-description__text">{selected.module.description || "Für diese Modulfassung ist keine Beschreibung hinterlegt."}</p>
          <dl>
            <div><dt>Angebot</dt><dd>{selected.module.offered || "Nicht angegeben"}</dd></div>
            <div><dt>Semesterwochenstunden</dt><dd>{selected.module.swsStatus === "UNKNOWN" ? "Nicht angegeben" : selected.module.sws}</dd></div>
          </dl>
        </section>
        <details><summary>Modulfassung und Quelle</summary>
          {selected.module.moduleVersion || selected.module.catalogueYears?.length ? <p>{[
            selected.module.moduleVersion ? `Version ${selected.module.moduleVersion}` : "",
            selected.module.catalogueYears?.join(", "),
          ].filter(Boolean).join(" · ")}</p> : null}
          {selected.module.source ? <p>{selected.module.source}</p> : null}
          {selected.module.sourceUrl ? <div><OfficialSourceLink url={selected.module.sourcePage ? `${selected.module.sourceUrl}#page=${selected.module.sourcePage}` : selected.module.sourceUrl} /></div> : null}
        </details>
      </div> : null}
    </Modal>
  </div>;
}
