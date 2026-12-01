import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { open as openFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { createStudyPlan } from "../domain/factories";
import type { ProgrammeSelection, StudyPeriod, StudyPlan } from "../domain/models";
import { cloneSerializable, createLocalId } from "../utils/platform";

const BROWSER_PLANS_KEY = "studienplaner.plans.v1";
const BROWSER_SETTINGS_KEY = "studienplaner.settings.v1";
const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

export interface PlanSummary {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: string;
  readonly semesterCount: number;
  readonly totalCredits: number;
  readonly isValid: boolean;
  readonly isDeleted?: boolean;
  readonly error?: string;
}

export interface CreatePlanRequest {
  readonly name: string;
  readonly programme?: ProgrammeSelection | null;
  readonly studyStart?: StudyPeriod;
  readonly semesterCount?: number;
}

export interface AppSettings {
  readonly schemaVersion: 1;
  readonly theme: "system" | "light" | "dark";
  readonly locale: string;
  readonly recoveryEnabled: boolean;
  readonly recoveryRetentionDays: number;
  readonly lastPlanId: string | null;
  readonly uiScale: number;
  readonly reducedMotion: boolean;
  readonly automaticUpdateChecks: boolean;
}

export interface RecoverySnapshotSummary {
  readonly id: string;
  readonly planId: string;
  readonly createdAt: string;
  readonly sizeBytes: number;
}

export interface StorageInfo {
  readonly dataDirectory: string;
  readonly currentPlanSchema: number;
  readonly maxInputBytes: number;
  readonly maxRecoverySnapshots: number;
}

export interface CommandError {
  readonly code: string;
  readonly message: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  schemaVersion: 1,
  theme: "system",
  locale: "de",
  recoveryEnabled: true,
  recoveryRetentionDays: 7,
  lastPlanId: null,
  uiScale: 1,
  reducedMotion: false,
  automaticUpdateChecks: false,
};

function browserPlans(): StudyPlan[] {
  try {
    const raw = localStorage.getItem(BROWSER_PLANS_KEY);
    return raw ? (JSON.parse(raw) as StudyPlan[]) : [];
  } catch {
    return [];
  }
}

function storeBrowserPlans(plans: readonly StudyPlan[]): void {
  localStorage.setItem(BROWSER_PLANS_KEY, JSON.stringify(plans));
}

export function toPlanSummary(plan: StudyPlan): PlanSummary {
  return {
    id: plan.id,
    name: plan.name,
    updatedAt: plan.updatedAt,
    semesterCount: plan.semesters.length,
    totalCredits: plan.semesters.flatMap((semester) => semester.modules).reduce((sum, module) => sum + module.module.credits, 0),
    isValid: true,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as CommandError).message);
  }
  return String(error);
}

async function readBoundedImport(path: string): Promise<string> {
  const file = await openFile(path, { read: true });
  try {
    const info = await file.stat();
    if (!info.isFile) throw new Error("Bitte wähle eine reguläre JSON-Datei aus.");
    if (info.size > MAX_IMPORT_BYTES) throw new Error("Die Importdatei ist größer als 8 MB.");

    // Derselbe offene Handle wird für Metadaten und Lesen verwendet. Das verhindert,
    // dass ein Dateiaustausch zwischen Prüfung und Lesen das Speicherlimit umgeht.
    const bytes = new Uint8Array(MAX_IMPORT_BYTES + 1);
    let offset = 0;
    while (offset < bytes.byteLength) {
      const end = Math.min(offset + 64 * 1024, bytes.byteLength);
      const count = await file.read(bytes.subarray(offset, end));
      if (count === null || count === 0) break;
      offset += count;
    }
    if (offset > MAX_IMPORT_BYTES) throw new Error("Die Importdatei ist größer als 8 MB.");
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset));
    } catch {
      throw new Error("Die Importdatei ist keine gültige UTF-8-Textdatei.");
    }
  } finally {
    await file.close();
  }
}

async function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new Error(errorMessage(error));
  }
}

export async function listPlans(): Promise<PlanSummary[]> {
  if (isTauri()) return call<PlanSummary[]>("list_plans");
  return browserPlans().map(toPlanSummary).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export async function createPlan(request: CreatePlanRequest): Promise<StudyPlan> {
  if (isTauri()) return call<StudyPlan>("create_plan", { request });
  const plan = createStudyPlan({
    name: request.name,
    programmeSelection: request.programme ?? null,
    studyStart: request.studyStart,
    semesterCount: request.semesterCount,
  });
  storeBrowserPlans([...browserPlans(), plan]);
  return plan;
}

export async function loadPlan(planId: string): Promise<StudyPlan> {
  if (isTauri()) return call<StudyPlan>("load_plan", { planId });
  const plan = browserPlans().find((entry) => entry.id === planId);
  if (!plan) throw new Error("Der Studienplan wurde nicht gefunden.");
  return plan;
}

export async function savePlan(plan: StudyPlan): Promise<StudyPlan> {
  if (isTauri()) return call<StudyPlan>("save_plan", { plan });
  const updated = { ...plan, updatedAt: new Date().toISOString() };
  const plans = browserPlans();
  const index = plans.findIndex((entry) => entry.id === plan.id);
  if (index >= 0) plans[index] = updated;
  else plans.push(updated);
  storeBrowserPlans(plans);
  return updated;
}

export async function duplicatePlan(planId: string, name?: string): Promise<StudyPlan> {
  if (isTauri()) return call<StudyPlan>("duplicate_plan", { request: { planId, name } });
  const source = await loadPlan(planId);
  const timestamp = new Date().toISOString();
  const duplicate: StudyPlan = {
    ...cloneSerializable(source),
    id: createLocalId("plan", true),
    name: name?.trim() || `${source.name} (Kopie)`,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  storeBrowserPlans([...browserPlans(), duplicate]);
  return duplicate;
}

export async function deletePlan(planId: string): Promise<void> {
  if (isTauri()) {
    await call<void>("delete_plan", { planId });
    return;
  }
  storeBrowserPlans(browserPlans().filter((plan) => plan.id !== planId));
}

export async function getSettings(): Promise<AppSettings> {
  if (isTauri()) return call<AppSettings>("get_settings");
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(BROWSER_SETTINGS_KEY) ?? "{}") as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  if (isTauri()) return call<AppSettings>("save_settings", { settings });
  localStorage.setItem(BROWSER_SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}

export async function exportPlanToFile(planId: string): Promise<boolean> {
  const exported = isTauri()
    ? await call<{ fileName: string; json: string }>("export_plan", { planId })
    : { fileName: `${(await loadPlan(planId)).name}.studienplan.json`, json: JSON.stringify(await loadPlan(planId), null, 2) };
  if (isTauri()) {
    const path = await save({
      title: "Studienplan exportieren",
      defaultPath: exported.fileName,
      filters: [{ name: "Studienplan", extensions: ["json"] }],
    });
    if (!path) return false;
    await writeTextFile(path, exported.json);
    return true;
  }
  const blob = new Blob([exported.json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = exported.fileName;
  anchor.click();
  URL.revokeObjectURL(url);
  return true;
}

export async function importPlanFromFile(): Promise<StudyPlan | null> {
  if (isTauri()) {
    const path = await open({
      title: "Studienplan importieren",
      multiple: false,
      directory: false,
      filters: [{ name: "Studienplan", extensions: ["json"] }],
    });
    if (!path || Array.isArray(path)) return null;
    const json = await readBoundedImport(path);
    return call<StudyPlan>("import_plan", { request: { json } });
  }
  throw new Error("Der validierte Import steht nur in der installierten Desktop-App zur Verfügung.");
}

export async function listRecoverySnapshots(planId: string): Promise<RecoverySnapshotSummary[]> {
  return isTauri() ? call<RecoverySnapshotSummary[]>("list_recovery_snapshots", { planId }) : [];
}

export async function restoreRecoverySnapshot(planId: string, snapshotId: string): Promise<StudyPlan> {
  if (!isTauri()) throw new Error("Wiederherstellungspunkte stehen nur in der Desktop-App zur Verfügung.");
  return call<StudyPlan>("restore_recovery_snapshot", { planId, snapshotId });
}

export async function getStorageInfo(): Promise<StorageInfo> {
  if (isTauri()) return call<StorageInfo>("get_storage_info");
  return { dataDirectory: "Browser-Speicher (Vorschau)", currentPlanSchema: 1, maxInputBytes: MAX_IMPORT_BYTES, maxRecoverySnapshots: 0 };
}
