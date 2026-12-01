import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

const [packageText, tauriText, cargoText, capabilityText] = await Promise.all([
  read("package.json"),
  read("src-tauri/tauri.conf.json"),
  read("src-tauri/Cargo.toml"),
  read("src-tauri/capabilities/default.json"),
]);

const packageJson = JSON.parse(packageText);
const tauri = JSON.parse(tauriText);
const capability = JSON.parse(capabilityText);
const cargoVersion = cargoText.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const cargoDescription = cargoText.match(/^description\s*=\s*"([^"]+)"/m)?.[1];

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

check(Boolean(cargoVersion), "Cargo.toml enthält keine Paketversion.");
check(
  packageJson.version === tauri.version && tauri.version === cargoVersion,
  `Versionsabweichung: npm=${packageJson.version}, Tauri=${tauri.version}, Cargo=${cargoVersion}`,
);
check(packageJson.version !== "0.1.0", "Die Template-Version 0.1.0 darf nicht veröffentlicht werden.");
check(packageJson.license === "MIT", "package.json muss die MIT-Lizenz ausweisen.");
check(cargoText.includes('license = "MIT"'), "Cargo.toml muss die MIT-Lizenz ausweisen.");
check(cargoDescription === packageJson.description, "npm- und Cargo-Beschreibung weichen voneinander ab.");
check(tauri.productName === "Studienplaner", "Der Produktname muss 'Studienplaner' lauten.");
check(
  /^[a-z][a-z0-9]*(\.[a-z0-9-]+){2,}$/.test(tauri.identifier),
  "Die Tauri-ID muss eine stabile Reverse-DNS-ID sein.",
);
check(tauri.bundle?.active === true, "Tauri-Bundling muss aktiviert sein.");
check(tauri.app?.windows?.every((window) => window.dragDropEnabled === false), "Der native Datei-Drop-Handler muss für internes HTML5-Drag-and-drop deaktiviert sein.");
check(tauri.bundle?.macOS?.hardenedRuntime === true, "macOS Hardened Runtime muss aktiviert sein.");
check(tauri.bundle?.windows?.allowDowngrades === false, "Windows-Downgrades müssen blockiert sein.");
check(Boolean(tauri.app?.security?.csp), "Eine Produktions-CSP ist erforderlich.");
check(tauri.app?.security?.freezePrototype === true, "Prototype-Härtung muss aktiviert sein.");
check(
  JSON.stringify(tauri.app?.security?.capabilities) === JSON.stringify(["default"]),
  "Nur die geprüften Fenster-Capabilities dürfen aktiviert sein.",
);
check(JSON.stringify(capability.windows) === JSON.stringify(["main"]), "Die Hauptfenster-Capability bleibt auf 'main' beschränkt.");

const permissions = new Set(capability.permissions ?? []);
const openPermission = capability.permissions?.find((permission) => permission?.identifier === "opener:allow-open-url");
check(JSON.stringify(openPermission?.allow) === JSON.stringify([{ url: "https://www.uni-goettingen.de/**" }]), "Externe Dokumente dürfen ausschließlich über den amtlichen HTTPS-Host geöffnet werden.");
for (const permission of [
  "core:window:allow-destroy",
  "dialog:allow-open",
  "dialog:allow-save",
  "fs:allow-open",
  "fs:allow-read",
  "fs:allow-fstat",
  "fs:allow-write-text-file",
]) {
  check(permissions.has(permission), `Erforderliche Capability fehlt: ${permission}`);
}
for (const forbidden of ["fs:default", "shell:default", "opener:default", "dialog:default"]) {
  check(!permissions.has(forbidden), `Zu breite Capability ist nicht erlaubt: ${forbidden}`);
}

if (failures.length) {
  console.error("Release-Konfiguration ist ungültig:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Release-Konfiguration OK · Studienplaner ${packageJson.version}`);
