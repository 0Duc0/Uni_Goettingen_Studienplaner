// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanView } from "../app/PlanView";
import { usePlanEditor } from "../app/usePlanEditor";
import { createExamAttempt, createPlannedModule, createStudyPlan } from "../domain/factories";
import { movePlannedModule } from "../domain/semester-planning";

afterEach(cleanup);

function fixture() {
  const plan = createStudyPlan({ semesterCount: 3, studyStart: { season: "WINTER", year: 2026 } });
  const course = (code: string, name: string) => createPlannedModule({
    id: code, code, name, credits: 6, sws: 2, description: "Die vollständige Beschreibung des Testmoduls.", offered: "Jedes Semester", category: "Pflicht",
    programmeId: "test", gradeMode: "NUMERIC", edition: "CURRENT", source: "", equivalentCodes: [], keywords: [],
    eligibleAreaIds: ["core"], defaultAreaId: "core", recommendedSemesters: [],
  });
  const attempt = createExamAttempt({ numericGrade: 2.3, note: "Prüfungsnotiz" });
  const subject = { ...course("B.TEST.1", "Mathematik"), examAttempts: [attempt], effectiveAttemptId: attempt.id };
  const second = course("B.TEST.2", "Programmierung");
  const planWithModules = { ...plan, semesters: [{ ...plan.semesters[0], modules: [subject, second] }, ...plan.semesters.slice(1)] };
  return { plan: planWithModules, subject, second };
}

describe("Semesterboard", () => {
  it("verschiebt eine ganze Modulleistung inklusive Prüfung und Zuordnung", async () => {
    const { plan, subject } = fixture();
    const [from, to] = plan.semesters;
    const save = vi.fn(async () => {});
    const { result } = renderHook(() => usePlanEditor({ onSave: save }));
    act(() => result.current.loadPlan(plan));
    await act(async () => {
      result.current.moveModule({ planId: plan.id, moduleId: subject.id, sourceSemesterId: from.id, targetSemesterId: to.id });
      await result.current.flush();
    });
    const moved = result.current.plan!.semesters[1].modules[0];
    expect(moved).toBe(subject);
    expect(save).toHaveBeenCalledOnce();
    act(() => result.current.undo());
    expect(result.current.plan!.semesters[0].modules[0]).toBe(subject);
    act(() => result.current.redo());
    expect(result.current.plan!.semesters[1].modules[0]).toBe(subject);
  });

  it("sortiert nach einer vorhandenen Karte und ignoriert veraltete oder leere Verschiebungen", () => {
    const { plan, subject, second } = fixture();
    const [from, to] = plan.semesters;
    const move = { planId: plan.id, moduleId: second.id, sourceSemesterId: from.id, targetSemesterId: from.id };
    expect(movePlannedModule(plan, move)).toBe(plan);
    expect(movePlannedModule(plan, { ...move, beforeModuleId: second.id })).toBe(plan);
    expect(movePlannedModule(plan, { ...move, sourceSemesterId: to.id })).toBe(plan);
    expect(movePlannedModule(plan, { ...move, planId: "anderer-plan" })).toBe(plan);
    expect(movePlannedModule(plan, { ...move, beforeModuleId: subject.id }).semesters[0].modules).toEqual([second, subject]);
  });

  it("bietet andere Semester und eine Einfügeposition an und verschiebt erst nach dem Bestätigen", () => {
    const { plan, subject } = fixture();
    const onMove = vi.fn();
    const onOpenAssessment = vi.fn();
    const onRemoveModule = vi.fn();
    const onEditSemester = vi.fn();
    render(<PlanView
      plan={plan} programme={null} catalogOpen={false} catalogModules={[]}
      layout="BOARD" onLayoutChange={vi.fn()} boardDensity="standard" onBoardDensityChange={vi.fn()}
      onAddModule={vi.fn()} onAddSemester={vi.fn()} onCatalogOpenChange={vi.fn()}
      onDeleteSemester={vi.fn()} onEditSemester={onEditSemester} onMoveModule={onMove}
      onMoveSemester={vi.fn()} onNotice={vi.fn()} onOpenAssessment={onOpenAssessment}
      onRemoveModule={onRemoveModule} onUpdateModule={vi.fn()}
    />);

    expect(screen.getByRole("button", { name: "Modul einplanen" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mathematik" }));
    const details = screen.getByRole("dialog", { name: "Mathematik" });
    expect(within(details).getByText("Die vollständige Beschreibung des Testmoduls.")).toBeTruthy();
    expect(within(details).getByLabelText("Studienbereich")).toBeTruthy();
    fireEvent.click(within(details).getByRole("button", { name: "Note / Ergebnis eintragen" }));
    expect(onOpenAssessment).toHaveBeenCalledExactlyOnceWith(subject);
    fireEvent.click(screen.getByRole("button", { name: "B.TEST.1 entfernen" }));
    expect(onRemoveModule).toHaveBeenCalledExactlyOnceWith(subject.id);
    fireEvent.click(screen.getAllByRole("button", { name: /Semesteraktionen/ })[0]);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Semesteraktionen" })).getByRole("button", { name: "Semester bearbeiten" }));
    expect(onEditSemester).toHaveBeenCalledExactlyOnceWith(plan.semesters[0]);

    fireEvent.click(screen.getByRole("button", { name: "Mathematik verschieben" }));
    const dialog = screen.getByRole("dialog", { name: "Modul verschieben" });
    fireEvent.change(within(dialog).getByLabelText("Zielsemester"), { target: { value: plan.semesters[0].id } });
    expect(within(dialog).getByLabelText("Position")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Zielsemester"), { target: { value: plan.semesters[2].id } });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Verschieben$/ }));
    expect(onMove).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      planId: plan.id, moduleId: subject.id, sourceSemesterId: plan.semesters[0].id, targetSemesterId: plan.semesters[2].id,
    }));
  });
});
