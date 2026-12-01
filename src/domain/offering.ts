import { compareStudyPeriods, formatStudyPeriod, periodAtOffset } from "./academic-terms";
import type { CourseModule, StudyPeriod, StudySeason } from "./models";

export type OfferingPattern =
  | { readonly kind: "EVERY_TERM" }
  | { readonly kind: "SEASON"; readonly season: StudySeason }
  | { readonly kind: "IRREGULAR"; readonly season?: StudySeason }
  | { readonly kind: "UNKNOWN" };

export type OfferingCheckReason =
  | "OFFERED"
  | "WRONG_SEASON"
  | "IRREGULAR"
  | "UNKNOWN"
  | "NOT_YET_VALID"
  | "EXPIRED";

export interface OfferingCheck {
  readonly compatible: boolean;
  readonly reason: OfferingCheckReason;
  readonly target: StudyPeriod;
  readonly expectedSeason: StudySeason | null;
  readonly message: string;
}

export function parseOffering(value: string): OfferingPattern {
  const normalized = normalize(value);
  if (!normalized || containsAny(normalized, ["nicht angegeben", "unbekannt", "nach modulangebot"])) {
    return { kind: "UNKNOWN" };
  }
  if (containsAny(normalized, ["unregelmassig", "irregular", "nach bedarf", "blockweise"])) {
    return { kind: "IRREGULAR" };
  }

  const winter = containsAny(normalized, ["wintersemester", "winter term", "winter", "wise"]);
  const summer = containsAny(normalized, ["sommersemester", "summer term", "summer", "sose"]);
  const season = winter === summer ? undefined : winter ? "WINTER" : "SUMMER";
  const multiYear = /\bjedes (?:[2-9]\d*\.?|zweite|dritte|vierte|gerade|ungerade)\s/.test(normalized)
    || /\b(?:zwei|drei|vier|[2-9]\d*)jahrig\b/.test(normalized)
    || /\bevery (?:other|second|third|fourth)\s/.test(normalized);
  if (multiYear) return { kind: "IRREGULAR", season };

  if (
    containsAny(normalized, [
      "jedes semester",
      "in jedem semester",
      "every semester",
      "each semester",
      "winter und sommer",
      "winter and summer",
      "wise und sose",
    ])
  ) {
    return { kind: "EVERY_TERM" };
  }

  if (winter && summer) return { kind: "EVERY_TERM" };
  if (season) return { kind: "SEASON", season };

  // "Jährlich" alone does not disclose which of the two terms is meant.
  return { kind: "UNKNOWN" };
}

export function checkModuleOffering(module: CourseModule, target: StudyPeriod): OfferingCheck {
  if (module.validFrom && compareStudyPeriods(target, module.validFrom) < 0) {
    return {
      compatible: false,
      reason: "NOT_YET_VALID",
      target,
      expectedSeason: null,
      message: `${module.code} ist erst ab ${formatStudyPeriod(module.validFrom)} gültig.`,
    };
  }
  if (module.validUntil && compareStudyPeriods(target, module.validUntil) > 0) {
    return {
      compatible: false,
      reason: "EXPIRED",
      target,
      expectedSeason: null,
      message: `${module.code} ist nur bis ${formatStudyPeriod(module.validUntil)} gültig.`,
    };
  }

  const pattern = parseOffering(module.offered);
  const season = "season" in pattern ? pattern.season : undefined;
  if (season && season !== target.season) {
    return {
      compatible: false,
      reason: "WRONG_SEASON",
      target,
      expectedSeason: season,
      message: `${module.code} wird laut Katalog nur im ${seasonName(season)} angeboten.`,
    };
  }
  if (pattern.kind === "IRREGULAR") {
    return {
      compatible: true,
      reason: "IRREGULAR",
      target,
      expectedSeason: season ?? null,
      message: "Das Modulangebot ist unregelmäßig und sollte geprüft werden.",
    };
  }
  if (pattern.kind === "UNKNOWN") {
    return {
      compatible: true,
      reason: "UNKNOWN",
      target,
      expectedSeason: null,
      message: "Für dieses Modul ist kein eindeutiges Angebotssemester hinterlegt.",
    };
  }
  return {
    compatible: true,
    reason: "OFFERED",
    target,
    expectedSeason: season ?? null,
    message: "Das Modul passt zum gewählten Semester.",
  };
}

/** Returns 0 for the current term, 1 for the next term and Infinity if unknown. */
export function nextOfferingOffset(module: CourseModule, from: StudyPeriod): number {
  for (let offset = 0; offset <= 3; offset += 1) {
    const check = checkModuleOffering(module, periodAtOffset(from, offset));
    if (check.reason === "OFFERED" && check.compatible) return offset;
    if (check.reason === "EXPIRED") return Number.POSITIVE_INFINITY;
  }
  return Number.POSITIVE_INFINITY;
}

function seasonName(season: StudySeason): string {
  return season === "WINTER" ? "Wintersemester" : "Sommersemester";
}

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[()/,;·-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("de-DE");
}

function containsAny(value: string, needles: readonly string[]): boolean {
  return needles.some((needle) => value.includes(needle));
}
