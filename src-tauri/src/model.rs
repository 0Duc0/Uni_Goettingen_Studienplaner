use crate::error::{AppError, AppResult};
use chrono::{DateTime, Datelike, NaiveDate, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use uuid::Uuid;

pub const CURRENT_PLAN_SCHEMA: u32 = 1;
pub const CURRENT_SETTINGS_SCHEMA: u32 = 1;
pub const MAX_INPUT_BYTES: u64 = 8 * 1024 * 1024;
pub const PLAN_FILE_SUFFIX: &str = ".studienplan.json";

pub const MAX_PLAN_NAME_CHARS: usize = 120;
const MAX_SHORT_TEXT_CHARS: usize = 300;
const MAX_LONG_TEXT_CHARS: usize = 32_000;
const MAX_SEMESTERS: usize = 100;
const MAX_MODULES: usize = 5_000;
const MAX_ATTEMPTS_PER_MODULE: usize = 50;
const MAX_CHECKLIST_ITEMS: usize = 200;

fn current_plan_schema() -> u32 {
    CURRENT_PLAN_SCHEMA
}
fn current_settings_schema() -> u32 {
    CURRENT_SETTINGS_SCHEMA
}
fn default_theme() -> String {
    "system".to_owned()
}
fn default_locale() -> String {
    "de".to_owned()
}
fn default_retention_days() -> u16 {
    7
}
fn default_true() -> bool {
    true
}
fn default_ui_scale() -> f64 {
    1.0
}

pub fn new_plan_id() -> String {
    format!("plan_{}", Uuid::new_v4().simple())
}

pub fn new_entity_id(prefix: &str) -> String {
    format!("{prefix}_{}", Uuid::new_v4().simple())
}

pub fn now_timestamp() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum StudySeason {
    Winter,
    Summer,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StudyPeriod {
    pub season: StudySeason,
    pub year: i32,
}

impl StudyPeriod {
    fn for_date(date: NaiveDate) -> Self {
        let year = date.year();
        match date.month() {
            1..=3 => Self {
                season: StudySeason::Winter,
                year: year - 1,
            },
            4..=9 => Self {
                season: StudySeason::Summer,
                year,
            },
            _ => Self {
                season: StudySeason::Winter,
                year,
            },
        }
    }

    fn validate(&self, field: &str) -> AppResult<()> {
        if !(1900..=2200).contains(&self.year) {
            return Err(AppError::Validation(format!(
                "{field}: Das Kalenderjahr muss zwischen 1900 und 2200 liegen."
            )));
        }
        Ok(())
    }
}

impl Default for StudyPeriod {
    fn default() -> Self {
        Self::for_date(chrono::Local::now().date_naive())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "mode")]
pub enum ProgrammeSelection {
    #[serde(rename = "SINGLE")]
    Single {
        #[serde(rename = "programmeId")]
        programme_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        revision: Option<String>,
        #[serde(rename = "variantId", default, skip_serializing_if = "Option::is_none")]
        variant_id: Option<String>,
        #[serde(rename = "focusId", default, skip_serializing_if = "Option::is_none")]
        focus_id: Option<String>,
    },
    #[serde(rename = "TWO_SUBJECT")]
    TwoSubject {
        #[serde(rename = "baseProgrammeId")]
        base_programme_id: String,
        #[serde(rename = "subjectAId")]
        subject_a_id: String,
        #[serde(rename = "subjectBId")]
        subject_b_id: String,
        #[serde(
            rename = "subjectAFocusId",
            default,
            skip_serializing_if = "Option::is_none"
        )]
        subject_a_focus_id: Option<String>,
        #[serde(
            rename = "subjectBFocusId",
            default,
            skip_serializing_if = "Option::is_none"
        )]
        subject_b_focus_id: Option<String>,
        #[serde(rename = "professionalisationMode")]
        professionalisation_mode: ProfessionalisationMode,
        #[serde(
            rename = "professionalProfileId",
            default,
            skip_serializing_if = "Option::is_none"
        )]
        professional_profile_id: Option<String>,
        #[serde(
            rename = "thesisSubjectId",
            default,
            skip_serializing_if = "Option::is_none"
        )]
        thesis_subject_id: Option<String>,
        #[serde(rename = "displayName")]
        display_name: String,
    },
}

impl ProgrammeSelection {
    fn validate(&self) -> AppResult<()> {
        match self {
            Self::Single {
                programme_id,
                revision,
                variant_id,
                focus_id,
            } => {
                validate_identifier("Studiengang-ID", programme_id)?;
                validate_optional_identifier("Revision", revision.as_deref())?;
                validate_optional_identifier("Varianten-ID", variant_id.as_deref())?;
                validate_optional_identifier("Schwerpunkt-ID", focus_id.as_deref())?;
            }
            Self::TwoSubject {
                base_programme_id,
                subject_a_id,
                subject_b_id,
                subject_a_focus_id,
                subject_b_focus_id,
                professional_profile_id,
                thesis_subject_id,
                display_name,
                ..
            } => {
                validate_identifier("Basisstudiengang-ID", base_programme_id)?;
                validate_identifier("Fach-A-ID", subject_a_id)?;
                validate_identifier("Fach-B-ID", subject_b_id)?;
                if subject_a_id == subject_b_id {
                    return Err(AppError::Validation(
                        "Die beiden Fächer müssen unterschiedlich sein.".to_owned(),
                    ));
                }
                validate_optional_identifier("Schwerpunkt A", subject_a_focus_id.as_deref())?;
                validate_optional_identifier("Schwerpunkt B", subject_b_focus_id.as_deref())?;
                validate_optional_identifier(
                    "Professionalisierungsprofil",
                    professional_profile_id.as_deref(),
                )?;
                validate_optional_identifier("Abschlussarbeitsfach", thesis_subject_id.as_deref())?;
                validate_text("Anzeigename", display_name, 1, MAX_SHORT_TEXT_CHARS)?;
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProfessionalisationMode {
    Teaching,
    SubjectSpecific,
    CareerOriented,
    StudiumGenerale,
    NotDecided,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum GradeMode {
    Numeric,
    PassFail,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ModuleEdition {
    Current,
    Common,
    Legacy,
    Custom,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AssignmentMode {
    Automatic,
    Manual,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ExamAttemptType {
    First,
    Second,
    Repeat,
    Improvement,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PassStatus {
    NotSet,
    Passed,
    Failed,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SemesterKind {
    Regular,
    Leave,
    Illness,
    Abroad,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StudyPlan {
    #[serde(default = "current_plan_schema")]
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub programme: Option<ProgrammeSelection>,
    #[serde(default)]
    pub study_start: StudyPeriod,
    #[serde(default)]
    pub semesters: Vec<Semester>,
    #[serde(default)]
    pub custom_modules: Vec<CourseModule>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl StudyPlan {
    pub fn new(
        name: String,
        programme: Option<ProgrammeSelection>,
        study_start: StudyPeriod,
        semester_count: u8,
    ) -> Self {
        let timestamp = now_timestamp();
        let semesters = (1..=semester_count)
            .map(|number| Semester {
                id: new_entity_id("semester"),
                kind: SemesterKind::Regular,
                title: format!("{number}. Semester"),
                subject_semester_number: Some(u16::from(number)),
                counts_as_subject_semester: true,
                modules: Vec::new(),
                extra: BTreeMap::new(),
            })
            .collect();
        Self {
            schema_version: CURRENT_PLAN_SCHEMA,
            id: new_plan_id(),
            name,
            programme,
            study_start,
            semesters,
            custom_modules: Vec::new(),
            created_at: timestamp.clone(),
            updated_at: timestamp,
            extra: BTreeMap::new(),
        }
    }

    pub fn validate(&self) -> AppResult<()> {
        validate_plan_id(&self.id)?;
        validate_text("Planname", &self.name, 1, MAX_PLAN_NAME_CHARS)?;
        validate_timestamp("Erstellzeit", &self.created_at)?;
        validate_timestamp("Änderungszeit", &self.updated_at)?;
        self.study_start.validate("Studienstart")?;
        if let Some(programme) = &self.programme {
            programme.validate()?;
        }
        if self.semesters.len() > MAX_SEMESTERS {
            return Err(AppError::Validation(format!(
                "Ein Plan darf höchstens {MAX_SEMESTERS} Semester enthalten."
            )));
        }
        let mut semester_ids = HashSet::new();
        let mut planned_module_ids = HashSet::new();
        let mut module_count = self.custom_modules.len();
        for semester in &self.semesters {
            semester.validate(&mut semester_ids, &mut planned_module_ids)?;
            module_count += semester.modules.len();
        }
        if module_count > MAX_MODULES {
            return Err(AppError::Validation(format!(
                "Ein Plan darf höchstens {MAX_MODULES} Module enthalten."
            )));
        }
        let mut custom_ids = HashSet::new();
        for module in &self.custom_modules {
            module.validate()?;
            if !custom_ids.insert(module.id.as_str()) {
                return Err(AppError::Validation(format!(
                    "Die ID des eigenen Moduls '{}' ist doppelt vorhanden.",
                    module.id
                )));
            }
        }
        Ok(())
    }

    pub fn normalize_loaded(&mut self) -> AppResult<()> {
        if self.schema_version == 0 {
            self.schema_version = CURRENT_PLAN_SCHEMA;
        }
        if self.schema_version > CURRENT_PLAN_SCHEMA {
            return Err(AppError::UnsupportedSchema {
                found: u64::from(self.schema_version),
                supported: CURRENT_PLAN_SCHEMA,
            });
        }
        self.schema_version = CURRENT_PLAN_SCHEMA;
        if self.created_at.is_empty() {
            self.created_at = now_timestamp();
        }
        if self.updated_at.is_empty() {
            self.updated_at = self.created_at.clone();
        }
        self.validate()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Semester {
    pub id: String,
    pub kind: SemesterKind,
    pub title: String,
    #[serde(default)]
    pub subject_semester_number: Option<u16>,
    pub counts_as_subject_semester: bool,
    #[serde(default)]
    pub modules: Vec<PlannedModule>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl Semester {
    fn validate<'a>(
        &'a self,
        semester_ids: &mut HashSet<&'a str>,
        planned_module_ids: &mut HashSet<&'a str>,
    ) -> AppResult<()> {
        validate_identifier("Semester-ID", &self.id)?;
        if !semester_ids.insert(self.id.as_str()) {
            return Err(AppError::Validation(format!(
                "Die Semester-ID '{}' ist doppelt vorhanden.",
                self.id
            )));
        }
        validate_text("Semestertitel", &self.title, 1, MAX_SHORT_TEXT_CHARS)?;
        if self
            .subject_semester_number
            .is_some_and(|number| number == 0 || number > 200)
        {
            return Err(AppError::Validation(
                "Die Fachsemesternummer muss zwischen 1 und 200 liegen.".to_owned(),
            ));
        }
        if matches!(self.kind, SemesterKind::Regular)
            && (!self.counts_as_subject_semester || self.subject_semester_number.is_none())
        {
            return Err(AppError::Validation(
                "Ein reguläres Semester muss als Fachsemester zählen und eine Nummer haben."
                    .to_owned(),
            ));
        }
        for module in &self.modules {
            module.validate()?;
            if !planned_module_ids.insert(module.id.as_str()) {
                return Err(AppError::Validation(format!(
                    "Die geplante Modul-ID '{}' ist doppelt vorhanden.",
                    module.id
                )));
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlannedModule {
    pub id: String,
    pub module: CourseModule,
    #[serde(default)]
    pub assigned_area_id: Option<String>,
    pub assignment_mode: AssignmentMode,
    #[serde(default)]
    pub exam_attempts: Vec<ExamAttempt>,
    #[serde(default)]
    pub effective_attempt_id: Option<String>,
    #[serde(default)]
    pub excluded_from_grade_average: bool,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl PlannedModule {
    fn validate(&self) -> AppResult<()> {
        validate_identifier("Geplante Modul-ID", &self.id)?;
        self.module.validate()?;
        validate_optional_identifier("Anrechnungsbereich", self.assigned_area_id.as_deref())?;
        if let Some(color) = &self.color {
            validate_optional_text("Modulfarbe", color, 80)?;
        }
        if self.exam_attempts.len() > MAX_ATTEMPTS_PER_MODULE {
            return Err(AppError::Validation(format!(
                "Ein Modul darf höchstens {MAX_ATTEMPTS_PER_MODULE} Prüfungsversuche enthalten."
            )));
        }
        let mut attempt_ids = HashSet::new();
        for attempt in &self.exam_attempts {
            attempt.validate()?;
            if !attempt_ids.insert(attempt.id.as_str()) {
                return Err(AppError::Validation(format!(
                    "Die Prüfungsversuch-ID '{}' ist doppelt vorhanden.",
                    attempt.id
                )));
            }
        }
        if self
            .effective_attempt_id
            .as_ref()
            .is_some_and(|id| !attempt_ids.contains(id.as_str()))
        {
            return Err(AppError::Validation(
                "Der wirksame Prüfungsversuch ist im Modul nicht vorhanden.".to_owned(),
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CourseModule {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canonical_id: Option<String>,
    pub code: String,
    #[serde(default)]
    pub equivalent_codes: Vec<String>,
    pub name: String,
    pub credits: f64,
    pub sws: f64,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub offered: String,
    pub category: String,
    pub programme_id: String,
    pub grade_mode: GradeMode,
    pub edition: ModuleEdition,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub eligible_area_ids: Vec<String>,
    #[serde(default)]
    pub default_area_id: Option<String>,
    #[serde(default)]
    pub recommended_semesters: Vec<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub valid_from: Option<StudyPeriod>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub valid_until: Option<StudyPeriod>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl CourseModule {
    fn validate(&self) -> AppResult<()> {
        validate_identifier("Modul-ID", &self.id)?;
        validate_optional_identifier("Kanonische Modul-ID", self.canonical_id.as_deref())?;
        validate_text("Modulcode", &self.code, 1, 100)?;
        validate_string_list("Äquivalenzcode", &self.equivalent_codes, 100, 100)?;
        validate_text("Modulname", &self.name, 1, MAX_SHORT_TEXT_CHARS)?;
        validate_number("Credits", self.credits, 0.0, 1000.0, true)?;
        validate_number("SWS", self.sws, 0.0, 120.0, true)?;
        validate_optional_text("Modulbeschreibung", &self.description, MAX_LONG_TEXT_CHARS)?;
        validate_optional_text("Modulangebot", &self.offered, MAX_SHORT_TEXT_CHARS)?;
        validate_text("Modulkategorie", &self.category, 1, MAX_SHORT_TEXT_CHARS)?;
        validate_identifier("Studiengang-ID des Moduls", &self.programme_id)?;
        validate_optional_text("Modulquelle", &self.source, 1_000)?;
        validate_string_list("Schlagwort", &self.keywords, 100, 100)?;
        validate_string_list("Anrechnungsbereich-ID", &self.eligible_area_ids, 100, 100)?;
        validate_optional_identifier(
            "Standard-Anrechnungsbereich",
            self.default_area_id.as_deref(),
        )?;
        if self
            .recommended_semesters
            .iter()
            .any(|number| *number == 0 || *number > 200)
        {
            return Err(AppError::Validation(
                "Empfohlene Semester müssen zwischen 1 und 200 liegen.".to_owned(),
            ));
        }
        if let Some(period) = &self.valid_from {
            period.validate("Gültig-von")?;
        }
        if let Some(period) = &self.valid_until {
            period.validate("Gültig-bis")?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExamAttempt {
    pub id: String,
    #[serde(rename = "type")]
    pub attempt_type: ExamAttemptType,
    #[serde(default)]
    pub exam_date: Option<String>,
    pub grade_mode: GradeMode,
    #[serde(default)]
    pub numeric_grade: Option<f64>,
    pub pass_status: PassStatus,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub checklist: Vec<ExamChecklistItem>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl ExamAttempt {
    fn validate(&self) -> AppResult<()> {
        validate_identifier("Prüfungsversuch-ID", &self.id)?;
        if let Some(date) = &self.exam_date {
            NaiveDate::parse_from_str(date, "%Y-%m-%d").map_err(|_| {
                AppError::Validation("Das Prüfungsdatum muss YYYY-MM-DD entsprechen.".to_owned())
            })?;
        }
        if let Some(grade) = self.numeric_grade {
            validate_number("Note", grade, 1.0, 5.0, false)?;
        }
        if matches!(self.grade_mode, GradeMode::PassFail) && self.numeric_grade.is_some() {
            return Err(AppError::Validation(
                "Eine unbenotete Prüfung darf keine numerische Note enthalten.".to_owned(),
            ));
        }
        validate_optional_text("Prüfungsnotiz", &self.note, MAX_LONG_TEXT_CHARS)?;
        if self.checklist.len() > MAX_CHECKLIST_ITEMS {
            return Err(AppError::Validation(format!(
                "Eine Prüfung darf höchstens {MAX_CHECKLIST_ITEMS} Checklisteneinträge enthalten."
            )));
        }
        let mut ids = HashSet::new();
        for item in &self.checklist {
            item.validate()?;
            if !ids.insert(item.id.as_str()) {
                return Err(AppError::Validation(format!(
                    "Die Checklisten-ID '{}' ist doppelt vorhanden.",
                    item.id
                )));
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExamChecklistItem {
    pub id: String,
    pub text: String,
    pub completed: bool,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl ExamChecklistItem {
    fn validate(&self) -> AppResult<()> {
        validate_identifier("Checklisten-ID", &self.id)?;
        validate_text("Checklistentext", &self.text, 1, 1_000)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "current_settings_schema")]
    pub schema_version: u32,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_locale")]
    pub locale: String,
    #[serde(default = "default_true")]
    pub recovery_enabled: bool,
    #[serde(default = "default_retention_days")]
    pub recovery_retention_days: u16,
    #[serde(default)]
    pub last_plan_id: Option<String>,
    #[serde(default = "default_ui_scale")]
    pub ui_scale: f64,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default)]
    pub automatic_update_checks: bool,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SETTINGS_SCHEMA,
            theme: default_theme(),
            locale: default_locale(),
            recovery_enabled: true,
            recovery_retention_days: default_retention_days(),
            last_plan_id: None,
            ui_scale: default_ui_scale(),
            reduced_motion: false,
            automatic_update_checks: false,
            extra: BTreeMap::new(),
        }
    }
}

impl AppSettings {
    pub fn validate(&self) -> AppResult<()> {
        if self.schema_version > CURRENT_SETTINGS_SCHEMA {
            return Err(AppError::UnsupportedSchema {
                found: u64::from(self.schema_version),
                supported: CURRENT_SETTINGS_SCHEMA,
            });
        }
        if !matches!(self.theme.as_str(), "system" | "light" | "dark") {
            return Err(AppError::Validation(
                "Theme muss 'system', 'light' oder 'dark' sein.".to_owned(),
            ));
        }
        validate_text("Sprache", &self.locale, 2, 35)?;
        if !(1..=3650).contains(&self.recovery_retention_days) {
            return Err(AppError::Validation(
                "Die Recovery-Aufbewahrung muss zwischen 1 und 3650 Tagen liegen.".to_owned(),
            ));
        }
        if let Some(id) = &self.last_plan_id {
            validate_plan_id(id)?;
        }
        validate_number("UI-Skalierung", self.ui_scale, 0.75, 2.0, false)?;
        Ok(())
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePlanRequest {
    pub name: String,
    #[serde(default)]
    pub programme: Option<ProgrammeSelection>,
    #[serde(default)]
    pub study_start: StudyPeriod,
    #[serde(default)]
    pub semester_count: Option<u8>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicatePlanRequest {
    pub plan_id: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPlanRequest {
    pub json: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanSummary {
    pub id: String,
    pub name: String,
    pub updated_at: String,
    pub semester_count: usize,
    pub total_credits: f64,
    pub is_valid: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub is_deleted: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl PlanSummary {
    pub fn from_plan(plan: &StudyPlan) -> Self {
        let total_credits = plan
            .semesters
            .iter()
            .flat_map(|semester| &semester.modules)
            .map(|planned| planned.module.credits)
            .sum();
        Self {
            id: plan.id.clone(),
            name: plan.name.clone(),
            updated_at: plan.updated_at.clone(),
            semester_count: plan.semesters.len(),
            total_credits,
            is_valid: true,
            is_deleted: false,
            error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanExport {
    pub file_name: String,
    pub json: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotSummary {
    pub id: String,
    pub plan_id: String,
    pub created_at: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    pub data_directory: String,
    pub current_plan_schema: u32,
    pub max_input_bytes: u64,
    pub max_recovery_snapshots: usize,
}

pub fn validate_plan_id(value: &str) -> AppResult<()> {
    let suffix = value
        .strip_prefix("plan_")
        .ok_or_else(|| AppError::Validation("Die Plan-ID hat ein ungültiges Format.".to_owned()))?;
    // Akzeptiert sowohl die kompakte Backend-UUID als auch crypto.randomUUID()
    // aus dem TypeScript-Domainmodell. Beides bleibt ein einzelner sicherer Dateiname.
    if Uuid::parse_str(suffix).is_err() {
        return Err(AppError::Validation(
            "Die Plan-ID hat ein ungültiges Format.".to_owned(),
        ));
    }
    Ok(())
}

pub fn validate_snapshot_id(value: &str) -> AppResult<()> {
    let mut parts = value.split('_');
    let valid = parts.next() == Some("rec")
        && parts
            .next()
            .is_some_and(|part| part.len() == 13 && part.bytes().all(|b| b.is_ascii_digit()))
        && parts.next().is_some_and(|part| {
            part.len() == 32
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        })
        && parts.next().is_none();
    if !valid {
        return Err(AppError::Validation(
            "Die Recovery-ID hat ein ungültiges Format.".to_owned(),
        ));
    }
    Ok(())
}

pub fn safe_export_stem(value: &str) -> String {
    const MAX_STEM_BYTES: usize = 255 - PLAN_FILE_SUFFIX.len() - 1;
    let mut result = String::with_capacity(value.len().min(100));
    let mut previous_space = false;
    for character in value.trim().chars() {
        let replacement = if character.is_control()
            || matches!(
                character,
                '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'
            ) {
            '-'
        } else {
            character
        };
        let replacement = if replacement.is_whitespace() {
            if previous_space {
                continue;
            }
            ' '
        } else {
            replacement
        };
        if result.len() + replacement.len_utf8() > MAX_STEM_BYTES {
            break;
        }
        result.push(replacement);
        previous_space = replacement == ' ';
        if result.chars().count() >= 80 {
            break;
        }
    }
    let trimmed = result.trim_matches([' ', '.']).to_owned();
    let mut safe = if trimmed.is_empty() {
        "Studienplan".to_owned()
    } else {
        trimmed
    };
    let uppercase = safe
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    let reserved = matches!(uppercase.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (uppercase.len() == 4
            && (uppercase.starts_with("COM") || uppercase.starts_with("LPT"))
            && uppercase.as_bytes()[3].is_ascii_digit()
            && uppercase.as_bytes()[3] != b'0');
    if reserved {
        safe.insert(0, '_');
    }
    safe
}

fn validate_optional_identifier(field: &str, value: Option<&str>) -> AppResult<()> {
    if let Some(value) = value {
        validate_identifier(field, value)?;
    }
    Ok(())
}

fn validate_identifier(field: &str, value: &str) -> AppResult<()> {
    validate_text(field, value, 1, 160)?;
    if value.chars().any(char::is_whitespace) {
        return Err(AppError::Validation(format!(
            "{field} darf keine Leerzeichen enthalten."
        )));
    }
    Ok(())
}

fn validate_timestamp(field: &str, value: &str) -> AppResult<()> {
    validate_text(field, value, 1, 50)?;
    DateTime::parse_from_rfc3339(value)
        .map(|_| ())
        .map_err(|_| AppError::Validation(format!("{field} ist kein gültiger Zeitstempel.")))
}

fn validate_optional_text(field: &str, value: &str, maximum: usize) -> AppResult<()> {
    validate_text(field, value, 0, maximum)
}

fn validate_text(field: &str, value: &str, minimum: usize, maximum: usize) -> AppResult<()> {
    let length = value.chars().count();
    if length < minimum || length > maximum {
        return Err(AppError::Validation(format!(
            "{field} muss zwischen {minimum} und {maximum} Zeichen lang sein."
        )));
    }
    if value
        .chars()
        .any(|character| character.is_control() && !matches!(character, '\n' | '\r' | '\t'))
    {
        return Err(AppError::Validation(format!(
            "{field} enthält unzulässige Steuerzeichen."
        )));
    }
    Ok(())
}

fn validate_string_list(
    field: &str,
    values: &[String],
    maximum_items: usize,
    maximum_length: usize,
) -> AppResult<()> {
    if values.len() > maximum_items {
        return Err(AppError::Validation(format!(
            "{field}: Es sind höchstens {maximum_items} Einträge erlaubt."
        )));
    }
    for value in values {
        validate_text(field, value, 1, maximum_length)?;
    }
    Ok(())
}

fn validate_number(
    field: &str,
    value: f64,
    minimum: f64,
    maximum: f64,
    allow_zero: bool,
) -> AppResult<()> {
    if !value.is_finite() || value < minimum || value > maximum || (!allow_zero && value == 0.0) {
        return Err(AppError::Validation(format!(
            "{field} liegt außerhalb des erlaubten Bereichs."
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn winter_term_in_january_starts_in_the_previous_year() {
        let period = StudyPeriod::for_date(NaiveDate::from_ymd_opt(2027, 1, 15).unwrap());
        assert_eq!(period.season, StudySeason::Winter);
        assert_eq!(period.year, 2026);
    }

    #[test]
    fn plan_ids_are_path_safe() {
        let id = new_plan_id();
        validate_plan_id(&id).unwrap();
        assert!(validate_plan_id("plan_550e8400-e29b-41d4-a716-446655440000").is_ok());
        for invalid in [
            "../plan",
            "plan_abc",
            "PLAN_01234567890123456789012345678901",
        ] {
            assert!(validate_plan_id(invalid).is_err());
        }
    }

    #[test]
    fn windows_export_names_are_safe() {
        assert_eq!(safe_export_stem("  CON. "), "_CON");
        assert_eq!(safe_export_stem("COM9.Archiv"), "_COM9.Archiv");
        assert_eq!(safe_export_stem("Plan: 2026/27"), "Plan- 2026-27");
        assert_eq!(safe_export_stem("..."), "Studienplan");
    }

    #[test]
    fn export_file_name_fits_multibyte_names() {
        let filename = format!("{}{PLAN_FILE_SUFFIX}", safe_export_stem(&"🎓".repeat(80)));
        assert!(filename.len() <= 255);
        assert!(filename.starts_with('🎓'));
    }

    #[test]
    fn exam_grades_are_limited_to_the_supported_range() {
        let attempt = |numeric_grade| ExamAttempt {
            id: "attempt_550e8400-e29b-41d4-a716-446655440000".to_owned(),
            attempt_type: ExamAttemptType::First,
            exam_date: None,
            grade_mode: GradeMode::Numeric,
            numeric_grade,
            pass_status: PassStatus::NotSet,
            note: String::new(),
            checklist: Vec::new(),
            extra: BTreeMap::new(),
        };

        assert!(attempt(Some(1.0)).validate().is_ok());
        assert!(attempt(Some(5.0)).validate().is_ok());
        assert!(attempt(Some(0.9)).validate().is_err());
        assert!(attempt(Some(5.1)).validate().is_err());
    }

    #[test]
    fn automatic_network_checks_are_off_by_default() {
        assert!(!AppSettings::default().automatic_update_checks);
        let legacy: AppSettings = serde_json::from_str("{}").unwrap();
        assert!(!legacy.automatic_update_checks);
    }

    #[test]
    fn official_module_fractions_and_source_metadata_survive_roundtrip() {
        let value = serde_json::json!({
            "id": "university:test:42", "code": "M.Test.42", "name": "Forschungsmodul",
            "credits": 2.5, "sws": 0.5, "category": "Forschung", "programmeId": "official-test",
            "gradeMode": "PASS_FAIL", "edition": "LEGACY", "moduleVersion": 3,
            "catalogueYears": [2021, 2026], "sourcePage": 42,
            "sourceUrl": "https://www.uni-goettingen.de/de/712236.html", "requiresRecognition": true
        });
        let mut module: CourseModule = serde_json::from_value(value).unwrap();
        module.validate().unwrap();
        let saved = serde_json::to_value(&module).unwrap();
        assert_eq!(saved["moduleVersion"], 3);
        assert_eq!(saved["catalogueYears"], serde_json::json!([2021, 2026]));
        assert_eq!(saved["sourcePage"], 42);
        assert_eq!(saved["requiresRecognition"], true);
        module.credits = 180.0;
        module.validate().unwrap();
        module.credits = 0.0;
        module.validate().unwrap();
        module.credits = -0.5;
        assert!(module.validate().is_err());
    }
}
