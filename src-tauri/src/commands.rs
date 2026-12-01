use crate::{
    error::{AppError, CommandResult},
    model::{
        AppSettings, CreatePlanRequest, DuplicatePlanRequest, ImportPlanRequest, PlanExport,
        PlanSummary, RecoverySnapshotSummary, StorageInfo, StudyPlan,
    },
    persistence::Persistence,
};
use std::sync::{Mutex, MutexGuard};
use tauri::State;

pub struct AppState {
    persistence: Mutex<Persistence>,
}

impl AppState {
    pub fn new(persistence: Persistence) -> Self {
        Self {
            persistence: Mutex::new(persistence),
        }
    }

    fn storage(&self) -> Result<MutexGuard<'_, Persistence>, AppError> {
        self.persistence.lock().map_err(|_| AppError::StorageBusy)
    }
}

// Dateizugriffe laufen auf Tauri-Workern. Der Mutex serialisiert sie weiterhin.
#[tauri::command(async)]
pub fn list_plans(state: State<'_, AppState>) -> CommandResult<Vec<PlanSummary>> {
    state.storage()?.list_plans().map_err(Into::into)
}

#[tauri::command(async)]
pub fn create_plan(
    request: CreatePlanRequest,
    state: State<'_, AppState>,
) -> CommandResult<StudyPlan> {
    state.storage()?.create_plan(request).map_err(Into::into)
}

#[tauri::command(async)]
pub fn load_plan(plan_id: String, state: State<'_, AppState>) -> CommandResult<StudyPlan> {
    state.storage()?.load_plan(&plan_id).map_err(Into::into)
}

#[tauri::command(async)]
pub fn save_plan(plan: StudyPlan, state: State<'_, AppState>) -> CommandResult<StudyPlan> {
    state.storage()?.save_plan(plan).map_err(Into::into)
}

#[tauri::command(async)]
pub fn duplicate_plan(
    request: DuplicatePlanRequest,
    state: State<'_, AppState>,
) -> CommandResult<StudyPlan> {
    state.storage()?.duplicate_plan(request).map_err(Into::into)
}

#[tauri::command(async)]
pub fn delete_plan(plan_id: String, state: State<'_, AppState>) -> CommandResult<()> {
    state.storage()?.delete_plan(&plan_id).map_err(Into::into)
}

#[tauri::command(async)]
pub fn import_plan(
    request: ImportPlanRequest,
    state: State<'_, AppState>,
) -> CommandResult<StudyPlan> {
    state.storage()?.import_plan(request).map_err(Into::into)
}

#[tauri::command(async)]
pub fn export_plan(plan_id: String, state: State<'_, AppState>) -> CommandResult<PlanExport> {
    state.storage()?.export_plan(&plan_id).map_err(Into::into)
}

#[tauri::command(async)]
pub fn list_recovery_snapshots(
    plan_id: String,
    state: State<'_, AppState>,
) -> CommandResult<Vec<RecoverySnapshotSummary>> {
    state
        .storage()?
        .list_recovery_snapshots(&plan_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
pub fn restore_recovery_snapshot(
    plan_id: String,
    snapshot_id: String,
    state: State<'_, AppState>,
) -> CommandResult<StudyPlan> {
    state
        .storage()?
        .restore_recovery_snapshot(&plan_id, &snapshot_id)
        .map_err(Into::into)
}

#[tauri::command(async)]
pub fn get_settings(state: State<'_, AppState>) -> CommandResult<AppSettings> {
    state.storage()?.load_settings().map_err(Into::into)
}

#[tauri::command(async)]
pub fn save_settings(
    settings: AppSettings,
    state: State<'_, AppState>,
) -> CommandResult<AppSettings> {
    state.storage()?.save_settings(settings).map_err(Into::into)
}

#[tauri::command(async)]
pub fn get_storage_info(state: State<'_, AppState>) -> CommandResult<StorageInfo> {
    Ok(state.storage()?.storage_info())
}
