import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Explicit university sources reviewed on 2026-11-06. PDF downloads only;
// manifests are emitted to stdout for review, never silently rewritten.
const root = fileURLToPath(new URL("../docs/regulations/", import.meta.url));
const sources = [];
const add = (group, file, title, url, notes = "") => sources.push({ group, file, title, url, notes });
const page = (id) => `https://www.uni-goettingen.de/de/${id}.html`;
const anchors = (html, base) => [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((match) => ({
  title: match[2].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
  url: new URL(match[1].replaceAll("&amp;", "&"), base).href,
}));

for (const [key, id] of [["bwl",709081],["winf",709084],["wipaed",709087],["vwl",709090],["sds",709093]]) {
  const index = page(id);
  const links = anchors(await (await fetch(index)).text(), index);
  for (const [fragment, suffix] of [["Prüfungs- und Studienordnung für Ihren Studiengang", "neue-psto-2026"],["Modulverzeichnis für Ihren Studiengang", "modulverzeichnis-neu-2026"],["Übersicht zur Übernahme bisheriger", "wechselbestimmungen-2026"]]) {
    const link = links.find((entry) => entry.title.includes(fragment));
    if (!link) throw new Error(`Quelle fehlt: ${key}, ${fragment}`);
    add("economics", `${key}-${suffix}.pdf`, `${key.toUpperCase()}: ${link.title}`, link.url, `Offiziell verlinkt unter ${index}; Gültigkeit ab WiSe 2026/27 bzw. Wechselbestimmungen.`);
  }
  const oldIndex = page(id - 1);
  const old = anchors(await (await fetch(oldIndex)).text(), oldIndex);
  const transition = old.find((entry) => entry.title.startsWith("Übergangsbestimmungen für alle"));
  if (!transition) throw new Error(`Übergangsquelle fehlt: ${key}`);
  add("economics", `${key}-uebergangsordnung-2026.pdf`, `${key.toUpperCase()}: Übergangsordnung für bisherige PStO`, transition.url, `Studienbeginn vor 01.10.2026; Prüfungen nach bisheriger Ordnung letztmals SoSe 2029.`);
}
add("economics", "01-RPO-BA-2026.pdf", "Rahmenprüfungs- und Studienordnung Bachelor WiWi, ab WiSe 2026/27", "https://www.uni-goettingen.de/de/document/download/9ab9528ad3b2a7d66d033d99c397f78c.pdf/RPO%20BA%20neu%20ab%20WiSe%2026_27.pdf");
add("economics", "02-RPO-BA-Uebergang-vor-2026-10-01.pdf", "RPO-Übergang: Übersicht der Änderungen für bisher Immatrikulierte", "https://www.uni-goettingen.de/de/document/download/def4363cc0614dd5948e761138db11ba.pdf/%C3%9Cbersicht%20RPO-%C3%84nderungen%20bei%20Studienbeginn%20vor%2001.10.26_final.pdf", "Beratungsübersicht, keine eigenständige Prüfungsordnung.");
add("economics", "wirtschaft-bachelor-modulverzeichnis-uebergang-2026.pdf", "Gemeinsames Modulverzeichnis Bachelor Wirtschaftswissenschaftliche Fakultät, 35. Fassung", "https://www.uni-goettingen.de/de/document/download/e410a0698fe6113277216548e1327334.pdf/MT_Bachelor_Studiengaenge_der_Wirtschaftswissenschaftlichen_Fakultaet_3130_35_de-2.pdf", "Auf Übergangsseiten offiziell verlinkt; Studiengang und Modulversion innerhalb des PDF beachten.");

for (const [file,title,id] of [
  ["2fba-allgemeiner-teil-psto-am-i-50-2022","Zwei-Fächer-Bachelor: Allgemeiner Teil, AM I 50/2022",671010],
  ["2fba-professionalisierungsbereich-psto-am-i-20-2026","Zwei-Fächer-Bachelor: Anlage III, AM I 20/2026",709712],
  ["2fba-lehramt-professionalisierung-modulverzeichnis-am-ii-13-2025","Lehramt und Lehramt PluS: Modulverzeichnis, AM II 13/2025",703457],
  ["caf-2fba-psto-am-i-37-2024","Chinesisch als Fremdsprache: Fachbestimmungen, AM I 37/2024",693066],
  ["caf-2fba-modulverzeichnis-am-ii-18-2024","Chinesisch als Fremdsprache: Modulverzeichnis, AM II 18/2024",693067],
  ["erdkunde-lehramt-psto-am-i-30-2025","Erdkunde: Fachbestimmungen, AM I 30/2025",703583],
  ["erdkunde-lehramt-modulverzeichnis-am-ii-13-2025","Erdkunde: Modulverzeichnis, AM II 13/2025",703430],
  ["moderne-sinologie-psto-am-i-38-2024","Moderne Sinologie: PStO, AM I 38/2024",697994],
  ["moderne-sinologie-modulverzeichnis-am-ii-19-2024","Moderne Sinologie: Modulverzeichnis, AM II 19/2024",692601],
  ["modernes-china-2fba-psto-am-i-37-2024","Modernes China: Fachbestimmungen, AM I 37/2024",693070],
  ["modernes-china-2fba-modulverzeichnis-am-ii-18-2024","Modernes China: Modulverzeichnis, AM II 18/2024",693071],
  ["sport-2fba-psto-am-i-30-2025","Sport/Sportwissenschaften: Fachbestimmungen, AM I 30/2025",703607],
  ["sport-2fba-modulverzeichnis-am-ii-13-2025","Sport/Sportwissenschaften: Modulverzeichnis, AM II 13/2025",703455],
  ["vwl-2fba-psto-am-i-35-2025","VWL Zwei-Fächer: Fachbestimmungen, AM I 35/2025",704296],
  ["vwl-2fba-modulverzeichnis-am-ii-16-2025","VWL Zwei-Fächer: Modulverzeichnis, AM II 16/2025",704380],
]) add("subjects",`${file}.pdf`,title,page(id),"Konsolidierte amtliche Fassung gemäß am 06.11.2026 verlinkter Ordnungsübersicht.");
add("subjects", "lehramt-faecherkombinationen.pdf", "Lehramt: reguläre und genehmigungspflichtige Fächerkombinationen", "https://www.uni-goettingen.de/de/document/download/e3aff3820292bda6d931937055651dae.pdf/Faecherkombitabelle_Lehramt_Sept2020.pdf", "Weiterhin von aktuellen Studienangebotsseiten verlinkt; Stand der Tabelle 2020, keine individuelle Zulassungsentscheidung.");

const manifests = { economics: { checkedAt: "2026-11-06", sources: [] }, subjects: { checkedAt: "2026-11-06", sources: [] } };
for (const source of sources) {
  const url = new URL(source.url);
  if (url.protocol !== "https:" || !(url.hostname === "uni-goettingen.de" || url.hostname.endsWith(".uni-goettingen.de"))) throw new Error("Nicht offizielle Quelle");
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`${source.file}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.subarray(0,5).toString() !== "%PDF-") throw new Error(`${source.file}: keine PDF-Datei`);
  const destination = path.join(root, source.group, source.file);
  await mkdir(path.dirname(destination), { recursive: true });
  let existing;
  try { existing = await readFile(destination); } catch (error) { if (error.code !== "ENOENT") throw error; }
  if (existing && !existing.equals(bytes)) throw new Error(`Quelle hat sich geändert, manuell prüfen: ${source.file}`);
  if (!existing) await writeFile(destination, bytes, { flag: "wx" });
  manifests[source.group].sources.push({ id: source.file.slice(0,-4), title: source.title, url: source.url, resolvedUrl: response.url, file: source.file, sha256: createHash("sha256").update(bytes).digest("hex"), sizeBytes: bytes.length, notes: source.notes });
}
console.log(JSON.stringify(manifests));
