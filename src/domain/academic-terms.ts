import type { Semester, StudyPeriod } from "./models";

const MIN_YEAR = 1900;
const MAX_YEAR = 9998;

export function assertStudyPeriod(period: StudyPeriod): void {
  if (!Number.isInteger(period.year) || period.year < MIN_YEAR || period.year > MAX_YEAR) {
    throw new RangeError(`Ungültiges Studienjahr: ${period.year}`);
  }
}

/** Returns the academic term at a visual semester offset, including special semesters. */
export function periodAtOffset(start: StudyPeriod, offset: number): StudyPeriod {
  assertStudyPeriod(start);
  if (!Number.isInteger(offset)) {
    throw new TypeError("Der Semesterabstand muss ganzzahlig sein.");
  }

  const serial = start.year * 2 + (start.season === "WINTER" ? 1 : 0) + offset;
  if (serial < MIN_YEAR * 2 || serial > MAX_YEAR * 2 + 1) {
    throw new RangeError("Das berechnete Studiensemester liegt außerhalb des gültigen Bereichs.");
  }

  const year = Math.floor(serial / 2);
  return {
    season: serial % 2 === 0 ? "SUMMER" : "WINTER",
    year,
  };
}

export function compareStudyPeriods(left: StudyPeriod, right: StudyPeriod): number {
  const leftSerial = left.year * 2 + (left.season === "WINTER" ? 1 : 0);
  const rightSerial = right.year * 2 + (right.season === "WINTER" ? 1 : 0);
  return leftSerial - rightSerial;
}

export function formatStudyPeriod(
  period: StudyPeriod,
  style: "SHORT" | "LONG" = "SHORT",
): string {
  assertStudyPeriod(period);
  if (period.season === "SUMMER") {
    return `${style === "SHORT" ? "SoSe" : "Sommersemester"} ${period.year}`;
  }

  const prefix = style === "SHORT" ? "WiSe" : "Wintersemester";
  const nextYear = String(period.year + 1).slice(-2).padStart(2, "0");
  return `${prefix} ${period.year}/${nextYear}`;
}

export function inferCurrentStudyPeriod(date: Date = new Date()): StudyPeriod {
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Für den Studienbeginn wird ein gültiges Datum benötigt.");
  }

  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  if (month >= 4 && month <= 9) {
    return { season: "SUMMER", year };
  }
  return { season: "WINTER", year: month <= 3 ? year - 1 : year };
}

export function semesterPeriod(
  start: StudyPeriod,
  semesters: readonly Semester[],
  semesterId: string,
): StudyPeriod | null {
  const visualIndex = semesters.findIndex((semester) => semester.id === semesterId);
  return visualIndex < 0 ? null : periodAtOffset(start, visualIndex);
}

export function defaultRegularSemesterTitle(
  subjectSemesterNumber: number,
  period: StudyPeriod,
): string {
  if (!Number.isInteger(subjectSemesterNumber) || subjectSemesterNumber < 1) {
    throw new RangeError("Die Fachsemesternummer muss mindestens 1 sein.");
  }
  return `${subjectSemesterNumber}. Semester · ${formatStudyPeriod(period)}`;
}

export function defaultSpecialSemesterTitle(kind: Semester["kind"]): string {
  switch (kind) {
    case "LEAVE":
      return "Urlaubssemester";
    case "ILLNESS":
      return "Krankheitssemester";
    case "ABROAD":
      return "Auslandssemester";
    case "CUSTOM":
      return "Individueller Abschnitt";
    case "REGULAR":
      return "Semester";
  }
}
