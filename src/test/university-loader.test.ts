import { afterEach, describe, expect, it, vi } from "vitest";
import type { CourseModule } from "../domain/models";
import { officialSourceUrl } from "../ui/OfficialSourceLink";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
describe("Amtliche Katalogdateien", () => {
  it("lädt Bruch-Credits, Studienfachnamen und den originalen PDF-Beleg ohne automatische Anrechnung", async () => {
    const index = { schemaVersion: 1, checkedAt: "2026-11-07", shards: [{ id: "science", name: "Naturwissenschaften", file: "shards/science.json", moduleCount: 1 }], programmeList: [{ programmeId: "official-test", name: "Teststudium" }], sources: [{ id: "amii", title: "Amtliche Mitteilungen 2021/1", url: "https://www.uni-goettingen.de/de/1.html", year: 2021 }] };
    const shard = { schemaVersion: 1, modules: [{ programmeIds: ["official-test"], code: "M.Test.42", moduleVersion: 2, title: "Experiment", credits: 2.5, sws: 0.5, years: [2021, 2022], gradeMode: "PASS_FAIL", sourceRefs: [{ sourceId: "amii", page: 17 }] }] };
    vi.stubGlobal("fetch", vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("index.json") ? index : shard))));
    const { loadUniversityModules } = await import("../services/university-catalog");
    const modules = await loadUniversityModules();
    expect(modules[0]).toMatchObject({ credits: 2.5, sws: 0.5, programmeNames: ["Teststudium"], gradeMode: "PASS_FAIL", sourcePage: 17, catalogueYears: [2021, 2022], defaultAreaId: null, requiresRecognition: true });
    expect(modules[0].sourceUrl).toBe(index.sources[0].url);
  });
  it("verwirft Pfade außerhalb des eingebauten Katalogs", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ schemaVersion: 1, shards: [{ id: "bad", file: "../private.json" }] }))));
    const { loadUniversityIndex } = await import("../services/university-catalog");
    await expect(loadUniversityIndex()).rejects.toThrow("ungültig");
  });
  it("übernimmt eine Bereichszuordnung nur bei einer eindeutigen, bestätigten Fassung desselben Handbuchjahres", async () => {
    const index = { schemaVersion: 1, shards: [{ id: "test", name: "Test", file: "shards/test.json", moduleCount: 1 }] };
    const record = { code: "B.EX.1", title: "Beispielmodul", credits: 6, sws: 2, gradeMode: "NUMERIC", moduleVersion: 2, years: [2026] };
    vi.stubGlobal("fetch", vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("index.json") ? index : { modules: [record] }))));
    const { adaptUniversityModules, loadUniversityModules } = await import("../services/university-catalog");
    const [documented] = await loadUniversityModules();
    const programmeModule: CourseModule = { ...documented, id: "programme", programmeId: "degree", defaultAreaId: "pflicht", eligibleAreaIds: ["pflicht"], requiresRecognition: false };

    expect(adaptUniversityModules([documented], [programmeModule])[0]).toMatchObject({ requiresRecognition: false, defaultAreaId: "pflicht" });
    for (const mismatch of [
      { catalogueYears: [2025] },
      { gradeModeStatus: "UNKNOWN" as const },
      { swsStatus: "UNKNOWN" as const },
      { gradeMode: "PASS_FAIL" as const },
    ]) {
      const historical = { ...documented, ...mismatch };
      expect(adaptUniversityModules([historical], [programmeModule])[0]).toBe(historical);
    }
    expect(adaptUniversityModules([documented], [programmeModule, { ...programmeModule, id: "other", defaultAreaId: "wahl" }])[0]).toBe(documented);
  });
  it("erhält amtliche Null-Credit-Fassungen und kennzeichnet gemischte oder unbekannte Bewertung", async () => {
    const index = { schemaVersion: 1, shards: [{ id: "law", name: "Jura", file: "shards/law.json", moduleCount: 2 }] };
    const records = ["MIXED", "UNKNOWN"].map((gradeMode, index) => ({ code: `S.RW.${index}`, title: "Amtlicher Sonderfall", credits: 0, sws: null, gradeMode, moduleVersion: null, years: [2025] }));
    vi.stubGlobal("fetch", vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("index.json") ? index : { modules: records }))));
    const { loadUniversityModules } = await import("../services/university-catalog");
    const modules = await loadUniversityModules();
    expect(modules.map((module) => module.gradeModeStatus)).toEqual(["MIXED", "UNKNOWN"]);
    expect(modules.every((module) => module.credits === 0 && module.gradeMode === "NUMERIC" && module.swsStatus === "UNKNOWN" && module.requiresRecognition)).toBe(true);
    expect(modules[0].moduleVersion).toBeUndefined();
  });
  it("teilt Shard-Ladevorgänge zwischen Aufrufern und liefert jedem eigenen Fortschritt", async () => {
    const index = { schemaVersion: 1, checkedAt: "2026-11-07", shards: [
      { id: "one", name: "Eins", file: "shards/one.json", moduleCount: 1 },
      { id: "two", name: "Zwei", file: "shards/two.json", moduleCount: 1 },
    ] };
    const record = (code: string) => ({ modules: [{ code, title: code, credits: 6, sws: 2, years: [2026] }] });
    const fetch = vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("index.json") ? index : record(path.includes("one") ? "M.ONE" : "M.TWO"))));
    vi.stubGlobal("fetch", fetch);
    const { loadUniversityModules } = await import("../services/university-catalog");
    const first: Array<[number, number]> = [];
    const second: Array<[number, number]> = [];
    const [left, right] = await Promise.all([
      loadUniversityModules((loaded, total) => first.push([loaded, total])),
      loadUniversityModules((loaded, total) => second.push([loaded, total])),
    ]);
    expect(left).toBe(right);
    expect(left.map((module) => module.code)).toEqual(["M.ONE", "M.TWO"]);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(first[first.length - 1]).toEqual([2, 2]);
    expect(second[second.length - 1]).toEqual([2, 2]);
    const cached: Array<[number, number]> = [];
    expect(await loadUniversityModules((loaded, total) => cached.push([loaded, total]))).toBe(left);
    expect(cached).toEqual([[2, 2]]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("lädt für Mein Studiengang nur die passende Fakultätsdatei", async () => {
    const index = { schemaVersion: 1 as const, checkedAt: "2026-11-07", shards: [
      { id: "economics", name: "Wirtschaftswissenschaftliche Fakultät", file: "shards/economics.json", moduleCount: 1 },
      { id: "law", name: "Juristische Fakultät", file: "shards/law.json", moduleCount: 1 },
    ], programmeList: [{ programmeId: "official-bwl", name: "Betriebswirtschaftslehre", facultyId: "economics" }] };
    const fetch = vi.fn(async (path: string) => new Response(JSON.stringify(path.endsWith("index.json") ? index : { modules: [{ code: "B.WIWI.1", title: "BWL", credits: 6, years: [2026] }] })));
    vi.stubGlobal("fetch", fetch);
    const { loadUniversityProgrammeModules, selectProgrammeShardIds } = await import("../services/university-catalog");
    expect(selectProgrammeShardIds(index, [], "Betriebswirtschaftslehre (B.Sc.) – Universität Göttingen")).toEqual(["economics"]);
    const modules = await loadUniversityProgrammeModules([], "Betriebswirtschaftslehre (B.Sc.) – Universität Göttingen");
    expect(modules.map((module) => module.code)).toEqual(["B.WIWI.1"]);
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(["/data/university-catalog/index.json", "/data/university-catalog/shards/economics.json"]);
  });
  it("entfernt fehlgeschlagene Shard-Promises und erlaubt einen sauberen Retry", async () => {
    const index = { schemaVersion: 1, checkedAt: "2026-11-07", shards: [{ id: "retry", name: "Retry", file: "shards/retry.json", moduleCount: 1 }] };
    let shardAttempts = 0;
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      if (path.endsWith("index.json")) return new Response(JSON.stringify(index));
      shardAttempts += 1;
      if (shardAttempts === 1) return new Response("Fehler", { status: 503 });
      return new Response(JSON.stringify({ modules: [{ code: "M.RETRY", title: "Retry", credits: 6, years: [2026] }] }));
    }));
    const { loadUniversityModules } = await import("../services/university-catalog");
    await expect(loadUniversityModules()).rejects.toThrow("noch nicht verfügbar");
    await expect(loadUniversityModules()).resolves.toHaveLength(1);
    expect(shardAttempts).toBe(2);
  });
  it("öffnet ausschließlich den amtlichen HTTPS-Host ohne Zugangsdaten", () => {
    expect(officialSourceUrl("https://www.uni-goettingen.de/de/712236.html")).toContain("712236");
    for (const url of ["file:///etc/passwd", "https://www.uni-goettingen.de.evil.example/x", "https://x@www.uni-goettingen.de/x", "javascript:alert(1)", "https://www.uni-goettingen.de:8443/x"]) expect(officialSourceUrl(url)).toBeNull();
  });
});
