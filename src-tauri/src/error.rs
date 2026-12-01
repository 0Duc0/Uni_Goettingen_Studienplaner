use serde::Serialize;
use std::{io, path::PathBuf};
use thiserror::Error;

pub type AppResult<T> = Result<T, AppError>;
pub type CommandResult<T> = Result<T, CommandError>;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Ungültige Eingabe: {0}")]
    Validation(String),
    #[error("Die angeforderte Datei wurde nicht gefunden.")]
    NotFound,
    #[error("Die Datei ist zu groß. Erlaubt sind höchstens {max_bytes} Byte.")]
    InputTooLarge { max_bytes: u64 },
    #[error("Das Datenformat ist beschädigt oder ungültig: {0}")]
    InvalidJson(String),
    #[error("Die Schemaversion {found} wird nicht unterstützt (maximal {supported}).")]
    UnsupportedSchema { found: u64, supported: u32 },
    #[error("Der lokale Speicher konnte nicht verwendet werden: {message}")]
    Io {
        message: String,
        #[source]
        source: io::Error,
    },
    #[error("Der Speicherzugriff ist vorübergehend nicht möglich.")]
    StorageBusy,
    #[error("Der App-Datenordner konnte nicht bestimmt werden: {0}")]
    AppData(String),
}

impl AppError {
    pub fn io(operation: &str, path: impl Into<PathBuf>, source: io::Error) -> Self {
        let path = path.into();
        let display = path
            .file_name()
            .map(|value| value.to_string_lossy().into_owned())
            .unwrap_or_else(|| "lokale Datei".to_owned());
        Self::Io {
            message: format!("{operation} ({display})"),
            source,
        }
    }

    fn code(&self) -> &'static str {
        match self {
            Self::Validation(_) => "validation_error",
            Self::NotFound => "not_found",
            Self::InputTooLarge { .. } => "input_too_large",
            Self::InvalidJson(_) => "invalid_json",
            Self::UnsupportedSchema { .. } => "unsupported_schema",
            Self::Io { .. } => "io_error",
            Self::StorageBusy => "storage_busy",
            Self::AppData(_) => "app_data_error",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub code: String,
    pub message: String,
}

impl From<AppError> for CommandError {
    fn from(value: AppError) -> Self {
        Self {
            code: value.code().to_owned(),
            message: value.to_string(),
        }
    }
}
