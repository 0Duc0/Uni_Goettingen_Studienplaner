/// <reference types="node" />
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { validateCourseModule } from "../domain/factories";
import { groupModuleVersions, normalizeLibraryText } from "../domain/module-library";

const root = new URL("../../", import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("Gesamter gebündelter Göttinger Dokumentenkatalog", () => {
  it("besitzt für jede Fassung gültige Quellen und vollständig verarbeitete Jahresarchive", () => {
    const index = readJson("public/data/university-catalog/index.json");
    const inventory = readJson("docs/regulations/history/university-catalog-sources.json");
    const sources = new Map<string, { pageCount: number }>(inventory.sources.map((source: { id: string; pageCount: number }) => [source.id, source]));
    let count = 0;
    for (const shard of index.shards) {
      const data = readJson(`public/data/university-catalog/${shard.file}`);
      expect(data.modules.length).toBe(shard.moduleCount);
      for (const module of data.modules) {
        expect(module.years.length, module.code).toBeGreaterThan(0);
        expect(module.sourceRefs.length, module.code).toBeGreaterThan(0);
        for (const reference of module.sourceRefs) {
          const source = sources.get(reference.sourceId);
          expect(source, `${module.code}: ${reference.sourceId}`).toBeDefined();
          expect(reference.page).toBeGreaterThan(0);
          expect(reference.page).toBeLessThanOrEqual(source!.pageCount);
        }
      }
      count += data.modules.length;
    }
    expect(count).toBe(index.moduleCount);
    expect(index.coverage.years.map((year: { year: number }) => year.year)).toEqual([2021, 2022, 2023, 2024, 2025, 2026]);
    for (const year of index.coverage.years) expect(year.processedIssues).toBe(year.expectedIssues);
  });

  it("lädt jede Fassung innerhalb der nativen Persistenzgrenzen", async () => {
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      if (!/^\/data\/university-catalog\/[a-zA-Z0-9_./-]+\.json$/.test(path) || path.includes("..")) throw new Error("Ungültiger Testpfad");
      return new Response(readFileSync(new URL(`public${path}`, root), "utf8"));
    }));
    const { loadUniversityModules } = await import("../services/university-catalog");
    const modules = await loadUniversityModules();
    expect(modules.length).toBe(readJson("public/data/university-catalog/index.json").moduleCount);
    const familyKey = (code: string) => normalizeLibraryText(code).replace(/\s+/g, "");
    const families = new Map(groupModuleVersions(modules).map((family) => [familyKey(family.code), family]));
    for (const module of modules) {
      // Jede abweichende amtliche Angebotsangabe muss auch nach der
      // Zusammenfassung als auswählbare Fassung verfügbar bleiben.
      expect(families.get(familyKey(module.code))?.versions.some((version) => version.moduleVersion === module.moduleVersion && version.credits === module.credits && normalizeLibraryText(version.offered).replace(/\s+/g, " ") === normalizeLibraryText(module.offered).replace(/\s+/g, " ")), module.code).toBe(true);
      expect(() => validateCourseModule(module), module.code).not.toThrow();
      expect([...module.name].length, module.code).toBeLessThanOrEqual(300);
      expect([...module.programmeId].length, module.code).toBeLessThanOrEqual(160);
      expect([...module.id].length, module.code).toBeLessThanOrEqual(160);
      expect([...module.offered].length, module.code).toBeLessThanOrEqual(300);
      expect([...module.category].length, module.code).toBeLessThanOrEqual(300);
      expect([...module.source].length, module.code).toBeLessThanOrEqual(1000);
      expect(module.keywords.length, module.code).toBeLessThanOrEqual(100);
      for (const keyword of module.keywords) expect([...keyword].length, module.code).toBeLessThanOrEqual(100);
      expect(["NUMERIC", "PASS_FAIL"]).toContain(module.gradeMode);
    }
  }, 30_000);

  it("prüft die separat aufbewahrten Original-PDFs gegen das Quelleninventar", () => {
    const directory = new URL("docs/regulations/history/pdf/", root);
    // Das kompakte Quellarchiv enthält das Inventar und den Download-Builder;
    // die großen Original-PDFs sind bewusst separat aufbewahrt.
    if (!existsSync(directory)) return;
    const inventory = readJson("docs/regulations/history/university-catalog-sources.json");
    for (const source of inventory.sources) {
      expect(source.file, source.id).toMatch(/^pdf\/[a-z0-9-]+\.pdf$/);
      const path = new URL(source.file, new URL("docs/regulations/history/", root));
      expect(existsSync(path), fileURLToPath(path)).toBe(true);
      const pdf = readFileSync(path);
      expect(pdf.subarray(0, 5).toString(), source.id).toBe("%PDF-");
      expect(pdf.length, source.id).toBe(source.sizeBytes);
      expect(createHash("sha256").update(pdf).digest("hex"), source.id).toBe(source.sha256);
    }
  }, 30_000);
});
