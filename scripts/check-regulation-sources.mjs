import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../docs/regulations/", import.meta.url)));
const manifests = [];
const manifestsOnly = process.argv.includes("--manifest-only");
async function discover(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, item.name);
    if (item.isDirectory()) await discover(target);
    else if (item.name === "sources.json") manifests.push(target);
  }
}
await discover(root);
if (manifests.length === 0) throw new Error("Keine Ordnungsquellen dokumentiert.");
let verified = 0;
let inventories = 0;
for (const manifestPath of manifests) {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.checkedAt) || !Array.isArray(manifest.sources)) {
    throw new Error(`Ungültiges Quellenmanifest: ${manifestPath}`);
  }
  for (const source of manifest.sources) {
    const url = new URL(source.url);
    if (url.protocol !== "https:" || !(url.hostname === "uni-goettingen.de" || url.hostname.endsWith(".uni-goettingen.de"))) {
      throw new Error(`Keine offizielle HTTPS-Quelle: ${source.url}`);
    }
    const filename = path.resolve(path.dirname(manifestPath), source.file);
    if (!filename.startsWith(root + path.sep)) throw new Error(`Unsicherer Quellenpfad: ${source.file}`);
    if (!source.title?.trim() || !source.id?.trim() || !/^[0-9a-f]{64}$/.test(source.sha256)) {
      throw new Error(`Unvollständige Metadaten: ${source.file}`);
    }
    inventories += 1;
    if (manifestsOnly) continue;
    const bytes = await readFile(filename);
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error(`Kein PDF: ${source.file}`);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== source.sha256) throw new Error(`Prüfsumme stimmt nicht: ${source.file}`);
    verified += 1;
  }
}
console.log(manifestsOnly
  ? `Quelleninventar OK · ${inventories} Quelleneinträge in ${manifests.length} Manifesten`
  : `Ordnungsquellen OK · ${verified} Quelleneinträge in ${manifests.length} Manifesten`);
