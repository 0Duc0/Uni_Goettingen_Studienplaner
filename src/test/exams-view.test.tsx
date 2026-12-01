// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssessmentDialog } from "../app/AssessmentDialog";
import { ExamsView } from "../app/ExamsView";
import { createExamAttempt, createPlannedModule, createStudyPlan } from "../domain/factories";

function examPlan() {
  const first = createExamAttempt({ numericGrade: 3 });
  const effective = createExamAttempt({ numericGrade: 1.7, type: "IMPROVEMENT" });
  const module = {
    ...createPlannedModule({
      id: "course-1",
      code: "B.TEST.1",
      name: "Testmodul",
      credits: 6,
      sws: 2,
      description: "",
      offered: "Jedes Semester",
      category: "Pflicht",
      programmeId: "test",
      gradeMode: "NUMERIC",
      edition: "CURRENT",
      source: "",
      equivalentCodes: [],
      keywords: [],
      eligibleAreaIds: [],
      defaultAreaId: null,
      recommendedSemesters: [],
    }),
    examAttempts: [first, effective],
    effectiveAttemptId: effective.id,
  };
  const emptyPlan = createStudyPlan({ semesterCount: 1 });
  const plan = { ...emptyPlan, semesters: [{ ...emptyPlan.semesters[0]!, modules: [module] }] };
  return { plan, module, first, effective };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Prüfungsansicht", () => {
  it("öffnet den Versuch der gewählten Karte und erhält die Auswahl des wirksamen Ergebnisses", () => {
    const { plan, module, first, effective } = examPlan();
    const edit = vi.fn();
    const save = vi.fn();
    const { rerender } = render(<ExamsView onEdit={edit} plan={plan} />);
    const firstCard = screen.getByText("Note 3,0").closest("article")!;
    fireEvent.click(within(firstCard).getByRole("button", { name: "Ergebnis bearbeiten" }));
    expect(edit).toHaveBeenLastCalledWith(module, first.id);

    rerender(<AssessmentDialog initialAttemptId={first.id} module={module} onClose={vi.fn()} onSave={save} />);
    const grade = screen.getByLabelText("Note");
    expect((grade as HTMLInputElement).value).toBe("3,0");
    fireEvent.change(grade, { target: { value: "" } });
    fireEvent.change(grade, { target: { value: "2,7" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));

    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      effectiveAttemptId: effective.id,
      examAttempts: [expect.objectContaining({ id: first.id, numericGrade: 2.7 }), effective],
    }));
  });

  it("rechnet erst mit gültiger Note und gültigen Credits und bleibt beim Leeren bedienbar", () => {
    const { plan } = examPlan();
    render(<ExamsView onEdit={vi.fn()} plan={plan} />);
    const grade = screen.getByLabelText("Nächste Note");
    const credits = screen.getByLabelText("Credits");
    const forecast = within(screen.getByText("Prognose danach").parentElement!);

    fireEvent.change(grade, { target: { value: "" } });
    expect(forecast.getByText("–")).toBeTruthy();
    fireEvent.change(grade, { target: { value: "2.3" } });
    fireEvent.change(credits, { target: { value: "-1" } });
    expect(forecast.getByText("–")).toBeTruthy();
    fireEvent.change(credits, { target: { value: "6" } });
    expect(forecast.getByText("2,00")).toBeTruthy();
  });

  it("filtert anstehende Prüfungen nach lokalem Kalendertag und offenem Ergebnis", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 25, 0, 15));
    const { module, plan } = examPlan();
    const datedModule = {
      ...module,
      examAttempts: [
        createExamAttempt({ examDate: "2026-10-24", note: "Termin gestern" }),
        createExamAttempt({ examDate: "2026-10-25", note: "Termin heute" }),
        createExamAttempt({ examDate: "2026-10-26", note: "Termin mit Ergebnis", numericGrade: 1.7 }),
      ],
    };
    render(<ExamsView onEdit={vi.fn()} plan={{
      ...plan,
      semesters: [{ ...plan.semesters[0]!, modules: [datedModule] }],
    }} />);

    fireEvent.click(screen.getByRole("tab", { name: "Anstehend 1" }));
    expect(screen.getByText("Termin heute")).toBeTruthy();
    expect(screen.queryByText("Termin gestern")).toBeNull();
    expect(screen.queryByText("Termin mit Ergebnis")).toBeNull();
  });

  it("verhindert das Speichern einer geleerten Vorbereitungsaufgabe", () => {
    const { module, effective } = examPlan();
    const save = vi.fn();
    const attempt = { ...effective, checklist: [{ id: "task-1", text: "Lernen", completed: false }] };
    render(<AssessmentDialog module={{ ...module, examAttempts: [attempt] }} onClose={vi.fn()} onSave={save} />);
    fireEvent.change(screen.getByLabelText("Aufgabe"), { target: { value: " " } });
    const saveButton = screen.getByRole<HTMLButtonElement>("button", { name: "Speichern" });
    expect(saveButton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Aufgabe"), { target: { value: "Übungsklausur" } });
    fireEvent.click(saveButton);
    expect(save).toHaveBeenCalledOnce();
  });
});
