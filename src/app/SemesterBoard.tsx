import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { formatStudyPeriod, periodAtOffset } from "../domain/academic-terms";
import type { PlannedModule, Semester, StudyPlan } from "../domain/models";
import { checkModuleOffering } from "../domain/offering";
import { semesterModuleStatus, semesterTitle, semesterTotals, type SemesterMove } from "../domain/semester-planning";
import type { BoardDensity } from "../services/workspace-preferences";
import { Button, DualProgressBar, IconButton, StatusBadge } from "../ui";
import { CalendarIcon, ChevronRightIcon, GripIcon, TrashIcon, WarningIcon } from "../ui/icons";
import { MoveModuleDialog } from "./MoveModuleDialog";
import "./semester-board.css";

interface DragSource { readonly moduleId: string; readonly semesterId: string }
interface DropTarget { readonly semesterId: string; readonly beforeModuleId?: string; readonly cardId?: string; readonly after?: boolean }

export function SemesterBoard({
  plan, density, onDensityChange, averageCredits, reducedMotion, labelForArea, renderSemesterActions, onOpenModule, onOpenAssessment, onRemoveModule, onMove,
}: {
  readonly plan: StudyPlan;
  readonly density: BoardDensity;
  readonly onDensityChange: (density: BoardDensity) => void;
  readonly averageCredits: number;
  readonly reducedMotion: boolean;
  readonly labelForArea: (module: PlannedModule) => string;
  readonly renderSemesterActions: (semester: Semester) => ReactNode;
  readonly onOpenModule: (id: string) => void;
  readonly onOpenAssessment: (module: PlannedModule) => void;
  readonly onRemoveModule: (id: string) => void;
  readonly onMove: (move: SemesterMove) => void;
}) {
  const semesters = plan.semesters.map((semester, index) => {
    const period = periodAtOffset(plan.studyStart, index);
    return { semester, period, id: semester.id, title: semesterTitle(semester, period), term: formatStudyPeriod(period), modules: semester.modules };
  });
  const [dragging, setDragging] = useState<DragSource | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [moveRequest, setMoveRequest] = useState<DragSource | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const source = useRef<DragSource | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  const semesterElements = useRef(new Map<string, HTMLElement>());
  const moveButtons = useRef(new Map<string, HTMLButtonElement>());
  const selectedDestination = useRef<SemesterMove | null>(null);
  const scrollDelta = useRef({ x: 0, y: 0, list: null as HTMLElement | null });
  const scrollFrame = useRef<number | null>(null);

  const stopScrolling = () => {
    scrollDelta.current = { x: 0, y: 0, list: null };
    if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
  };
  useEffect(() => stopScrolling, []);

  useEffect(() => {
    const requested = selectedDestination.current;
    if (!requested) return;
    const target = plan.semesters.find((semester) => semester.id === requested.targetSemesterId);
    const moved = target?.modules.find((module) => module.id === requested.moduleId);
    if (!moved || !target) return;
    selectedDestination.current = null;
    const button = moveButtons.current.get(moved.id);
    button?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    button?.focus({ preventScroll: true });
    setAnnouncement(`${moved.module.name} wurde verschoben.`);
  }, [plan.semesters]);

  const dragEnd = () => {
    source.current = null;
    setDragging(null);
    setDropTarget(null);
    stopScrolling();
  };

  const move = (item: DragSource, target: DropTarget, focusDestination: boolean) => {
    const request = { planId: plan.id, moduleId: item.moduleId, sourceSemesterId: item.semesterId, targetSemesterId: target.semesterId, beforeModuleId: target.beforeModuleId };
    if (focusDestination) selectedDestination.current = request;
    onMove(request);
  };

  const dragOver = (event: DragEvent) => {
    if (!source.current || !columns.current) return;
    const bounds = columns.current.getBoundingClientRect();
    const list = (event.target as Element).closest<HTMLElement>(".semester-board-module-scroll");
    const listBounds = list?.getBoundingClientRect();
    const speed = (position: number, start: number, end: number) => {
      const edge = Math.min(42, (end - start) / 3);
      if (position < start + edge) return -Math.min(14, (start + edge - position) / 3);
      return position > end - edge ? Math.min(14, (position - end + edge) / 3) : 0;
    };
    const x = speed(event.clientX, bounds.left, bounds.right);
    const y = listBounds ? speed(event.clientY, listBounds.top, listBounds.bottom) : 0;
    scrollDelta.current = { x, y, list };
    if (!x && !y) { stopScrolling(); return; }
    const scroll = () => {
      const { x, y, list } = scrollDelta.current;
      if (x && columns.current) columns.current.scrollLeft += x;
      if (y && list) list.scrollTop += y;
      scrollFrame.current = window.requestAnimationFrame(scroll);
    };
    if (scrollFrame.current === null) scrollFrame.current = window.requestAnimationFrame(scroll);
  };

  const handleDrop = (event: DragEvent, target: DropTarget) => {
    if (!source.current) return;
    event.preventDefault();
    event.stopPropagation();
    move(source.current, target, false);
    dragEnd();
  };

  const targetProps = (getTarget: (event: DragEvent) => DropTarget) => ({
    onDragOver: (event: DragEvent) => {
      if (!source.current) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      const target = getTarget(event);
      setDropTarget((previous) => previous?.semesterId === target.semesterId && previous?.cardId === target.cardId && previous?.after === target.after ? previous : target);
    },
    onDrop: (event: DragEvent) => handleDrop(event, getTarget(event)),
  });

  const cardTarget = (event: DragEvent, semester: Semester, index: number): DropTarget => {
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > rect.top + rect.height / 2;
    return { semesterId: semester.id, cardId: semester.modules[index].id, after, beforeModuleId: semester.modules[index + (after ? 1 : 0)]?.id };
  };

  const requestedModule = plan.semesters.find((semester) => semester.id === moveRequest?.semesterId)?.modules.find((module) => module.id === moveRequest?.moduleId);

  return (
    <div className="semester-board" data-density={density}>
      <div className="semester-board-toolbar">
      <nav className="semester-board-jump" aria-label="Zu einem Semester springen">
        {semesters.map((semester) => <button key={semester.id} type="button"
          className={dragging && dropTarget?.semesterId === semester.id ? "is-drop-target" : undefined}
          title={`${semester.title} · ${semester.term}`}
          onClick={() => {
            const target = semesterElements.current.get(semester.id);
            target?.scrollIntoView({ block: "nearest", inline: "center", behavior: reducedMotion ? "auto" : "smooth" });
            target?.querySelector("h2")?.focus({ preventScroll: true });
          }}
          {...targetProps(() => ({ semesterId: semester.id }))}>
          <strong>{semester.title}</strong><span>{semester.term}</span>
        </button>)}
      </nav>
      <Button aria-pressed={density === "compact"} size="small" onClick={() => onDensityChange(density === "compact" ? "standard" : "compact")}>Kompakt</Button>
      </div>
      <main className="semester-board-columns" aria-label="Semester und Module" ref={columns} onDragOverCapture={dragOver}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) stopScrolling();
        }}>
        {semesters.map(({ semester, title, term, period }) => {
          const totals = semesterTotals(semester);
          return (
            <section aria-label={`${title} · ${term}`} className={`semester-board-column${dragging && dropTarget?.semesterId === semester.id ? " is-drop-target" : ""}`} key={semester.id}
              ref={(element) => { if (element) semesterElements.current.set(semester.id, element); else semesterElements.current.delete(semester.id); }}
              {...targetProps(() => ({ semesterId: semester.id }))}>
              <header>
                <div className="semester-board-column-heading">
                  <div><span>{term}</span><h2 title={title} tabIndex={-1}>{title}</h2></div>
                  <div className="semester-board-column-actions">{renderSemesterActions(semester)}</div>
                </div>
                <DualProgressBar label={`${semester.modules.length} ${semester.modules.length === 1 ? "Modul" : "Module"}`} max={Math.max(averageCredits, totals.planned)} passedValue={totals.passed} plannedValue={totals.planned} />
              </header>
              <div className="semester-board-module-scroll">
                <ul className="semester-board-module-list" {...targetProps((event) => {
                  const beforeIndex = Array.from(event.currentTarget.children).findIndex((card) => card.getBoundingClientRect().top > event.clientY);
                  if (beforeIndex < 0) return { semesterId: semester.id };
                  const beforeModuleId = semester.modules[beforeIndex].id;
                  return { semesterId: semester.id, cardId: beforeModuleId, beforeModuleId };
                })}>
                  {semester.modules.map((planned, index) => {
                    const { id, module } = planned;
                    const status = semesterModuleStatus(planned);
                    const offering = checkModuleOffering(module, period);
                    const placement = dropTarget?.cardId === id && dragging?.moduleId !== id ? (dropTarget.after ? " is-drop-after" : " is-drop-before") : "";
                    return (
                      <li key={id} className={`semester-board-module${dragging?.moduleId === id ? " is-dragging" : ""}${placement}`} draggable
                        onDragStart={(event) => {
                          if ((event.target as Element).closest(".semester-board-module-actions")) { event.preventDefault(); return; }
                          source.current = { moduleId: id, semesterId: semester.id };
                          setDragging(source.current);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", module.code);
                        }} onDragEnd={dragEnd} {...targetProps((event) => cardTarget(event, semester, index))}>
                        <div className="semester-board-module-top">
                          <span className="semester-board-module-code" title={module.code}><GripIcon /><span>{module.code}</span></span>
                          <strong className="semester-board-module-credits">{module.credits} C</strong>
                        </div>
                        <h3><button className="semester-board-module-name" title="Moduldetails öffnen" type="button" onClick={() => onOpenModule(id)}>{module.name}</button></h3>
                        <p className="semester-board-module-area" title={labelForArea(planned)}>{labelForArea(planned)}</p>
                        {!offering.compatible && offering.reason !== "UNKNOWN" ? <p className="semester-board-offering"><WarningIcon />{offering.message}</p> : null}
                        <div className="semester-board-module-footer">
                          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                          <div className="semester-board-module-actions">
                            <IconButton icon={<CalendarIcon />} label={`${module.code}: Note oder Ergebnis bearbeiten`} onClick={() => onOpenAssessment(planned)} size="small" variant="ghost" />
                            {semesters.length > 1 || semester.modules.length > 1 ? <IconButton icon={<ChevronRightIcon />} label={`${module.name} verschieben`} size="small" variant="ghost"
                              ref={(element) => { if (element) moveButtons.current.set(id, element); else moveButtons.current.delete(id); }}
                              onClick={() => setMoveRequest({ moduleId: id, semesterId: semester.id })} /> : null}
                            <IconButton icon={<TrashIcon />} label={`${module.code} entfernen`} onClick={() => onRemoveModule(id)} size="small" variant="ghost" />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="semester-board-drop-zone">{dragging ? "Hier ablegen" : semester.modules.length ? "" : "Module hierher ziehen"}</div>
              </div>
            </section>
          );
        })}
      </main>
      <p className="sp-sr-only" role="status">{announcement}</p>
      {moveRequest && requestedModule ? <MoveModuleDialog moduleId={requestedModule.id} moduleName={requestedModule.module.name} semesterId={moveRequest.semesterId} destinations={semesters}
        onClose={() => setMoveRequest(null)} onMove={(targetSemesterId, beforeModuleId) => move(moveRequest, { semesterId: targetSemesterId, beforeModuleId }, true)} /> : null}
    </div>
  );
}
