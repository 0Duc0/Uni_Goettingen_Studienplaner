export const MAX_CSV_MODULES = 2_000;
export const MAX_CSV_COLUMNS = 14;

const MAX_FIELD_CHARACTERS = 32_000;

export class ModuleCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModuleCsvError";
  }
}

/**
 * Parses semicolon-delimited module CSV without creating unbounded split arrays.
 * Quoted fields, escaped quotes and line breaks inside quoted fields are supported.
 */
export function parseModuleCsv(text: string): readonly (readonly string[])[] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;

  const append = (value: string) => {
    field += value;
    if (field.length > MAX_FIELD_CHARACTERS) {
      throw new ModuleCsvError("Ein CSV-Feld ist länger als 32.000 Zeichen.");
    }
  };

  const finishField = () => {
    if (record.length >= MAX_CSV_COLUMNS) {
      throw new ModuleCsvError(`Eine CSV-Zeile darf höchstens ${MAX_CSV_COLUMNS} Spalten enthalten.`);
    }
    record.push(field);
    field = "";
  };

  const finishRecord = () => {
    finishField();
    const first = record[0]?.trim() ?? "";
    if (record.some((value) => value.trim()) && !first.startsWith("#")) {
      records.push(record);
      // Eine zusätzliche Zeile ist für die optionale Kopfzeile zulässig.
      if (records.length > MAX_CSV_MODULES + 1) {
        throw new ModuleCsvError(`Eine CSV-Datei darf höchstens ${MAX_CSV_MODULES} Module enthalten.`);
      }
    }
    record = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!;
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          append('"');
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        append(character);
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ";") {
      finishField();
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      finishRecord();
    } else {
      append(character);
    }
  }

  if (quoted) throw new ModuleCsvError("Ein Anführungszeichen in der CSV-Datei wurde nicht geschlossen.");
  if (field.length || record.length) finishRecord();

  const hasHeader = records[0]?.[0]?.trim().toLocaleLowerCase("de") === "code";
  const modules = hasHeader ? records.slice(1) : records;
  if (modules.length > MAX_CSV_MODULES) {
    throw new ModuleCsvError(`Eine CSV-Datei darf höchstens ${MAX_CSV_MODULES} Module enthalten.`);
  }
  return modules;
}
