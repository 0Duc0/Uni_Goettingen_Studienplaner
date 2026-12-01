use crate::{
    error::{AppError, AppResult},
    model::{
        AppSettings, CURRENT_PLAN_SCHEMA, CURRENT_SETTINGS_SCHEMA, CreatePlanRequest,
        DuplicatePlanRequest, ImportPlanRequest, MAX_INPUT_BYTES, MAX_PLAN_NAME_CHARS,
        PLAN_FILE_SUFFIX, PlanExport, PlanSummary, RecoverySnapshotSummary, StorageInfo, StudyPlan,
        now_timestamp, safe_export_stem, validate_plan_id, validate_snapshot_id,
    },
};
use chrono::{DateTime, Duration as ChronoDuration, SecondsFormat, Utc};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    time::SystemTime,
};
use tempfile::Builder;
use uuid::Uuid;

pub const MAX_RECOVERY_SNAPSHOTS: usize = 10;
const SETTINGS_FILE_NAME: &str = "settings.json";
const MAX_SETTINGS_BYTES: u64 = 256 * 1024;

#[derive(Debug)]
pub struct Persistence {
    root: PathBuf,
    plans_directory: PathBuf,
    recovery_directory: PathBuf,
    settings_path: PathBuf,
}

struct RecoveryEntry {
    id: String,
    path: PathBuf,
    modified: SystemTime,
    size_bytes: u64,
}

impl Persistence {
    pub fn new(root: PathBuf) -> AppResult<Self> {
        let plans_directory = root.join("plans");
        let recovery_directory = root.join("recovery");
        create_private_directory(&root)?;
        create_private_directory(&plans_directory)?;
        create_private_directory(&recovery_directory)?;
        Ok(Self {
            settings_path: root.join(SETTINGS_FILE_NAME),
            root,
            plans_directory,
            recovery_directory,
        })
    }

    pub fn storage_info(&self) -> StorageInfo {
        StorageInfo {
            data_directory: self.root.to_string_lossy().into_owned(),
            current_plan_schema: CURRENT_PLAN_SCHEMA,
            max_input_bytes: MAX_INPUT_BYTES,
            max_recovery_snapshots: MAX_RECOVERY_SNAPSHOTS,
        }
    }

    pub fn list_plans(&self) -> AppResult<Vec<PlanSummary>> {
        let entries = fs::read_dir(&self.plans_directory)
            .map_err(|error| AppError::io("Planordner lesen", &self.plans_directory, error))?;
        let mut plans = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|error| {
                AppError::io("Eintrag im Planordner lesen", &self.plans_directory, error)
            })?;
            let file_type = entry
                .file_type()
                .map_err(|error| AppError::io("Dateityp lesen", entry.path(), error))?;
            if !file_type.is_file() {
                continue;
            }
            let file_name = entry.file_name().to_string_lossy().into_owned();
            let Some(id) = file_name.strip_suffix(PLAN_FILE_SUFFIX) else {
                continue;
            };
            if validate_plan_id(id).is_err() {
                continue;
            }
            match self.read_plan_path(&entry.path(), id) {
                Ok(plan) => plans.push(PlanSummary::from_plan(&plan)),
                Err(error) => plans.push(PlanSummary {
                    id: id.to_owned(),
                    name: "Beschädigter Studienplan".to_owned(),
                    updated_at: file_modified_timestamp(&entry.path()).unwrap_or_default(),
                    semester_count: 0,
                    total_credits: 0.0,
                    is_valid: false,
                    is_deleted: false,
                    error: Some(error.to_string()),
                }),
            }
        }
        plans.extend(self.list_deleted_plans()?);
        plans.sort_by(|left, right| {
            right
                .updated_at
                .cmp(&left.updated_at)
                .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
        });
        Ok(plans)
    }

    fn list_deleted_plans(&self) -> AppResult<Vec<PlanSummary>> {
        let retention_days = self
            .load_settings()
            .unwrap_or_default()
            .recovery_retention_days;
        let cutoff = recovery_cutoff(retention_days);
        let entries = fs::read_dir(&self.recovery_directory).map_err(|error| {
            AppError::io("Recovery-Ordner lesen", &self.recovery_directory, error)
        })?;
        let mut plans = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|error| {
                AppError::io("Recovery-Eintrag lesen", &self.recovery_directory, error)
            })?;
            if !entry
                .file_type()
                .map_err(|error| AppError::io("Recovery-Dateityp lesen", entry.path(), error))?
                .is_dir()
            {
                continue;
            }
            let plan_id = entry.file_name().to_string_lossy().into_owned();
            if validate_plan_id(&plan_id).is_err() {
                continue;
            }
            let path = self.plan_path(&plan_id)?;
            // Auch ein beschädigter Eintrag bleibt ein vorhandener Plan.
            if !matches!(fs::symlink_metadata(&path), Err(error) if error.kind() == io::ErrorKind::NotFound)
            {
                continue;
            }
            for entry in self
                .recovery_entries(&plan_id)?
                .into_iter()
                .take(MAX_RECOVERY_SNAPSHOTS)
            {
                if entry.modified < cutoff {
                    break;
                }
                if let Ok(plan) = self.read_plan_path(&entry.path, &plan_id) {
                    let mut summary = PlanSummary::from_plan(&plan);
                    summary.updated_at = system_time_timestamp(entry.modified);
                    summary.is_valid = false;
                    summary.is_deleted = true;
                    plans.push(summary);
                    break;
                }
            }
        }
        Ok(plans)
    }

    pub fn create_plan(&self, request: CreatePlanRequest) -> AppResult<StudyPlan> {
        let name = request.name.trim().to_owned();
        let semester_count = request.semester_count.unwrap_or(6);
        if !(1..=100).contains(&semester_count) {
            return Err(AppError::Validation(
                "Die Anzahl der Semester muss zwischen 1 und 100 liegen.".to_owned(),
            ));
        }
        let plan = StudyPlan::new(name, request.programme, request.study_start, semester_count);
        plan.validate()?;
        self.write_new_plan(&plan)?;
        Ok(plan)
    }

    pub fn load_plan(&self, plan_id: &str) -> AppResult<StudyPlan> {
        let path = self.plan_path(plan_id)?;
        self.read_plan_path(&path, plan_id)
    }

    pub fn save_plan(&self, mut plan: StudyPlan) -> AppResult<StudyPlan> {
        validate_plan_id(&plan.id)?;
        let path = self.plan_path(&plan.id)?;
        let existing = match self.read_plan_path(&path, &plan.id) {
            Ok(existing) => Some(existing),
            Err(AppError::NotFound) => None,
            Err(error) => return Err(error),
        };
        // Bei vorhandenen Plänen kommen Identität und Erstellzeit aus dem lokalen
        // Original. Neue, im TS-Domainmodell erzeugte UUID-Pläne werden ebenfalls
        // akzeptiert, solange die vollständige Validierung besteht.
        if let Some(existing) = &existing {
            plan.id = existing.id.clone();
            plan.created_at = existing.created_at.clone();
        }
        plan.schema_version = CURRENT_PLAN_SCHEMA;
        plan.updated_at = now_timestamp();
        plan.validate()?;

        if let Some(existing) = &existing {
            let settings = self.load_settings()?;
            if settings.recovery_enabled {
                self.write_recovery_snapshot(existing, settings.recovery_retention_days)?;
            }
        }
        self.write_plan_path(&path, &plan)?;
        Ok(plan)
    }

    pub fn duplicate_plan(&self, request: DuplicatePlanRequest) -> AppResult<StudyPlan> {
        let mut plan = self.load_plan(&request.plan_id)?;
        plan.id = crate::model::new_plan_id();
        const COPY_SUFFIX: &str = " – Kopie";
        plan.name = request.name.map_or_else(
            || {
                let base: String = plan
                    .name
                    .chars()
                    .take(MAX_PLAN_NAME_CHARS - COPY_SUFFIX.chars().count())
                    .collect();
                format!("{}{COPY_SUFFIX}", base.trim_end())
            },
            |name| name.trim().to_owned(),
        );
        let timestamp = now_timestamp();
        plan.created_at = timestamp.clone();
        plan.updated_at = timestamp;
        plan.validate()?;
        self.write_new_plan(&plan)?;
        Ok(plan)
    }

    pub fn delete_plan(&self, plan_id: &str) -> AppResult<()> {
        let path = self.plan_path(plan_id)?;
        let current = self.read_plan_path(&path, plan_id)?;
        let settings = self.load_settings()?;
        // Löschen bleibt rückholbar, auch wenn automatische Snapshots deaktiviert sind.
        self.write_recovery_snapshot(&current, settings.recovery_retention_days)?;
        fs::remove_file(&path).map_err(|error| AppError::io("Plan löschen", &path, error))?;
        sync_directory(&self.plans_directory)?;
        Ok(())
    }

    pub fn import_plan(&self, request: ImportPlanRequest) -> AppResult<StudyPlan> {
        if request.json.len() as u64 > MAX_INPUT_BYTES {
            return Err(AppError::InputTooLarge {
                max_bytes: MAX_INPUT_BYTES,
            });
        }
        self.import_plan_bytes(request.json.as_bytes(), request.name)
    }

    fn import_plan_bytes(&self, bytes: &[u8], name: Option<String>) -> AppResult<StudyPlan> {
        let mut plan = decode_imported_plan(bytes)?;
        if let Some(name) = name {
            plan.name = name.trim().to_owned();
        }
        let timestamp = now_timestamp();
        plan.created_at = timestamp.clone();
        plan.updated_at = timestamp;
        plan.schema_version = CURRENT_PLAN_SCHEMA;
        plan.validate()?;
        self.write_new_plan(&plan)?;
        Ok(plan)
    }

    pub fn export_plan(&self, plan_id: &str) -> AppResult<PlanExport> {
        let plan = self.load_plan(plan_id)?;
        let bytes = encode_json(&plan)?;
        let json = String::from_utf8(bytes).map_err(|error| {
            AppError::InvalidJson(format!(
                "UTF-8-Ausgabe konnte nicht erstellt werden: {error}"
            ))
        })?;
        Ok(PlanExport {
            file_name: format!("{}{}", safe_export_stem(&plan.name), PLAN_FILE_SUFFIX),
            json,
        })
    }

    pub fn list_recovery_snapshots(
        &self,
        plan_id: &str,
    ) -> AppResult<Vec<RecoverySnapshotSummary>> {
        validate_plan_id(plan_id)?;
        let settings = self.load_settings()?;
        let entries = self.prune_recovery(plan_id, settings.recovery_retention_days, None)?;
        let current_is_valid = !entries.is_empty() && self.load_plan(plan_id).is_ok();
        Ok(entries
            .into_iter()
            .filter(|entry| current_is_valid || self.read_plan_path(&entry.path, plan_id).is_ok())
            .map(|entry| RecoverySnapshotSummary {
                id: entry.id,
                plan_id: plan_id.to_owned(),
                created_at: system_time_timestamp(entry.modified),
                size_bytes: entry.size_bytes,
            })
            .collect())
    }

    pub fn restore_recovery_snapshot(
        &self,
        plan_id: &str,
        snapshot_id: &str,
    ) -> AppResult<StudyPlan> {
        validate_plan_id(plan_id)?;
        validate_snapshot_id(snapshot_id)?;
        let snapshot_path = self.snapshot_path(plan_id, snapshot_id)?;
        let mut restored = self.read_plan_path(&snapshot_path, plan_id)?;

        let current_path = self.plan_path(plan_id)?;
        let settings = self.load_settings()?;
        match self.read_plan_path(&current_path, plan_id) {
            Ok(current) => {
                self.write_recovery_snapshot(&current, settings.recovery_retention_days)?;
            }
            Err(AppError::NotFound) => {}
            Err(
                AppError::Validation(_)
                | AppError::InvalidJson(_)
                | AppError::InputTooLarge { .. }
                | AppError::UnsupportedSchema { .. },
            ) => {
                let damaged = File::open(&current_path).map_err(|error| {
                    AppError::io("Beschädigten Plan öffnen", &current_path, error)
                })?;
                let backup = self
                    .recovery_plan_directory(plan_id)?
                    .join("damaged")
                    .join(format!("{}{PLAN_FILE_SUFFIX}", Uuid::new_v4().simple()));
                atomic_write(&backup, damaged)?;
            }
            Err(error) => return Err(error),
        }
        restored.schema_version = CURRENT_PLAN_SCHEMA;
        restored.updated_at = now_timestamp();
        restored.validate()?;
        self.write_plan_path(&current_path, &restored)?;
        Ok(restored)
    }

    pub fn load_settings(&self) -> AppResult<AppSettings> {
        let bytes = match read_bounded(&self.settings_path, MAX_SETTINGS_BYTES) {
            Err(AppError::NotFound) => return Ok(AppSettings::default()),
            result => result?,
        };
        match decode_settings(&bytes) {
            Err(AppError::InvalidJson(_) | AppError::Validation(_)) => Ok(AppSettings::default()),
            result => result,
        }
    }

    pub fn save_settings(&self, mut settings: AppSettings) -> AppResult<AppSettings> {
        settings.validate()?;
        settings.schema_version = CURRENT_SETTINGS_SCHEMA;
        let bytes = encode_json_with_limit(&settings, MAX_SETTINGS_BYTES)?;
        match read_bounded(&self.settings_path, MAX_SETTINGS_BYTES) {
            Ok(original) => match decode_settings(&original) {
                Ok(_) => {}
                Err(AppError::InvalidJson(_) | AppError::Validation(_)) => {
                    let backup = self
                        .recovery_directory
                        .join("settings-damaged")
                        .join(format!("{}.json", Uuid::new_v4().simple()));
                    atomic_write(&backup, original.as_slice())?;
                }
                Err(error) => return Err(error),
            },
            Err(AppError::NotFound) => {}
            Err(error) => return Err(error),
        }
        atomic_write(&self.settings_path, bytes.as_slice())?;
        Ok(settings)
    }

    fn write_new_plan(&self, plan: &StudyPlan) -> AppResult<()> {
        let path = self.plan_path(&plan.id)?;
        if path.exists() {
            return Err(AppError::Validation(
                "Ein Plan mit dieser ID existiert bereits.".to_owned(),
            ));
        }
        self.write_plan_path(&path, plan)
    }

    fn read_plan_path(&self, path: &Path, plan_id: &str) -> AppResult<StudyPlan> {
        let bytes = read_bounded(path, MAX_INPUT_BYTES)?;
        let plan = decode_plan(&bytes)?;
        if plan.id != plan_id {
            return Err(AppError::Validation(
                "Die Plan-ID stimmt nicht mit der gespeicherten Datei überein.".to_owned(),
            ));
        }
        Ok(plan)
    }

    fn write_plan_path(&self, path: &Path, plan: &StudyPlan) -> AppResult<()> {
        plan.validate()?;
        let bytes = encode_json(plan)?;
        atomic_write(path, bytes.as_slice())
    }

    fn write_recovery_snapshot(&self, plan: &StudyPlan, retention_days: u16) -> AppResult<()> {
        let directory = self.recovery_plan_directory(&plan.id)?;
        create_private_directory(&directory)?;
        let timestamp_millis = Utc::now().timestamp_millis();
        let snapshot_id = format!("rec_{timestamp_millis:013}_{}", Uuid::new_v4().simple());
        let path = self.snapshot_path(&plan.id, &snapshot_id)?;
        self.write_plan_path(&path, plan)?;
        self.prune_recovery(&plan.id, retention_days, Some(&snapshot_id))?;
        Ok(())
    }

    fn recovery_entries(&self, plan_id: &str) -> AppResult<Vec<RecoveryEntry>> {
        let directory = self.recovery_plan_directory(plan_id)?;
        let entries = match fs::read_dir(&directory) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(AppError::io("Recovery-Ordner lesen", &directory, error)),
        };
        let mut snapshots = Vec::new();
        for entry in entries {
            let entry =
                entry.map_err(|error| AppError::io("Recovery-Eintrag lesen", &directory, error))?;
            if !entry
                .file_type()
                .map_err(|error| AppError::io("Recovery-Dateityp lesen", entry.path(), error))?
                .is_file()
            {
                continue;
            }
            let file_name = entry.file_name().to_string_lossy().into_owned();
            let Some(snapshot_id) = file_name.strip_suffix(PLAN_FILE_SUFFIX) else {
                continue;
            };
            if validate_snapshot_id(snapshot_id).is_err() {
                continue;
            }
            let metadata = entry
                .metadata()
                .map_err(|error| AppError::io("Recovery-Metadaten lesen", entry.path(), error))?;
            let modified = metadata
                .modified()
                .map_err(|error| AppError::io("Recovery-Zeitpunkt lesen", entry.path(), error))?;
            snapshots.push(RecoveryEntry {
                id: snapshot_id.to_owned(),
                path: entry.path(),
                modified,
                size_bytes: metadata.len(),
            });
        }
        snapshots.sort_by(|left, right| {
            right
                .modified
                .cmp(&left.modified)
                .then_with(|| right.id.cmp(&left.id))
        });
        Ok(snapshots)
    }

    fn prune_recovery(
        &self,
        plan_id: &str,
        retention_days: u16,
        protected_id: Option<&str>,
    ) -> AppResult<Vec<RecoveryEntry>> {
        let cutoff = recovery_cutoff(retention_days);
        let limit = MAX_RECOVERY_SNAPSHOTS - usize::from(protected_id.is_some());
        let mut retained = Vec::new();
        let mut kept = 0;
        let mut removed = false;
        for entry in self.recovery_entries(plan_id)? {
            if protected_id == Some(entry.id.as_str()) {
                retained.push(entry);
            } else if kept < limit && entry.modified >= cutoff {
                retained.push(entry);
                kept += 1;
            } else {
                fs::remove_file(&entry.path).map_err(|error| {
                    AppError::io("Alten Recovery-Punkt löschen", &entry.path, error)
                })?;
                removed = true;
            }
        }
        if removed {
            sync_directory(&self.recovery_plan_directory(plan_id)?)?;
        }
        Ok(retained)
    }

    fn plan_path(&self, plan_id: &str) -> AppResult<PathBuf> {
        validate_plan_id(plan_id)?;
        Ok(self
            .plans_directory
            .join(format!("{plan_id}{PLAN_FILE_SUFFIX}")))
    }

    fn recovery_plan_directory(&self, plan_id: &str) -> AppResult<PathBuf> {
        validate_plan_id(plan_id)?;
        Ok(self.recovery_directory.join(plan_id))
    }

    fn snapshot_path(&self, plan_id: &str, snapshot_id: &str) -> AppResult<PathBuf> {
        validate_snapshot_id(snapshot_id)?;
        Ok(self
            .recovery_plan_directory(plan_id)?
            .join(format!("{snapshot_id}{PLAN_FILE_SUFFIX}")))
    }
}

fn recovery_cutoff(retention_days: u16) -> SystemTime {
    (Utc::now() - ChronoDuration::days(i64::from(retention_days))).into()
}

fn decode_settings(bytes: &[u8]) -> AppResult<AppSettings> {
    let json_error = |error| AppError::InvalidJson(format!("Einstellungen: {error}"));
    // Eine neuere Version kann bereits andere Typen für bestehende Felder verwenden.
    let value: serde_json::Value = serde_json::from_slice(bytes).map_err(json_error)?;
    if let Some(found) = value
        .get("schemaVersion")
        .and_then(serde_json::Value::as_u64)
        && found > u64::from(CURRENT_SETTINGS_SCHEMA)
    {
        return Err(AppError::UnsupportedSchema {
            found,
            supported: CURRENT_SETTINGS_SCHEMA,
        });
    }
    let mut settings: AppSettings = serde_json::from_slice(bytes).map_err(json_error)?;
    if settings.schema_version == 0 {
        settings.schema_version = CURRENT_SETTINGS_SCHEMA;
    }
    settings.validate()?;
    Ok(settings)
}

fn decode_plan(bytes: &[u8]) -> AppResult<StudyPlan> {
    let mut plan: StudyPlan =
        serde_json::from_slice(bytes).map_err(|error| AppError::InvalidJson(error.to_string()))?;
    plan.normalize_loaded()?;
    Ok(plan)
}

fn decode_imported_plan(bytes: &[u8]) -> AppResult<StudyPlan> {
    let mut plan: StudyPlan =
        serde_json::from_slice(bytes).map_err(|error| AppError::InvalidJson(error.to_string()))?;
    if plan.schema_version > CURRENT_PLAN_SCHEMA {
        return Err(AppError::UnsupportedSchema {
            found: u64::from(plan.schema_version),
            supported: CURRENT_PLAN_SCHEMA,
        });
    }
    // Die importierte Datei bestimmt niemals den lokalen Dateinamen.
    plan.id = crate::model::new_plan_id();
    plan.normalize_loaded()?;
    Ok(plan)
}

fn encode_json<T: serde::Serialize>(value: &T) -> AppResult<Vec<u8>> {
    encode_json_with_limit(value, MAX_INPUT_BYTES)
}

fn encode_json_with_limit<T: serde::Serialize>(value: &T, limit: u64) -> AppResult<Vec<u8>> {
    let mut bytes = serde_json::to_vec_pretty(value)
        .map_err(|error| AppError::InvalidJson(error.to_string()))?;
    bytes.push(b'\n');
    if bytes.len() as u64 > limit {
        return Err(AppError::InputTooLarge { max_bytes: limit });
    }
    Ok(bytes)
}

fn read_bounded(path: &Path, maximum: u64) -> AppResult<Vec<u8>> {
    let file = File::open(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            AppError::NotFound
        } else {
            AppError::io("Datei öffnen", path, error)
        }
    })?;
    // Metadaten und Inhalt stammen vom selben offenen Handle. Dadurch kann ein
    // Pfadaustausch die Dateityp- oder Größenprüfung nicht umgehen.
    let metadata = file
        .metadata()
        .map_err(|error| AppError::io("Dateigröße lesen", path, error))?;
    if !metadata.is_file() {
        return Err(AppError::Validation(
            "Der ausgewählte Pfad ist keine reguläre Datei.".to_owned(),
        ));
    }
    if metadata.len() > maximum {
        return Err(AppError::InputTooLarge { max_bytes: maximum });
    }
    let mut reader = file.take(maximum + 1);
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    reader
        .read_to_end(&mut bytes)
        .map_err(|error| AppError::io("Datei lesen", path, error))?;
    if bytes.len() as u64 > maximum {
        return Err(AppError::InputTooLarge { max_bytes: maximum });
    }
    Ok(bytes)
}

fn atomic_write(path: &Path, mut source: impl Read) -> AppResult<()> {
    let parent = path.parent().ok_or_else(|| {
        AppError::Validation("Die Zieldatei hat keinen gültigen Elternordner.".to_owned())
    })?;
    create_private_directory(parent)?;
    let mut temporary = Builder::new()
        .prefix(".studienplan-")
        .suffix(".tmp")
        .tempfile_in(parent)
        .map_err(|error| AppError::io("Temporäre Datei erstellen", parent, error))?;
    io::copy(&mut source, &mut temporary)
        .map_err(|error| AppError::io("Temporäre Datei schreiben", path, error))?;
    temporary
        .flush()
        .map_err(|error| AppError::io("Temporäre Datei leeren", path, error))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| AppError::io("Temporäre Datei synchronisieren", path, error))?;
    temporary
        .persist(path)
        .map_err(|error| AppError::io("Datei atomar ersetzen", path, error.error))?;
    sync_directory(parent)
}

fn create_private_directory(path: &Path) -> AppResult<()> {
    fs::create_dir_all(path).map_err(|error| AppError::io("Datenordner erstellen", path, error))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o700))
            .map_err(|error| AppError::io("Datenordner absichern", path, error))?;
    }
    Ok(())
}

fn sync_directory(path: &Path) -> AppResult<()> {
    #[cfg(unix)]
    {
        File::open(path)
            .and_then(|directory| directory.sync_all())
            .map_err(|error| AppError::io("Datenordner synchronisieren", path, error))?;
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

fn system_time_timestamp(value: SystemTime) -> String {
    DateTime::<Utc>::from(value).to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn file_modified_timestamp(path: &Path) -> Option<String> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()
        .map(system_time_timestamp)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::StudyPeriod;
    use pretty_assertions::assert_eq;
    use serde_json::json;
    use tempfile::TempDir;

    fn storage() -> (TempDir, Persistence) {
        let temporary = TempDir::new().unwrap();
        let persistence = Persistence::new(temporary.path().join("app-data")).unwrap();
        (temporary, persistence)
    }

    fn create(storage: &Persistence, name: &str) -> StudyPlan {
        storage
            .create_plan(CreatePlanRequest {
                name: name.to_owned(),
                programme: None,
                study_start: StudyPeriod::default(),
                semester_count: Some(2),
            })
            .unwrap()
    }

    #[test]
    fn create_list_load_and_export_round_trip() {
        let (_temporary, storage) = storage();
        let plan = create(&storage, "Mein Plan");
        assert_eq!(storage.list_plans().unwrap().len(), 1);
        assert_eq!(storage.load_plan(&plan.id).unwrap(), plan);
        let exported = storage.export_plan(&plan.id).unwrap();
        assert_eq!(exported.file_name, "Mein Plan.studienplan.json");
        assert!(exported.json.contains("\"schemaVersion\": 1"));
    }

    #[test]
    fn save_accepts_new_plan_from_typescript_factory() {
        let (_temporary, storage) = storage();
        let mut plan = StudyPlan::new("Frontend-Plan".to_owned(), None, StudyPeriod::default(), 2);
        plan.id = "plan_550e8400-e29b-41d4-a716-446655440000".to_owned();
        let saved = storage.save_plan(plan).unwrap();
        assert_eq!(storage.load_plan(&saved.id).unwrap(), saved);
    }

    #[test]
    fn save_creates_bounded_recovery_history() {
        let (_temporary, storage) = storage();
        let mut plan = create(&storage, "Recovery-Test");
        for index in 0..14 {
            plan.name = format!("Recovery-Test {index}");
            plan = storage.save_plan(plan).unwrap();
        }
        let snapshots = storage.list_recovery_snapshots(&plan.id).unwrap();
        assert_eq!(snapshots.len(), MAX_RECOVERY_SNAPSHOTS);
    }

    #[test]
    fn restore_first_saves_current_state() {
        let (_temporary, storage) = storage();
        let mut plan = create(&storage, "Version A");
        plan.name = "Version B".to_owned();
        plan = storage.save_plan(plan).unwrap();
        let snapshot = storage
            .list_recovery_snapshots(&plan.id)
            .unwrap()
            .into_iter()
            .next()
            .unwrap();

        let restored = storage
            .restore_recovery_snapshot(&plan.id, &snapshot.id)
            .unwrap();
        assert_eq!(restored.name, "Version A");
        let names: Vec<_> = storage
            .list_recovery_snapshots(&plan.id)
            .unwrap()
            .into_iter()
            .map(|snapshot| {
                storage
                    .read_plan_path(
                        &storage.snapshot_path(&plan.id, &snapshot.id).unwrap(),
                        &plan.id,
                    )
                    .unwrap()
                    .name
            })
            .collect();
        assert!(names.contains(&"Version B".to_owned()));
    }

    #[test]
    fn import_replaces_untrusted_id_and_preserves_unknown_root_fields() {
        let (_temporary, storage) = storage();
        let source = json!({
            "schemaVersion": 1,
            "id": "../../escape",
            "name": "Import",
            "createdAt": "2026-01-01T00:00:00Z",
            "updatedAt": "2026-01-01T00:00:00Z",
            "programme": null,
            "studyStart": {"season": "WINTER", "year": 2026},
            "semesters": [],
            "customModules": [],
            "futureField": {"kept": true}
        });
        let imported = storage
            .import_plan(ImportPlanRequest {
                json: serde_json::to_string(&source).unwrap(),
                name: None,
            })
            .unwrap();
        assert_ne!(imported.id, "../../escape");
        assert_eq!(imported.extra["futureField"]["kept"], true);
        assert!(storage.load_plan(&imported.id).is_ok());
    }

    #[test]
    fn rejects_oversized_import_before_parsing() {
        let (_temporary, storage) = storage();
        let result = storage.import_plan(ImportPlanRequest {
            json: "x".repeat(MAX_INPUT_BYTES as usize + 1),
            name: None,
        });
        assert!(matches!(result, Err(AppError::InputTooLarge { .. })));
    }

    #[test]
    fn settings_are_validated_and_persisted() {
        let (_temporary, storage) = storage();
        let mut settings = AppSettings {
            theme: "dark".to_owned(),
            ..AppSettings::default()
        };
        storage.save_settings(settings.clone()).unwrap();
        assert_eq!(storage.load_settings().unwrap(), settings);

        settings.ui_scale = f64::INFINITY;
        assert!(storage.save_settings(settings).is_err());
    }

    #[test]
    fn damaged_settings_are_preserved_before_replacement() {
        let originals: [&[u8]; 2] = [b"{\"theme\":", r#"{ "theme": "ungültig" }"#.as_bytes()];
        for original in originals {
            let (_temporary, storage) = storage();
            fs::write(&storage.settings_path, original).unwrap();
            let backup_dir = storage.recovery_directory.join("settings-damaged");
            let plan = create(&storage, "Studienplan");

            assert_eq!(storage.load_settings().unwrap(), AppSettings::default());
            assert!(storage.save_plan(plan).is_ok());
            assert_eq!(fs::read(&storage.settings_path).unwrap(), original);
            assert!(!backup_dir.exists());

            let settings = AppSettings {
                theme: "dark".to_owned(),
                ..AppSettings::default()
            };
            storage.save_settings(settings.clone()).unwrap();
            assert_eq!(storage.load_settings().unwrap(), settings);
            let backups = fs::read_dir(backup_dir)
                .unwrap()
                .collect::<Result<Vec<_>, _>>()
                .unwrap();
            assert_eq!(backups.len(), 1);
            assert_eq!(fs::read(backups[0].path()).unwrap(), original);
        }
    }

    #[test]
    fn newer_settings_schema_is_never_replaced() {
        let (_temporary, storage) = storage();
        let newer = br#"{ "schemaVersion": 2, "theme": {"mode": "dark"} }"#;
        fs::write(&storage.settings_path, newer).unwrap();

        assert!(matches!(
            storage.load_settings(),
            Err(AppError::UnsupportedSchema { found: 2, .. })
        ));
        assert!(matches!(
            storage.save_settings(AppSettings::default()),
            Err(AppError::UnsupportedSchema { found: 2, .. })
        ));
        assert_eq!(fs::read(&storage.settings_path).unwrap(), newer);
    }

    #[test]
    fn settings_remain_untouched_if_the_damage_archive_cannot_be_written() {
        let (_temporary, storage) = storage();
        let original = b"{";
        fs::write(&storage.settings_path, original).unwrap();
        fs::write(
            storage.recovery_directory.join("settings-damaged"),
            b"An archive directory cannot be created here",
        )
        .unwrap();

        assert!(matches!(
            storage.save_settings(AppSettings::default()),
            Err(AppError::Io { .. })
        ));
        assert_eq!(fs::read(&storage.settings_path).unwrap(), original);
    }

    #[test]
    fn plan_id_cannot_escape_storage_directory() {
        let (_temporary, storage) = storage();
        assert!(storage.load_plan("../../settings").is_err());
        assert!(storage.delete_plan("plan_../bad").is_err());
    }

    #[test]
    fn invalid_plan_is_not_overwritten() {
        let (_temporary, storage) = storage();
        let mut plan = create(&storage, "Gültig");
        plan.name.clear();
        assert!(storage.save_plan(plan.clone()).is_err());
        assert_eq!(storage.load_plan(&plan.id).unwrap().name, "Gültig");
    }

    #[test]
    fn mismatched_current_plan_id_is_reported_under_the_file_name() {
        let (_temporary, storage) = storage();
        let original = create(&storage, "Original");
        let other = create(&storage, "Anderer Plan");
        let current_path = storage.plan_path(&original.id).unwrap();
        storage.write_plan_path(&current_path, &other).unwrap();

        assert!(storage.load_plan(&original.id).is_err());
        let summaries = storage.list_plans().unwrap();
        let invalid = summaries
            .iter()
            .find(|summary| summary.id == original.id)
            .unwrap();
        assert!(!invalid.is_valid);
        assert!(!invalid.is_deleted);
        assert_eq!(
            summaries
                .iter()
                .filter(|summary| summary.id == other.id)
                .count(),
            1
        );
    }

    #[test]
    fn restore_keeps_a_byte_exact_copy_of_a_damaged_current_file() {
        let (_temporary, storage) = storage();
        let original = create(&storage, "Original");
        let mut edited = original.clone();
        edited.name = "Bearbeitet".to_owned();
        storage.save_plan(edited).unwrap();
        let current_path = storage.plan_path(&original.id).unwrap();
        let damaged = b"{ \"name\": \"Teilweise gespeichert\"\xff";
        fs::write(&current_path, damaged).unwrap();
        let snapshots = storage.list_recovery_snapshots(&original.id).unwrap();

        let restored = storage
            .restore_recovery_snapshot(&original.id, &snapshots[0].id)
            .unwrap();
        assert_eq!(restored.name, original.name);
        assert_eq!(storage.load_plan(&original.id).unwrap(), restored);
        let backup_directory = storage
            .recovery_plan_directory(&original.id)
            .unwrap()
            .join("damaged");
        let backups = fs::read_dir(backup_directory)
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert_eq!(backups.len(), 1);
        assert_eq!(fs::read(backups[0].path()).unwrap(), damaged);
        assert_eq!(
            storage.list_recovery_snapshots(&original.id).unwrap().len(),
            1
        );
    }

    #[test]
    fn deleted_plan_listing_uses_a_valid_unexpired_snapshot_without_mutating_files() {
        let (_temporary, storage) = storage();
        let original = create(&storage, "Wird gelöscht");
        let expired = create(&storage, "Nicht wiederherstellbar");
        storage.delete_plan(&original.id).unwrap();
        storage.delete_plan(&expired.id).unwrap();
        let valid = storage.recovery_entries(&original.id).unwrap().remove(0);
        let old_timestamp: SystemTime = (Utc::now() - ChronoDuration::days(30)).into();
        let expired_snapshot = storage.recovery_entries(&expired.id).unwrap().remove(0);
        File::options()
            .write(true)
            .open(&expired_snapshot.path)
            .unwrap()
            .set_modified(old_timestamp)
            .unwrap();
        let earlier = SystemTime::now() - std::time::Duration::from_secs(60);
        File::options()
            .write(true)
            .open(&valid.path)
            .unwrap()
            .set_modified(earlier)
            .unwrap();
        let broken_id = "rec_9999999999999_00000000000000000000000000000000";
        let broken_snapshot = storage.snapshot_path(&original.id, broken_id).unwrap();
        fs::write(&broken_snapshot, b"kein JSON").unwrap();

        let summaries = storage.list_plans().unwrap();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].id, original.id);
        assert_eq!(summaries[0].name, original.name);
        assert!(summaries[0].is_deleted);
        assert!(!summaries[0].is_valid);
        assert_eq!(
            serde_json::to_value(&summaries[0]).unwrap()["isDeleted"],
            true
        );
        assert!(expired_snapshot.path.is_file());
        assert!(broken_snapshot.is_file());

        let snapshots = storage.list_recovery_snapshots(&original.id).unwrap();
        assert_eq!(snapshots.len(), 1);
        assert_eq!(snapshots[0].id, valid.id);
        let restored = storage
            .restore_recovery_snapshot(&original.id, &valid.id)
            .unwrap();
        assert_eq!(storage.load_plan(&restored.id).unwrap(), restored);
        let summaries = storage.list_plans().unwrap();
        assert!(summaries[0].is_valid);
        assert!(
            serde_json::to_value(&summaries[0])
                .unwrap()
                .get("isDeleted")
                .is_none()
        );
    }

    #[test]
    fn duplicate_default_name_fits_the_plan_name_limit() {
        let (_temporary, storage) = storage();
        let plan = create(&storage, &"ä".repeat(MAX_PLAN_NAME_CHARS));
        let duplicate = storage
            .duplicate_plan(DuplicatePlanRequest {
                plan_id: plan.id,
                name: None,
            })
            .unwrap();
        assert_eq!(duplicate.name.chars().count(), MAX_PLAN_NAME_CHARS);
        assert!(duplicate.name.ends_with(" – Kopie"));
    }

    #[test]
    fn duplicate_and_delete_have_expected_lifecycle() {
        let (_temporary, storage) = storage();
        let plan = create(&storage, "Original");
        let duplicate = storage
            .duplicate_plan(DuplicatePlanRequest {
                plan_id: plan.id.clone(),
                name: None,
            })
            .unwrap();
        assert_ne!(duplicate.id, plan.id);
        assert_eq!(duplicate.name, "Original – Kopie");

        storage.delete_plan(&plan.id).unwrap();
        assert!(matches!(
            storage.load_plan(&plan.id),
            Err(AppError::NotFound)
        ));
        assert_eq!(storage.list_recovery_snapshots(&plan.id).unwrap().len(), 1);
    }
}
