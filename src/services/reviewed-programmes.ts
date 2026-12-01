import economicsSources from "../../docs/regulations/economics/sources.json";
import subjectSources from "../../docs/regulations/subjects/sources.json";
import reviewedOverrides from "../../public/data/reviewed-rule-overrides.json";
import type { AreaDefinition, ProgramDefinition } from "./catalog";

const split = (codes: string) => codes.trim().split(/[\s,]+/).filter(Boolean);
const selectors = (codes: string) => split(codes).map((code) => `code:${code}`);
const area = (id: string, name: string, min: number, max: number, codes = "", required = false): AreaDefinition => ({
  id, name, minCredits: min, maxCredits: max, selectors: selectors(codes),
  requiredGroups: required ? split(codes).map((code) => [code]) : [],
});
const counted = (value: AreaDefinition, minCount: number, maxCount?: number): AreaDefinition => ({ ...value, moduleCountRules: [{ codes: (value.selectors ?? []).map((selector) => selector.slice(5)), minCount, maxCount }] });
const sameProfiles = (program: ProgramDefinition, areas: AreaDefinition[]): ProgramDefinition => ({ ...program, areas, programProfiles: undefined, variants: undefined });
const chinaChoices = "B.OAW.MS.009 B.OAW.MS.09a B.OAW.MS.010 B.OAW.MS.10a B.OAW.MS.014 B.OAW.MS.14a B.OAW.MS.015 B.OAW.MS.15a B.OAW.MS.016 B.OAW.MS.023 B.OAW.MS.024 B.OAW.MS.025 B.OAW.MS.029";
const language = "B.OAW.MS.03 B.OAW.MS.08 B.OAW.MS.12 B.OAW.MS.17 B.OAW.MS.19 B.OAW.MS.20";
const teacherPartners = ["goe-2fba-deutsch", "goe-2fba-englisch", "goe-2fba-franzoesisch", "goe-2fba-latein", "goe-2fba-spanisch", "goe-2fba-mathematik", "goe-2fba-physik"];

/** Explicit corrections from the original documents; no guessed legal defaults. */
export function applyReviewedProgrammeRules(input: ProgramDefinition): ProgramDefinition {
  let program = { ...input };
  if (program.id === "goe-2fba-chinesisch-als-fremdsprache") {
    program = sameProfiles(program, [area("caf-methods", "Methodische Grundlagen", 6, 6, "B.OAW.CAF.04", true)]);
    program.focuses = [
      { id: "standard", name: "Ohne Chinesisch als Erstsprache", areas: [area("language", "Chinesische Sprachausbildung", 60, 60, language, true)] },
      { id: "muttersprachlich", name: "Nachgewiesene Erstsprache Chinesisch", areas: [
        area("native-core", "Erstsprachenweg · Pflichtmodule", 36, 36, "B.OAW.MS.003a B.OAW.MS.008a B.OAW.MS.011 B.OAW.MS.012a B.OAW.MS.017a", true),
        counted(area("native-choice", "Erstsprachenweg · Wahlpflicht", 24, 36, "B.OAW.MS.002a B.OAW.MS.002b B.OAW.MS.02 B.OAW.MS.05a B.OAW.MS.05b B.OAW.MS.016 B.OAW.MS.023 B.OAW.MS.024"), 3),
      ] },
    ];
    program.professionalProfiles = [{ id: "caf-fachwissenschaftlich", name: "Fachwissenschaftliches Profil Chinesisch", mode: "SUBJECT_SPECIFIC", provider: program.id, minCredits: 18, maxCredits: 18, areas: [counted(area("caf-profile", "Chinastudienmodule", 18, 18, "B.OAW.MS.002a B.OAW.MS.002b B.OAW.MS.011 B.OAW.MS.02 B.OAW.MS.05a B.OAW.MS.05b B.OAW.MS.016 B.OAW.MS.023 B.OAW.MS.024 B.OAW.MS.025 B.OAW.MS.029"), 2)] }];
    program.teaching = true;
    program.allowedTeachingPartners = teacherPartners;
    program.teachingDidactics = { code: "B.OAW.CAF.01", credits: 3, integrated: false };
  } else if (program.id === "goe-2fba-modernes-china") {
    program = sameProfiles(program, [area("core", "Gemeinsame Pflichtmodule", 15, 15, "B.OAW.MC.005 B.OAW.MS.30", true)]);
    const choices = reviewedOverrides["goe-2fba-modernes-china"].plainChinaChoiceCodes.join(" ");
    const paths = [
      { id: "ohne-fokus", name: "Ohne fachliche Schwerpunktbezeichnung", areas: [area("intro", "Historische Einführungen", 6, 6, "B.OAW.MS.05a B.OAW.MS.05b", true), counted(area("choice", "Wahlpflichtmodule", 18, 18, choices), 2)] },
      { id: "geschichte", name: "Geschichte", areas: [area("history", "Geschichtsmodule", 24, 24, "B.OAW.MS.05a B.OAW.MS.05b B.OAW.MS.016 B.OAW.MS.025", true)] },
      ...[
        ["politik", "Politik", "B.OAW.MS.05b B.OAW.MS.009 B.OAW.MS.09a", "B.OAW.MS.10a B.OAW.MS.14a B.OAW.MS.15a S.RW.3502"],
        ["recht", "Recht", "B.OAW.MS.05b B.OAW.MS.010 S.RW.3502", "B.OAW.MS.09a B.OAW.MS.14a B.OAW.MS.15a"],
        ["wirtschaft", "Wirtschaft", "B.OAW.MS.05b B.OAW.MS.015 B.OAW.MS.15a", "B.OAW.MS.09a B.OAW.MS.10a B.OAW.MS.14a S.RW.3502"],
        ["gesellschaft", "Gesellschaft", "B.OAW.MS.05b B.OAW.MS.014 B.OAW.MS.14a", "B.OAW.MS.09a B.OAW.MS.10a B.OAW.MS.15a S.RW.3502"],
      ].map(([id, name, mandatory, optional]) => ({ id, name, areas: [area("mandatory", `${name} · Pflichtmodule`, 18, 18, mandatory, true), counted(area("complement", "Ergänzungsmodul", 6, 6, optional), 1, 1)] })),
    ];
    program.focuses = paths.flatMap((path) => [
      { ...path, name: `${path.name} · regulärer Sprachweg`, areas: [area("language", "Chinesische Sprachausbildung", 27, 27, "B.OAW.MC.01 B.OAW.MC.002 B.OAW.MC.003 B.OAW.MC.004", true), ...path.areas] },
      { ...path, id: `${path.id}-erstsprache`, name: `${path.name} · Erstsprache Chinesisch`, areas: [counted(area("native-one", "Erstsprachenweg · ein Grundlagenmodul", 6, 6, "B.OAW.MS.002c B.OAW.MS.09a B.OAW.MS.14a B.OAW.MS.15a B.OAW.MS.10a"), 1, 1), counted(area("native-choice", "Erstsprachenweg · weitere Pflichtmodule", 21, 30, `${choices} B.OAW.MS.05a B.OAW.MS.029`), 3), ...path.areas] },
    ]);
    program.professionalProfiles = [{ id: "china-fachwissenschaftlich", name: "Fachwissenschaftliches Profil Modernes China", mode: "SUBJECT_SPECIFIC", provider: program.id, minCredits: 18, maxCredits: 18, areas: [counted(area("china-profile", "Zusätzliche Chinastudienmodule", 18, 18, `B.OAW.MS.002c ${choices} B.OAW.MS.05a B.OAW.MS.09a B.OAW.MS.10a B.OAW.MS.14a B.OAW.MS.15a B.OAW.MS.029`), 2)] }];
    program.startOptions = ["WINTER"];
    program.regulationNotes = ["Der Erstsprachenweg setzt Erstsprachniveau und einen gleichwertigen Schulabschluss im chinesischsprachigen Raum voraus. Module und Modulteile dürfen nicht mehrfach angerechnet werden. Genehmigte Ersatzmodule und Zugangsvoraussetzungen sind gesondert zu prüfen."];
  } else if (program.id === "goe-ba-moderne-sinologie") {
    program = sameProfiles(program, [
      area("core", "Fachstudium · gemeinsame Pflichtmodule", 39, 39, "B.OAW.MS.002 B.OAW.MS.011 B.OAW.MS.02 B.OAW.MS.021 B.OAW.MS.05a B.OAW.MS.05b B.OAW.MS.30", true),
      area("external", "Außerfachlicher Kompetenzbereich", 37, 180),
      { ...area("key-skills", "Schlüsselkompetenzen", 9, 180), selectors: ["prefix:SK.", "prefix:SQ."] },
      area("thesis", "Bachelorarbeit", 12, 12, "B.OAW.MS.THESIS", true),
    ]);
    program.focuses = [
      { id: "standard", name: "Ohne Chinesisch als Erstsprache", areas: [area("language", "Chinesische Sprachausbildung", 60, 60, language, true), counted(area("sinology-choice", "Fachstudium · Wahlpflicht", 18, 18, chinaChoices), 2)] },
      { id: "muttersprachlich", name: "Erstsprache und Schulabschluss im chinesischsprachigen Raum", areas: [counted(area("native-choice", "Erstsprachenweg · Wahlpflicht", 18, 18, chinaChoices), 2), area("native-external", "Erstsprachenweg · zusätzliches fachexternes Modulpaket", 38, 180), counted(area("sinology-choice", "Fachstudium · Wahlpflicht", 18, 18, chinaChoices), 2)] },
    ];
    program.modules = program.modules.map((module) => module.code === "B.OAW.MS.021" ? { ...module, grading: "PASS_FAIL" } : module);
    program.startOptions = ["WINTER"];
    program.regulationNotes = [...(program.regulationNotes ?? []), "Außerfachliche Modulpakete müssen aus einem zulässigen Studiengebiet stammen und vollständig erfüllt sein. Der Erstsprachenweg setzt die in der Fachordnung genannten Nachweise voraus.", "Ohne Chinesisch als Erstsprache ist das Auslandssemester mit B.OAW.MS.19 und B.OAW.MS.20 verpflichtend; die Regelplanung liegt im 5. Fachsemester. Für die Bachelorarbeit gelten eigene Zulassungsvoraussetzungen."];
  } else if (program.id === "goe-2fba-erdkunde") {
    program = sameProfiles(program, [area("core", "Pflichtmodule", 54, 54, "B.Geg.03 B.Geg.05 B.Geg.07 B.Geg.09-1 B.Geg.16 B.Geg.21 B.Geg.23 B.Geg.25", true), counted(area("choice", "Wahlpflichtmodule", 12, 12, "B.Geg.32 B.Geg.33 B.Geg.34 B.Geg.35"), 2, 2)]);
    program.teaching = true;
    program.requiredProfessionalisationMode = "TEACHING";
    program.allowedTeachingPartners = teacherPartners;
    program.teachingDidactics = { code: "B.Geg.24", credits: 3, integrated: false };
    program.startOptions = ["WINTER"];
  } else if (program.id === "goe-2fba-sport") {
    program = sameProfiles(program, [area("core", "Gemeinsame Pflichtmodule", 27, 27, "B.IMMS.10 B.Spo.110 B.Spo.120 B.Spo.130", true)]);
    program.focuses = [
      { id: "sport", name: "Sport · für das Lehramtsprofil", requiredProfessionalisationMode: "TEACHING", areas: [area("sport", "Schwerpunkt Sport (nach Abzug 3 C Fachdidaktik)", 39, 39, "B.Spo.210 B.Spo.220 B.Spo.230 B.Spo.250 B.Spo.263 B.Spo.264 B.Spo.272 B.Spo.281", true)] },
      { id: "sportwissenschaften", name: "Sportwissenschaften · ohne Lehramtsprofil", excludedProfessionalisationModes: ["TEACHING"], areas: [area("research-core", "Statistik und Forschung", 11, 11, "B.IMMS.11 B.Spo.350", true), counted(area("methods", "Sportwissenschaftliche Methoden", 16, 24, "B.Spo.310 B.Spo.320 B.Spo.330"), 2), counted(area("research", "Interdisziplinäre Anwendungsfelder", 12, 18, "B.Spo.351 B.Spo.352 B.Spo.353"), 2)] },
    ];
    program.professionalProfiles = [
      { id: "sport-fachwissenschaftlich", name: "Fachwissenschaftliches Profil Sportwissenschaften", mode: "SUBJECT_SPECIFIC", provider: program.id, minCredits: 18, maxCredits: 18, areas: [area("research-project", "Forschungsprojekt", 10, 10, "B.Spo.360", true), counted(area("profile-choice", "Vertiefungsmodul", 8, 8, "B.Spo.310 B.Spo.320 B.Spo.330 B.Spo.361 B.Spo.362"), 1)] },
      { id: "sport-berufsfeld", name: "Berufsfeldbezogenes Profil Sport", mode: "CAREER_ORIENTED", provider: program.id, minCredits: 18, maxCredits: 18, areas: [area("internship", "Berufsfeldpraktikum", 10, 10, "SQ.SoWi.15", true), area("profile-choice", "Berufsfeldmodule", 8, 8, "B.Spo.361 B.Spo.363 B.Spo.364 B.Spo.365 SQ.SoWi.20 SQ.SoWi.21")] },
    ];
    program.teaching = true;
    program.allowedTeachingPartners = teacherPartners;
    program.teachingDidactics = { code: "B.Spo.250", credits: 3, integrated: true };
    program.startOptions = ["WINTER"];
  } else if (program.id === "goe-2fba-studium-generale") {
    program = sameProfiles(program, [{ ...area("open", "Studium generale · zulässige Wahlmodule", 36, 36), selectors: ["all:"] }]);
    program.regulationNotes = ["Im Studium generale sind 36 C aus dem zulässigen Angebot wählbar. Eine starre Trennung in 18 C Schlüsselkompetenzen und 18 C andere Module ist hier keine zusätzliche Pflicht."];
  } else if (program.id === "goe-2fba-lehramt") {
    program = sameProfiles(program, [area("fachdidaktik-fach-a", "Fachdidaktik Fach A", 3, 3), area("fachdidaktik-fach-b", "Fachdidaktik Fach B", 3, 3), area("bildungswissenschaften", "Bildungswissenschaften", 20, 20, "B.BW.010 B.BW.020 B.BW.030", true), { ...area("optional", "Optionalbereich", 10, 10), selectors: ["prefix:SK.", "prefix:SQ.", "prefix:B.BW.", "prefix:B.SPL.", "prefix:B.Erz.", "prefix:B.Div."] }]);
  }

  const override = (reviewedOverrides as unknown as Record<string, { areas?: AreaDefinition[]; programProfiles?: null; focuses?: ProgramDefinition["focuses"]; regulationNotes?: string[]; profileRules?: Record<string, Record<string, Partial<AreaDefinition>>> }>)[program.id];
  if (override) {
    if (override.areas) program.areas = override.areas;
    if (override.programProfiles === null) program.programProfiles = undefined;
    if (override.focuses) program.focuses = override.focuses;
    if (override.regulationNotes) program.regulationNotes = [...(program.regulationNotes ?? []), ...override.regulationNotes];
    for (const [variant, rules] of Object.entries(override.profileRules ?? {})) {
      const profile = program.programProfiles?.[variant];
      if (profile) program.programProfiles = { ...program.programProfiles, [variant]: { ...profile, areas: profile.areas.map((entry) => ({ ...entry, ...(rules[entry.name] ?? {}) })) } };
    }
  }
  if (program.id === "goe-2fba-chinesisch-als-fremdsprache") program.startOptions = ["WINTER"];
  if (program.id === "goe-2fba-vwl") {
    const applied = area("economics", "Ökonomische Fachmodule", 6, 12, "B.WIWI-OPH.0010 B.OAW.MS.002b B.OAW.MS.015 B.OAW.MS.15a");
    applied.selectors!.push("prefix:B.WIWI-VWL.", "prefix:B.WIWI-QMW.");
    const career = counted(area("career", "Berufsfeldmodule", 18, 24, "B.WIWI-BWL.0001 B.WIWI-BWL.0002 B.WIWI-BWL.0003 B.WIWI-OPH.0001 B.WIWI-OPH.0003 B.WIWI-OPH.0004 B.WIWI-OPH.0005 B.WIWI-OPH.0009 B.WIWI-WIN.0001 B.WIWI-WIN.0002 B.WIWI-WIN.0003 B.WIWI-WIN.0004 B.WIWI-WIN.0010 B.WIWI-WIN.0012 B.WIWI-WIN.0015 B.WIWI-WIN.0016 B.WIWI-WIN.0017 B.WIWI-WIN.0018 B.WIWI-WIN.0021 B.WIWI-WIN.0022 B.WIWI-WIP.0001 B.WIWI-WIP.0005 B.WIWI-WIP.0007 B.WIWI-WIP.0008"), 3);
    career.selectors!.push("prefix:B.WIWI-VWL.", "prefix:B.WIWI-QMW.", "prefix:B.WIWI-WB.");
    // Prefix-selected modules also count towards the three required modules.
    career.moduleCountRules = [{ codes: program.modules.filter((module) => career.selectors!.some((selector) => selector.startsWith("prefix:") && module.code.startsWith(selector.slice(7))) || split(career.selectors!.filter((selector) => selector.startsWith("code:")).map((selector) => selector.slice(5)).join(" ")).includes(module.code)).map((module) => module.code), minCount: 3 }];
    program.professionalProfiles = [
      { id: "vwl-fachwissenschaftlich-oekonomik", name: "Fachwissenschaftlich · Angewandte Ökonomik", mode: "SUBJECT_SPECIFIC", provider: program.id, areas: [area("quant", "Quantitative Grundlagen", 6, 14, "B.WIWI-OPH.0002 B.WIWI-OPH.0006 B.WIWI-VWL.0007"), applied] },
      { id: "vwl-fachwissenschaftlich-statistik", name: "Fachwissenschaftlich · Angewandte Statistik", mode: "SUBJECT_SPECIFIC", provider: program.id, areas: [area("statistics", "Statistische Grundlagen", 12, 12, "B.Inf.1131 B.WIWI-QMW.0012", true), area("quant", "Quantitative Module", 6, 10, "B.Inf.1101 B.Inf.1102 B.WIWI-BWL.0005 B.WIWI-BWL.0006 B.WIWI-BWL.0023 B.WIWI-BWL.0035 B.WIWI-BWL.0038 B.WIWI-BWL.0113 B.WIWI-WB.0001 B.WIWI-WIN.0003 B.WIWI-WIP.0007")] },
      { id: "vwl-berufsfeld", name: "Berufsfeldbezogenes Profil VWL", mode: "CAREER_ORIENTED", provider: program.id, areas: [career] },
    ];
  }
  if (program.id === "goe-ba-wirtschaftspaedagogik") {
    program.focuses = [
      ["deutsch", "Deutsch", "B.Ger."], ["englisch", "Englisch", "B.Eng."], ["religion", "Evangelische Religion", "B.EvRel.", "B.Theo."],
      ["franzoesisch", "Französisch", "B.Frz."], ["informatik", "Informatik", "B.Inf."], ["mathematik", "Mathematik", "B.Mat."],
      ["politik", "Politikwissenschaft", "B.Pol."], ["spanisch", "Spanisch", "B.Spa."], ["sport", "Sport", "B.Spo.", "B.IMMS."],
    ].map(([id, name, ...prefixes]) => ({ id: `zweitfach-${id}`, name: `Zweites Unterrichtsfach: ${name}`, replacesAreas: ["Zweites Unterrichtsfach"], areas: [{ ...area("second-subject", `Zweites Unterrichtsfach · ${name}`, 36, 36), selectors: prefixes.map((prefix) => `prefix:${prefix}`) }] }));
    program.regulationIssues = [...(program.regulationIssues ?? []), "Die Pflicht- und Wahlstruktur des zweiten Unterrichtsfachs ist hier noch nicht vollständig automatisiert. Dessen 36 C müssen zusätzlich anhand der einschlägigen Fachordnung geprüft werden."];
  }
  if (program.id === "goe-bsc-volkswirtschaftslehre-2026") {
    program.focuses = undefined;
    program.areas = program.areas.map(fixVwlSeminarCode);
    program.programProfiles = Object.fromEntries(Object.entries(program.programProfiles ?? {}).map(([key, profile]) => [key, { ...profile, areas: profile.areas.map(fixVwlSeminarCode) }]));
    const oldProfile = program.programProfiles.OPTION_A_UEBERGANG;
    if (oldProfile) oldProfile.areas = oldProfile.areas.map((entry) => entry.id === "language-transition" ? { ...entry, name: "Wirtschaftsfremdsprachen / Ersatz bei externem C1-Nachweis", requiredGroups: [], selectors: selectors("SK.FS.EN-FW-C1-1 SK.FS.EN-FW-C1-2").concat("prefix:B.WIWI-VWL.", "prefix:B.WIWI-QMW.") } : entry);
    const newProfile = program.programProfiles.OPTION_B_NEU;
    if (newProfile) newProfile.areas = newProfile.areas.map((entry) => entry.id === "electives" ? { ...entry, creditLimits: [{ name: "Fremdsprachen", selectors: ["prefix:SK.FS."], maxCredits: 12 }, { name: "Schlüsselkompetenzen ohne Fremdsprachen", selectors: ["prefix:SK.", "prefix:SQ."], excludeSelectors: ["prefix:SK.FS."], maxCredits: 12 }] } : entry);
    program.modules = program.modules.filter((module) => module.code !== "B.WIWI-BWL.0128");
    program.regulationNotes = [...(program.regulationNotes ?? []), "Die auf Antrag im Zeugnis ausweisbaren 24-C-Schwerpunkte sind optionale Zusatznachweise innerhalb des regulären Studiums. Sie bilden keine zusätzlichen Pflichtbereiche und werden hier nicht gesondert bestätigt.", "Beim Seminar 0128 weicht die Codeangabe in einer PStO-Liste (B.WIWI-BWL.0128) vom Modulverzeichnis und der Schwerpunktliste (B.WIWI-VWL.0128) ab. Die Planung verwendet VWL.0128; bei dessen Anrechnung ist die Abweichung mit dem Prüfungsamt zu klären."];
    program.regulationNotes.push("Übergangsordnung: Die 12 C Wirtschaftsfremdsprachen können bei dem nach § 7 Abs. 2 anerkannten externen C1-Nachweis durch 12 C volkswirtschaftliche Spezialisierung ersetzt werden. Die Zulässigkeit des Nachweises wird nicht automatisch bestätigt.", "Neue Ordnung: Im Wahlbereich gelten höchstens 12 C Fremdsprachen und höchstens 12 C andere Schlüsselkompetenzen. Deutsch und die eigene Muttersprache sind ausgeschlossen; Englisch ist nur im zulässigen C-Niveau anrechenbar. Sprache und Nachweise sind zusätzlich manuell zu prüfen.");
  }
  if (program.id === "goe-ba-sustainable-development-studies") {
    program.regulationNotes = [...(program.regulationNotes ?? []), "Der vorgeschriebene Auslandsaufenthalt, seine Nachweise und Ausnahmen werden nicht allein durch die Credit-Auswertung bestätigt. Zulassung zur Bachelorarbeit und eventuelle Modulersatzentscheidungen sind gesondert zu prüfen."];
  }
  if (["bsc-betriebswirtschaftslehre-goettingen", "bsc-wirtschaftsinformatik-goettingen"].includes(program.id)) {
    const isBwl = program.id === "bsc-betriebswirtschaftslehre-goettingen";
    const old = program.programProfiles?.OPTION_A_UEBERGANG;
    const current = program.programProfiles?.OPTION_B_NEU;
    const orientation = old?.areas.find((entry) => entry.id === "orientierungsphase");
    if (orientation?.requiredGroups) {
      orientation.selectors = orientation.requiredGroups.flat().map((code) => `code:${code}`);
      const substitutions = orientation.requiredGroups.filter((group) => group.length > 1);
      orientation.moduleCountRules = substitutions.map((codes) => ({ codes, minCount: 1, maxCount: 1 }));
      const replacementCodes = new Set(substitutions.map((group) => group[1]));
      const previousCodes = new Set(substitutions.map((group) => group[0]));
      program.modules = program.modules.map((module) => {
        const oldTaxModule = isBwl && module.code === "B.WIWI-BWL.0001" && module.name === "Unternehmenssteuern I";
        if (previousCodes.has(module.code) || oldTaxModule) {
          return { ...module, validUntil: { year: 2026, season: "SUMMER" } };
        }
        if (!replacementCodes.has(module.code)) return module;
        return {
          ...module,
          validFrom: { year: 2026, season: "WINTER" },
          profileAssignments: {
            ...module.profileAssignments,
            OPTION_A_UEBERGANG: {
              ...module.profileAssignments?.OPTION_A_UEBERGANG,
              defaultArea: orientation.id,
            },
          },
        };
      });
    }
    if (old && isBwl) old.creditPools = [{ id: "bwl-advanced-total", name: "BWL-Vertiefung und Spezialisierung zusammen", areaIds: old.areas.filter((entry) => ["Betriebswirtschaftliche Vertiefung", "Betriebswirtschaftliche Spezialisierung"].includes(entry.name)).map((entry) => entry.id), minCredits: 60, maxCredits: 102 }];
    if (current && !isBwl) current.creditPools = [{ id: "winf-specialisation-total", name: "Spezialisierung einschließlich wissenschaftlichem Arbeiten und Seminar", areaIds: current.areas.filter((entry) => entry.name.startsWith("Spezialisierung ") || entry.name === "Wissenschaftliches Arbeiten und Seminar").map((entry) => entry.id), minCredits: 51, maxCredits: 63 }];
    for (const profile of [old, current]) {
      if (!profile) continue;
      profile.areas = profile.areas.map((entry) => /Wahlbereich/.test(entry.name) ? { ...entry, creditLimits: [
        ...(isBwl ? [{ name: "Fremdsprachen", selectors: ["prefix:SK.FS."], maxCredits: 18 }] : []),
        { name: "Schlüsselkompetenzen ohne Fremdsprachen", selectors: ["prefix:SK.", "prefix:SQ."], excludeSelectors: ["prefix:SK.FS."], maxCredits: 12 },
      ] } : entry);
    }
    program.regulationNotes = [...(program.regulationNotes ?? []), "Sprachmodule in Deutsch und in der eigenen Muttersprache sind im Wahlbereich ausgeschlossen. Für Englisch gelten die besonderen Niveauvorgaben der jeweiligen Ordnung. Die persönliche Zulässigkeit ist zusätzlich zu den Credit-Grenzen zu prüfen."];
  }

  const subjectSourcePrefix: Record<string,string> = { "goe-ba-moderne-sinologie":"moderne-sinologie", "goe-2fba-chinesisch-als-fremdsprache":"caf-2fba", "goe-2fba-modernes-china":"modernes-china", "goe-2fba-erdkunde":"erdkunde", "goe-2fba-sport":"sport-2fba", "goe-2fba-vwl":"vwl-2fba", "goe-2fba-lehramt":"2fba-", "goe-2fba-studium-generale":"2fba-" };
  const prefix = subjectSourcePrefix[program.id];
  if (prefix) program.sources = subjectSources.sources.filter((source) => source.file.startsWith(prefix)).map((source) => ({ title: source.title, url: source.url, date: "2026-11-06" }));
  if (["bsc-betriebswirtschaftslehre-goettingen", "bsc-wirtschaftsinformatik-goettingen", "goe-ba-wirtschaftspaedagogik", "goe-bsc-volkswirtschaftslehre-2026", "goe-ba-sustainable-development-studies"].includes(program.id)) {
    const id = program.id.toLowerCase();
    const key = id.includes("sds") || id.includes("sustainable") ? "sds" : id.includes("wipaed") || id.includes("wirtschaftspaed") ? "wipaed" : id.includes("winf") || id.includes("wirtschaftsinformatik") ? "winf" : id.includes("vwl") || id.includes("volkswirtschaft") ? "vwl" : "bwl";
    program.sources = economicsSources.sources.filter((source) => source.file.startsWith(key) || source.file.startsWith("01-RPO")).map((source) => ({ title: source.title, url: source.url, date: "2026-11-06" }));
    program.regulationNotes = [...(program.regulationNotes ?? []), "Studienbeginn ab WiSe 2026/27: neue Ordnung. Frühere Kohorten: Übergangsordnung bis einschließlich SoSe 2029 oder beantragter, nicht rückgängig zu machender Wechsel. Gespeicherte alte Modulleistungen werden nicht automatisch umgerechnet."];
  }
  return program;
}

function fixVwlSeminarCode(area: AreaDefinition): AreaDefinition {
  return { ...area, requiredGroups: area.requiredGroups?.map((group) => group.map((code) => code === "B.WIWI-BWL.0128" ? "B.WIWI-VWL.0128" : code)) };
}
