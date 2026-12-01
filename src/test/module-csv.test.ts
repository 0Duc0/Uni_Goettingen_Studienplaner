import { describe, expect, it } from "vitest";
import { MAX_CSV_MODULES, ModuleCsvError, parseModuleCsv } from "../domain/module-csv";

describe("sicherer Modul-CSV-Import", () => {
  it("unterstützt Semikolons, Anführungszeichen und Zeilenumbrüche in gequoteten Feldern", () => {
    const rows = parseModuleCsv(
      'code;name;credits;sws;offered;category;grading;color;description;edition\r\n' +
      'T.1;"Analyse; Praxis";6;4;Winter;Pflicht;NUMERIC;;"Zeile 1\nZeile ""2""";CUSTOM',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[1]).toBe("Analyse; Praxis");
    expect(rows[0]?.[8]).toBe('Zeile 1\nZeile "2"');
  });

  it("bricht beim globalen Zeilenlimit ab", () => {
    const rows = Array.from({ length: MAX_CSV_MODULES + 1 }, (_, index) => `T.${index};Modul;6`).join("\n");
    expect(() => parseModuleCsv(rows)).toThrow(ModuleCsvError);
  });

  it("begrenzt Spalten und erkennt nicht geschlossene Anführungszeichen", () => {
    expect(() => parseModuleCsv(Array.from({ length: 15 }, () => "x").join(";"))).toThrow(/14 Spalten/);
    expect(() => parseModuleCsv('T.1;"Offen')).toThrow(/nicht geschlossen/);
  });
});
