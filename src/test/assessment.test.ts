import { describe, expect, it } from "vitest";
import {
  finalizeAssessmentDraft,
  updateAttemptFromChecked,
  updateAttemptFromValue,
} from "../app/AssessmentDialog";
import { createExamAttempt } from "../domain/factories";
import {
  isValidNumericGrade,
  parseNumericGradeInput,
} from "../domain/grades";
import type { ExamAttempt, PlannedModule } from "../domain/models";

function plannedModule(attempts: readonly ExamAttempt[] = []): PlannedModule {
  return {
    id: "planned-1",
    module: {
      id: "module-1",
      code: "TEST.1",
      equivalentCodes: [],
      name: "Testmodul",
      credits: 6,
      sws: 4,
      description: "",
      offered: "Jedes Semester",
      category: "Test",
      programmeId: "test",
      gradeMode: "NUMERIC",
      edition: "CURRENT",
      source: "Test",
      keywords: [],
      eligibleAreaIds: [],
      defaultAreaId: null,
      recommendedSemesters: [],
    },
    assignedAreaId: null,
    assignmentMode: "AUTOMATIC",
    examAttempts: attempts,
    effectiveAttemptId: null,
    excludedFromGradeAverage: false,
    color: null,
  };
}

describe("Sichere Noteneingabe", () => {
  it("akzeptiert deutsches Komma und internationalen Dezimalpunkt", () => {
    expect(parseNumericGradeInput("1,7")).toBe(1.7);
    expect(parseNumericGradeInput(" 2.3 ")).toBe(2.3);
    expect(parseNumericGradeInput("1,7abc")).toBeNull();
    expect(isValidNumericGrade(parseNumericGradeInput("5,1"))).toBe(false);
  });

  it("liest currentTarget bevor ein verzögerter State-Updater ausgeführt wird", () => {
    const queued: { recipe?: (attempt: ExamAttempt) => ExamAttempt } = {};
    const eventBox: { currentTarget: { value: string } | null } = {
      currentTarget: { value: "1,7" },
    };

    updateAttemptFromValue(
      eventBox as { currentTarget: { value: string } },
      (recipe) => { queued.recipe = recipe; },
      (attempt, value) => ({
        ...attempt,
        numericGrade: parseNumericGradeInput(value),
      }),
    );

    // Mirrors React's event lifecycle after the handler has returned.
    eventBox.currentTarget = null;
    expect(queued.recipe).toBeDefined();
    if (!queued.recipe) throw new Error("Der State-Updater wurde nicht vorgemerkt.");
    const updated = queued.recipe(createExamAttempt());
    expect(updated.numericGrade).toBe(1.7);
  });

  it("sichert Checkboxwerte ebenfalls vor dem verzögerten Update", () => {
    const queued: { recipe?: (attempt: ExamAttempt) => ExamAttempt } = {};
    const eventBox: { currentTarget: { checked: boolean } | null } = {
      currentTarget: { checked: true },
    };
    const attempt = {
      ...createExamAttempt(),
      checklist: [{ id: "task", text: "Lernen", completed: false }],
    };

    updateAttemptFromChecked(
      eventBox as { currentTarget: { checked: boolean } },
      (recipe) => { queued.recipe = recipe; },
      (current, checked) => ({
        ...current,
        checklist: current.checklist.map((item) => ({ ...item, completed: checked })),
      }),
    );

    eventBox.currentTarget = null;
    expect(queued.recipe).toBeDefined();
    if (!queued.recipe) throw new Error("Der State-Updater wurde nicht vorgemerkt.");
    expect(queued.recipe(attempt).checklist[0]?.completed).toBe(true);
  });

  it("bewahrt bestehendes Ergebnis und Verbesserungsversuch getrennt", () => {
    const first = createExamAttempt({
      type: "FIRST",
      numericGrade: 2.3,
      idFactory: () => "first",
    });
    const improvement = createExamAttempt({
      type: "IMPROVEMENT",
      numericGrade: 1.7,
      idFactory: () => "improvement",
    });
    const draft = {
      ...plannedModule([first, improvement]),
      effectiveAttemptId: improvement.id,
    };

    const saved = finalizeAssessmentDraft(draft, null);
    expect(saved.examAttempts.map((attempt) => attempt.id)).toEqual(["first", "improvement"]);
    expect(saved.effectiveAttemptId).toBe("improvement");
  });

  it("persistiert den automatisch vorbereiteten Erstversuch nicht unverändert", () => {
    const empty = createExamAttempt({ idFactory: () => "transient" });
    const saved = finalizeAssessmentDraft(plannedModule([empty]), empty.id);
    expect(saved.examAttempts).toEqual([]);
    expect(saved.effectiveAttemptId).toBeNull();
  });
});
