import { readdir, readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  displayDegree,
  modulesForProgram,
  parseLegacyProgrammeV2,
  parseProgrammeDocument,
  programmeAreas,
  toDomainProgramme,
  type CatalogModule,
  type ProgramDefinition,
} from "../services/catalog";

const legacyV2 = `
#STUDIENPLANER-ERWEITERUNG-V2
#META type=SUBJECT
#META id=fach-test
#META origin=USER
#META degree=2FBA
#META degreeLevel=BACHELOR
#META targetCredits=66
#META regularSemesters=6
#META initialSemesters=4
#META startOption=WINTER
#META variant=old|Bisherige Ordnung|Nur für frühere Starts
#META focus=data|Data Science|Optionale Vertiefung|fach-a,fach-b
#META focusArea=data|data-area|Datenmodule|12|24|Auswahl|prefix:T.DATA.
#META professionalProfile=career|Berufsfeld|CAREER_ORIENTED|Fakultät|6|18|Praxisprofil|fach-x
#META professionalArea=career|practice|Praxis|6|18|Praxisanteil|category:Praxis
#META incompatible=fach-gesperrt,fach-zwei
#META thesisEligible=true
#META credits=66
program=Testfach – Universität Göttingen
description=Ein sicherer Testkatalog.
version=2.5
profile.A.name=Alte Ordnung
profile.A.checkpoint=Gesamtabschluss prüfen.
profile.A.area.Pflicht & Wahl=6;12;2;Hinweis; mit Semikolon;T.CORE.1,T.CORE.OLD|T.CORE.2
profile.B.name=Neue Ordnung
profile.B.area.Pflicht & Wahl=6;12;1;Neuer Bereich.;T.CORE.1|T.CORE.2
code;name;credits;sws;offered;category;grading;color;description;edition;defaultA;eligibleA;defaultB;eligibleB
T.CORE.1;Grundlagen;6;4;Wintersemester;Pflicht & Wahl;NUMERIC;blue;Beschreibung;CURRENT;Pflicht & Wahl;Pflicht & Wahl|Freie Wahl;Pflicht & Wahl;Pflicht & Wahl
T.PASS.1;Praxis;3;2;Jedes Semester;Praxis;PASS_FAIL;green;;COMMON;;;;
`;

function validV3(overrides: Partial<ProgramDefinition> = {}): ProgramDefinition {
  return {
    schemaVersion: 3,
    id: "example-bsc",
    revision: "2026",
    kind: "MONO_PROGRAM",
    origin: "BUNDLED",
    name: "Beispielstudiengang",
    description: "Testprogramm",
    degree: { level: "BACHELOR", credits: 180, semesters: 6 },
    startOptions: ["WINTER", "SUMMER"],
    sources: [{ title: "PStO", date: "2026", pages: "1–4" }],
    areas: [{ id: "core", name: "Pflicht", minCredits: 6, maxCredits: 12, priority: 1 }],
    variants: [{ id: "new", name: "Neue Ordnung", description: "Ab 2026" }],
    modules: [
      {
        code: "B.EX.1",
        name: "Beispielmodul",
        credits: 6,
        category: "Pflicht",
        eligibleAreas: ["core"],
        profileAssignments: {
          OPTION_B_NEU: { defaultArea: "core", eligibleAreas: ["core"] },
        },
      },
    ],
    recommendedPlans: [
      { id: "winter", name: "Winterstart", startTerm: "WINTER", semesters: [["B.EX.1"]] },
    ],
    focuses: [{ id: "data", name: "Data", areas: [{ id: "data", name: "Data" }] }],
    professionalProfiles: [
      { id: "career", name: "Beruf", mode: "CAREER_ORIENTED", minCredits: 6 },
    ],
    ...overrides,
  };
}

function response(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, ...init });
}

function stubFetch(responses: Readonly<Record<string, Response | (() => Response)>>) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const defaults: Record<string, () => Response> = {
      "/data/handbook-facts.json": () => response(JSON.stringify({ checkedAt: "2026-11-06", programmes: {} })),
      "/data/official-modules.json": () => response(JSON.stringify({ schemaVersion: 1, modules: [] })),
    };
    const configured = responses[url] ?? defaults[url];
    if (!configured) return new Response("Nicht gefunden", { status: 404 });
    return typeof configured === "function" ? configured() : configured.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("Legacy-V2-Parser", () => {
  it("übernimmt Profile, Regeln, Module und optionale Zwei-Fächer-Metadaten", () => {
    const program = parseLegacyProgrammeV2(legacyV2);

    expect(program).toMatchObject({
      schemaVersion: 3,
      id: "fach-test",
      kind: "SUBJECT",
      origin: "USER",
      subjectCredits: 66,
      thesisEligible: true,
      startOptions: ["WINTER"],
      degree: { id: "2FBA", level: "BACHELOR", credits: 66, semesters: 6, initialSemesters: 4 },
    });
    expect(program.programProfiles?.OPTION_A_UEBERGANG?.checkpoints).toEqual([
      "Gesamtabschluss prüfen.",
    ]);
    expect(program.programProfiles?.OPTION_A_UEBERGANG?.areas[0]).toMatchObject({
      id: "pflicht-wahl",
      name: "Pflicht & Wahl",
      minCredits: 6,
      maxCredits: 12,
      description: "Hinweis; mit Semikolon",
      requiredGroups: [["T.CORE.1", "T.CORE.OLD"], ["T.CORE.2"]],
    });
    expect(program.modules[0]).toMatchObject({
      code: "T.CORE.1",
      grading: "NUMERIC",
      eligibleAreas: ["Pflicht & Wahl", "Freie Wahl"],
      profileAssignments: {
        OPTION_A_UEBERGANG: {
          defaultArea: "Pflicht & Wahl",
          eligibleAreas: ["Pflicht & Wahl", "Freie Wahl"],
        },
      },
    });
    expect(program.modules[1]).toMatchObject({ grading: "PASS_FAIL", edition: "COMMON" });
    expect(program.focuses?.[0]).toMatchObject({
      id: "data",
      incompatibleSubjects: ["fach-a", "fach-b"],
      areas: [{ id: "data-area", selectors: ["prefix:T.DATA."] }],
    });
    expect(program.professionalProfiles?.[0]).toMatchObject({
      id: "career",
      mode: "CAREER_ORIENTED",
      areas: [{ id: "practice", selectors: ["category:Praxis"] }],
    });
  });

  it("lehnt fehlende Identität und unbekannte Kern-Enumeinträge verständlich ab", () => {
    expect(() => parseLegacyProgrammeV2("#STUDIENPLANER-ERWEITERUNG-V2\nversion=2"))
      .toThrow(/Studiengangsname/);
    expect(() => parseLegacyProgrammeV2(legacyV2.replace("type=SUBJECT", "type=EXECUTABLE")))
      .toThrow(/ungültiges Format/);
    expect(() => parseLegacyProgrammeV2(legacyV2.replace("degreeLevel=BACHELOR", "degreeLevel=ROOT")))
      .toThrow(/ungültiges Format/);
  });

  it("überspringt beschädigte Modulzeilen statt Null-Credit-Module einzuschleusen", () => {
    const malformed = `${legacyV2}\nT.BAD;Defekt;6xyz;-2;WiSe;Pflicht;NUMERIC;x;;CURRENT;;;;`;
    const program = parseLegacyProgrammeV2(malformed);
    expect(program.modules.map((module) => module.code)).not.toContain("T.BAD");
  });
});

describe("V3-Dokumente und Domain-Mapping", () => {
  it("liest alle mitgelieferten V2-/V3-Programme mit eindeutigen IDs", async () => {
    const directory = new URL("../../public/data/programs/", import.meta.url);
    const files = (await readdir(directory)).filter((file) => file.endsWith(".studiengang"));
    const programs = await Promise.all(
      files.map(async (file) =>
        parseProgrammeDocument(await readFile(new URL(file, directory), "utf8")),
      ),
    );

    expect(files).toHaveLength(13);
    expect(new Set(programs.map((program) => program.id)).size).toBe(programs.length);
    expect(programs.every((program) => program.modules.length > 0)).toBe(true);
  });

  it("erhält optionale V3-Strukturen beim JSON-Parsing", () => {
    const parsed = parseProgrammeDocument(`\uFEFF  ${JSON.stringify(validV3())}`);
    expect(parsed.sources?.[0]).toEqual({ title: "PStO", date: "2026", pages: "1–4" });
    expect(parsed.recommendedPlans?.[0]?.semesters).toEqual([["B.EX.1"]]);
    expect(parsed.variants?.[0]?.id).toBe("new");
    expect(parsed.focuses?.[0]?.areas?.[0]?.id).toBe("data");
    expect(parsed.professionalProfiles?.[0]?.mode).toBe("CAREER_ORIENTED");
    expect(parsed.modules[0]?.profileAssignments?.OPTION_B_NEU).toEqual({
      defaultArea: "core",
      eligibleAreas: ["core"],
    });
  });

  it("validiert nicht nur die V3-Hülle, sondern auch Enums und numerische Pflichtfelder", () => {
    expect(() => parseProgrammeDocument(JSON.stringify(validV3({ kind: "ROOT" as ProgramDefinition["kind"] }))))
      .toThrow(/ungültiges Format/);
    expect(() => parseProgrammeDocument(JSON.stringify(validV3({ degree: { level: "BACHELOR", credits: -1, semesters: 0 } }))))
      .toThrow(/ungültiges Format/);
    expect(() => parseProgrammeDocument(JSON.stringify(validV3({ modules: [{ code: "X", name: "X", credits: 0 }] }))))
      .toThrow(/ungültiges Format/);
  });

  it("reichert Module an, bewahrt Programmwerte und setzt sichere Domain-Defaults", () => {
    const program = validV3({ origin: undefined });
    const official = new Map<string, CatalogModule>([
      [
        "B.EX.1",
        {
          code: "B.EX.1",
          name: "Amtlicher Name",
          credits: 9,
          sws: 4,
          offered: "Wintersemester",
          description: "Amtliche Beschreibung",
          grading: "PASS_FAIL",
          edition: "COMMON",
        },
      ],
    ]);
    const domain = toDomainProgramme(program, official);

    expect(domain.origin).toBe("BUNDLED");
    expect(domain.sources?.[0]?.title).toBe("PStO");
    expect(domain.modules[0]).toMatchObject({
      code: "B.EX.1",
      name: "Beispielmodul",
      credits: 6,
      sws: 4,
      offered: "Wintersemester",
      description: "Amtliche Beschreibung",
      grading: "PASS_FAIL",
      edition: "COMMON",
      category: "Pflicht",
    });
  });

  it("führt Modulcodes ohne Beachtung der Schreibweise nur einmal", () => {
    const program = validV3({
      modules: [
        { code: "B.EX.1", name: "Erster", credits: 6, category: "Pflicht" },
        { code: "b.ex.1", name: "Dublette", credits: 6, category: "Pflicht" },
      ],
    });
    expect(modulesForProgram(program, new Map())).toHaveLength(1);
  });

  it("behält eine ausdrücklich historische Fassung mit eigener Identität und unveränderten Credits", () => {
    const program = validV3({
      modules: [
        { code: "B.EX.1", name: "Aktuelles Modul", credits: 6, category: "Pflicht", edition: "CURRENT" },
        { code: "B.EX.1", name: "Historisches Modul", credits: 8, category: "Pflicht", edition: "LEGACY" },
      ],
    });
    const official = new Map([["B.EX.1", { code: "B.EX.1", name: "Aktuelles Modul", credits: 6, moduleVersion: 2 }]]);
    const [current, legacy] = modulesForProgram(program, official);
    expect(current).toMatchObject({ name: "Aktuelles Modul", credits: 6, moduleVersion: 2 });
    expect(legacy).toMatchObject({ id: `${program.id}:B.EX.1:legacy`, name: "Historisches Modul", credits: 8 });
    expect(legacy.moduleVersion).toBeUndefined();
  });

  it("sortiert Bereiche defensiv und formatiert Abschlüsse", () => {
    const program = validV3({
      areas: [
        { id: "late", name: "Spät", priority: 10 },
        { id: "early", name: "Früh", priority: 1 },
      ],
    });
    expect(programmeAreas(program).map((area) => area.id)).toEqual(["early", "late"]);
    expect(displayDegree(program.degree)).toBe("Bachelor · 180 C · 6 Semester");
  });
});

describe("sicherer Katalog-Loader", () => {
  async function loadCatalog() {
    return (await import("../services/catalog")).loadCatalog();
  }
  it("blockiert Pfadtraversal, nicht-string Einträge und doppelte Manifestdateien", async () => {
    for (const programs of [
      ["../secret.studiengang"],
      [42],
      ["safe.studiengang", "safe.studiengang"],
    ]) {
      const fetchMock = stubFetch({
        "/data/programs/index.json": () =>
          response(JSON.stringify({ schemaVersion: 1, programs })),
      });
      await expect(loadCatalog()).rejects.toThrow(/unsichere Einträge/);
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        "/data/programs/index.json", "/data/official-modules.json", "/data/handbook-facts.json",
      ]);
      vi.unstubAllGlobals();
    }
  });

  it("bricht anhand der deklarierten Größe vor dem Einlesen ab", async () => {
    stubFetch({
      "/data/programs/index.json": response("{}", {
        headers: { "content-length": String(12 * 1024 * 1024 + 1) },
      }),
    });
    await expect(loadCatalog()).rejects.toThrow(/unerwartet groß/);
  });

  it("lädt sichere Programme, verwirft kaputte amtliche Module und nimmt die neueste Revision", async () => {
    const program = validV3();
    stubFetch({
      "/data/programs/index.json": response(
        JSON.stringify({ schemaVersion: 1, programs: ["safe.studiengang"] }),
      ),
      "/data/programs/safe.studiengang": response(JSON.stringify(program)),
      "/data/official-modules.json": response(
        JSON.stringify({
          schemaVersion: 1,
          modules: [
            { code: "B.EX.1", name: "Alt", credits: 6, sourceYear: 2024, moduleVersion: 1 },
            { code: "B.EX.1", name: "Neu", credits: 6, sourceYear: 2026, moduleVersion: 2 },
            { code: "", name: "Defekt", credits: 6 },
            { code: "BAD", name: "Defekt", credits: "sechs" },
          ],
        }),
      ),
    });

    const catalog = await loadCatalog();
    expect(catalog.programs).toHaveLength(1);
    expect(catalog.officialModules.size).toBe(1);
    expect(catalog.officialModules.get("B.EX.1")?.name).toBe("Neu");
    expect(Number.isNaN(Date.parse(catalog.loadedAt))).toBe(false);
  });

  it("meldet einen ungültigen amtlichen Katalog kontrolliert", async () => {
    stubFetch({
      "/data/programs/index.json": response(
        JSON.stringify({ schemaVersion: 1, programs: ["safe.studiengang"] }),
      ),
      "/data/programs/safe.studiengang": response(JSON.stringify(validV3())),
      "/data/official-modules.json": response(JSON.stringify({ schemaVersion: 9, modules: {} })),
    });
    await expect(loadCatalog()).rejects.toThrow(/Modulkatalog.*ungültig/);
  });
});
