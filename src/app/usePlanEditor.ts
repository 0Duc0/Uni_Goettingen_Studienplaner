import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findDuplicateModule } from "../domain/duplicates";
import { movePlannedModule, type SemesterMove } from "../domain/semester-planning";
import { PlanSaveQueue } from "../services/plan-save-queue";
import {
  createPlannedModule,
  createSemester,
  renumberSemesters,
} from "../domain/factories";
import type {
  CourseModule,
  ExamAttempt,
  PlannedModule,
  ProgrammeV3,
  Semester,
  SemesterKind,
  StudyPeriod,
  StudyPlan,
} from "../domain/models";

const HISTORY_LIMIT = 80;
const MAX_PLAN_MODULES = 5_000;
const MAX_PERSISTED_PLAN_BYTES = 8 * 1024 * 1024;

export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

interface EditorState {
  readonly plan: StudyPlan | null;
  readonly past: readonly StudyPlan[];
  readonly future: readonly StudyPlan[];
  readonly saveStatus: SaveStatus;
  readonly saveError: string | null;
}

export interface AddModuleResult {
  readonly ok: boolean;
  readonly duplicate?: ReturnType<typeof findDuplicateModule>;
}

export interface PlanEditorOptions {
  readonly onSave?: (plan: StudyPlan) => Promise<void>;
  readonly saveDelayMs?: number;
}

function now(): string {
  return new Date().toISOString();
}

function touch(plan: StudyPlan): StudyPlan {
  return { ...plan, updatedAt: now() };
}

function planModuleCount(plan: StudyPlan): number {
  return plan.customModules.length
    + plan.semesters.reduce((count, semester) => count + semester.modules.length, 0);
}

function fittingCustomModules(plan: StudyPlan, modules: readonly CourseModule[]): readonly CourseModule[] {
  const available = Math.max(0, MAX_PLAN_MODULES - planModuleCount(plan));
  let low = 0;
  let high = Math.min(available, modules.length);
  const encoder = new TextEncoder();
  while (low < high) {
    const candidateCount = Math.ceil((low + high) / 2);
    const candidate = {
      ...plan,
      customModules: [...plan.customModules, ...modules.slice(0, candidateCount)],
    };
    const bytes = encoder.encode(JSON.stringify(candidate, null, 2)).byteLength + 1;
    if (bytes <= MAX_PERSISTED_PLAN_BYTES) low = candidateCount;
    else high = candidateCount - 1;
  }
  return modules.slice(0, low);
}

export function usePlanEditor(options: PlanEditorOptions = {}) {
  const [state, setState] = useState<EditorState>({
    plan: null,
    past: [],
    future: [],
    saveStatus: "idle",
    saveError: null,
  });
  const stateRef = useRef(state);
  const saveQueue = useRef(new PlanSaveQueue());
  const saveDelay = options.saveDelayMs ?? 650;

  const updateState = useCallback((update: (current: EditorState) => EditorState) => {
    const current = stateRef.current;
    const next = update(current);
    if (next === current) return;
    stateRef.current = next;
    setState(next);
  }, []);

  const persistSnapshot = useCallback(async (plan: StudyPlan) => {
    if (!options.onSave || stateRef.current.plan !== plan || stateRef.current.saveStatus === "saved") return;
    updateState((current) => ({ ...current, saveStatus: "saving", saveError: null }));
    try {
      await saveQueue.current.save(plan, options.onSave);
      updateState((current) => current.plan === plan ? { ...current, saveStatus: "saved", saveError: null } : current);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      updateState((current) => current.plan === plan ? { ...current, saveStatus: "error", saveError: message } : current);
      throw error;
    }
  }, [options.onSave, updateState]);

  const flush = useCallback(async () => {
    let latest = stateRef.current;
    while (latest.plan && latest.saveStatus !== "saved" && latest.saveStatus !== "idle") {
      const snapshot = latest.plan;
      try {
        await persistSnapshot(snapshot);
      } catch (error) {
        if (stateRef.current.plan === snapshot) throw error;
      }
      if (stateRef.current.plan === snapshot) return;
      latest = stateRef.current;
    }
  }, [persistSnapshot]);

  const loadPlan = useCallback((plan: StudyPlan | null) => {
    updateState(() => ({
      plan,
      past: [],
      future: [],
      saveStatus: plan ? "saved" : "idle",
      saveError: null,
    }));
  }, [updateState]);

  const commit = useCallback((recipe: (current: StudyPlan) => StudyPlan) => {
    updateState((current) => {
      if (!current.plan) return current;
      const candidate = recipe(current.plan);
      if (candidate === current.plan) return current;
      const next = touch(candidate);
      return {
        plan: next,
        past: [...current.past, current.plan].slice(-HISTORY_LIMIT),
        future: [],
        saveStatus: "dirty",
        saveError: null,
      };
    });
  }, [updateState]);

  const undo = useCallback(() => {
    updateState((current) => {
      const previous = current.past[current.past.length - 1];
      if (!current.plan || !previous) return current;
      return {
        plan: touch(previous),
        past: current.past.slice(0, -1),
        future: [current.plan, ...current.future].slice(0, HISTORY_LIMIT),
        saveStatus: "dirty",
        saveError: null,
      };
    });
  }, [updateState]);

  const redo = useCallback(() => {
    updateState((current) => {
      const next = current.future[0];
      if (!current.plan || !next) return current;
      return {
        plan: touch(next),
        past: [...current.past, current.plan].slice(-HISTORY_LIMIT),
        future: current.future.slice(1),
        saveStatus: "dirty",
        saveError: null,
      };
    });
  }, [updateState]);

  const addModule = useCallback(
    (
      module: CourseModule,
      semesterId: string,
      programme?: Pick<ProgrammeV3, "moduleEquivalences"> | null,
      areaId?: string | null,
    ): AddModuleResult => {
      const current = stateRef.current.plan;
      if (!current) return { ok: false };
      const duplicate = findDuplicateModule(current, module, programme);
      if (duplicate) return { ok: false, duplicate };
      if (!current.semesters.some((semester) => semester.id === semesterId)) {
        return { ok: false };
      }
      const planned = createPlannedModule(module, areaId !== undefined ? { assignedAreaId: areaId, assignmentMode: "MANUAL" } : {});
      commit((plan) => ({
        ...plan,
        semesters: plan.semesters.map((semester) =>
          semester.id === semesterId
            ? { ...semester, modules: [...semester.modules, planned] }
            : semester,
        ),
      }));
      return { ok: true };
    },
    [commit],
  );

  const moveModule = useCallback(
    (move: SemesterMove) => {
      commit((plan) => movePlannedModule(plan, move));
    },
    [commit],
  );

  const removeModule = useCallback(
    (plannedModuleId: string) => {
      commit((plan) => ({
        ...plan,
        semesters: plan.semesters.map((semester) => ({
          ...semester,
          modules: semester.modules.filter((module) => module.id !== plannedModuleId),
        })),
      }));
    },
    [commit],
  );

  const updatePlannedModule = useCallback(
    (plannedModuleId: string, recipe: (module: PlannedModule) => PlannedModule) => {
      commit((plan) => ({
        ...plan,
        semesters: plan.semesters.map((semester) => ({
          ...semester,
          modules: semester.modules.map((module) =>
            module.id === plannedModuleId ? recipe(module) : module,
          ),
        })),
      }));
    },
    [commit],
  );

  const addExamAttempt = useCallback(
    (plannedModuleId: string, attempt: ExamAttempt, effective = false) => {
      updatePlannedModule(plannedModuleId, (module) => ({
        ...module,
        examAttempts: [...module.examAttempts, attempt],
        effectiveAttemptId: effective ? attempt.id : module.effectiveAttemptId,
      }));
    },
    [updatePlannedModule],
  );

  const updateExamAttempt = useCallback(
    (plannedModuleId: string, attempt: ExamAttempt) => {
      updatePlannedModule(plannedModuleId, (module) => ({
        ...module,
        examAttempts: module.examAttempts.map((current) =>
          current.id === attempt.id ? attempt : current,
        ),
      }));
    },
    [updatePlannedModule],
  );

  const removeExamAttempt = useCallback(
    (plannedModuleId: string, attemptId: string) => {
      updatePlannedModule(plannedModuleId, (module) => ({
        ...module,
        examAttempts: module.examAttempts.filter((attempt) => attempt.id !== attemptId),
        effectiveAttemptId:
          module.effectiveAttemptId === attemptId ? null : module.effectiveAttemptId,
      }));
    },
    [updatePlannedModule],
  );

  const addSemester = useCallback(
    (afterSemesterId: string | null, kind: SemesterKind = "REGULAR") => {
      commit((plan) => {
        const index = afterSemesterId
          ? Math.max(0, plan.semesters.findIndex((semester) => semester.id === afterSemesterId) + 1)
          : plan.semesters.length;
        const semester = createSemester({
          kind,
          studyStart: plan.studyStart,
          visualIndex: index,
          subjectSemesterNumber: plan.semesters.filter((item) => item.kind === "REGULAR").length + 1,
        });
        const semesters = [...plan.semesters];
        semesters.splice(index, 0, semester);
        return { ...plan, semesters: renumberSemesters(semesters, plan.studyStart, plan) };
      });
    },
    [commit],
  );

  const updateSemester = useCallback(
    (semesterId: string, recipe: (semester: Semester) => Semester) => {
      commit((plan) => ({
        ...plan,
        semesters: renumberSemesters(
          plan.semesters.map((semester) =>
            semester.id === semesterId ? recipe(semester) : semester,
          ),
          plan.studyStart,
          plan,
        ),
      }));
    },
    [commit],
  );

  const moveSemester = useCallback(
    (semesterId: string, offset: -1 | 1) => {
      commit((plan) => {
        const from = plan.semesters.findIndex((semester) => semester.id === semesterId);
        const to = from + offset;
        if (from < 0 || to < 0 || to >= plan.semesters.length) return plan;
        const semesters = [...plan.semesters];
        const [moving] = semesters.splice(from, 1);
        if (!moving) return plan;
        semesters.splice(to, 0, moving);
        return { ...plan, semesters: renumberSemesters(semesters, plan.studyStart, plan) };
      });
    },
    [commit],
  );

  const removeSemester = useCallback(
    (semesterId: string, moveModulesToSemesterId?: string) => {
      commit((plan) => {
        if (plan.semesters.length <= 1) return plan;
        const removed = plan.semesters.find((semester) => semester.id === semesterId);
        if (!removed) return plan;
        let semesters = plan.semesters.filter((semester) => semester.id !== semesterId);
        if (removed.modules.length && moveModulesToSemesterId) {
          if (!semesters.some((semester) => semester.id === moveModulesToSemesterId)) return plan;
          semesters = semesters.map((semester) =>
            semester.id === moveModulesToSemesterId
              ? { ...semester, modules: [...semester.modules, ...removed.modules] }
              : semester,
          );
        }
        return { ...plan, semesters: renumberSemesters(semesters, plan.studyStart, plan) };
      });
    },
    [commit],
  );

  const updateMetadata = useCallback(
    (value: { name?: string; studyStart?: StudyPeriod }) => {
      commit((plan) => {
        const studyStart = value.studyStart ?? plan.studyStart;
        return {
          ...plan,
          name: value.name?.trim() || plan.name,
          studyStart,
          semesters:
            studyStart === plan.studyStart
              ? plan.semesters
              : renumberSemesters(plan.semesters, studyStart, plan),
        };
      });
    },
    [commit],
  );

  const addCustomModules = useCallback(
    (modules: readonly CourseModule[]): number => {
      const current = stateRef.current.plan;
      if (!current || modules.length === 0) return 0;
      const accepted = fittingCustomModules(current, modules);
      if (accepted.length === 0) return 0;
      commit((plan) => ({ ...plan, customModules: [...plan.customModules, ...accepted] }));
      return accepted.length;
    },
    [commit],
  );

  const addCustomModule = useCallback(
    (module: CourseModule): boolean => addCustomModules([module]) === 1,
    [addCustomModules],
  );

  const deleteCustomModule = useCallback(
    (moduleId: string) => {
      commit((plan) => ({
        ...plan,
        customModules: plan.customModules.filter((module) => module.id !== moduleId),
      }));
    },
    [commit],
  );

  useEffect(() => {
    if (!state.plan || state.saveStatus !== "dirty" || !options.onSave) return;
    const plan = state.plan;
    const timer = window.setTimeout(() => {
      void persistSnapshot(plan).catch(() => undefined);
    }, saveDelay);
    return () => window.clearTimeout(timer);
  }, [options.onSave, persistSnapshot, saveDelay, state.plan, state.saveStatus]);

  return useMemo(
    () => ({
      ...state,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      loadPlan,
      flush,
      commit,
      undo,
      redo,
      addModule,
      moveModule,
      removeModule,
      updatePlannedModule,
      addExamAttempt,
      updateExamAttempt,
      removeExamAttempt,
      addSemester,
      updateSemester,
      moveSemester,
      removeSemester,
      updateMetadata,
      addCustomModule,
      addCustomModules,
      deleteCustomModule,
    }),
    [
      state,
      loadPlan,
      flush,
      commit,
      undo,
      redo,
      addModule,
      moveModule,
      removeModule,
      updatePlannedModule,
      addExamAttempt,
      updateExamAttempt,
      removeExamAttempt,
      addSemester,
      updateSemester,
      moveSemester,
      removeSemester,
      updateMetadata,
      addCustomModule,
      addCustomModules,
      deleteCustomModule,
    ],
  );
}
