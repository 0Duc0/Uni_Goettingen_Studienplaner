mod commands;
mod error;
mod model;
mod persistence;

use commands::AppState;
use error::AppError;
use persistence::Persistence;
use tauri::{Manager, Runtime};

fn initialise_storage<R: Runtime>(app: &tauri::AppHandle<R>) -> Result<Persistence, AppError> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| AppError::AppData(error.to_string()))?;
    Persistence::new(root)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let storage = initialise_storage(app.handle())?;
            app.manage(AppState::new(storage));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_plans,
            commands::create_plan,
            commands::load_plan,
            commands::save_plan,
            commands::duplicate_plan,
            commands::delete_plan,
            commands::import_plan,
            commands::export_plan,
            commands::list_recovery_snapshots,
            commands::restore_recovery_snapshot,
            commands::get_settings,
            commands::save_settings,
            commands::get_storage_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
