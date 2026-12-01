# Studienplaner

Studienplaner ist eine lokale Desktop-Anwendung zum Planen von Semestern,
Modulen und Prüfungen. Die Anwendung zeigt Studienfortschritt und
Notendurchschnitt, unterstützt Einzel- und Zwei-Fächer-Studiengänge und speichert
persönliche Pläne ausschließlich auf dem eigenen Gerät.

Die Version 11 ist eine vollständige Neuimplementierung mit Tauri 2, React,
TypeScript und Rust. Sie benötigt keine Java-Laufzeit.

## Eigenschaften

- responsive Desktop-Oberfläche mit Light-, Dark- und System-Theme;
- Semesterliste, Übersicht aller Semester und Semesterboard mit Drag-and-drop;
- Wiederherstellung der zuletzt geöffneten Ansicht und ein Kompaktmodus im Board;
- interaktiver Bereichsfortschritt;
- universitätsweiter Göttinger Modulkatalog mit historischen Fassungen,
  Jahresfilter und Originalbelegen;
- Semesterplanung mit Modul-Snapshots, damit Katalogänderungen bestehende Pläne
  nicht unbemerkt verändern;
- Noten auch ohne Termin, Prüfungsversuche, Checklisten und Bestehensstatus;
- lokale, versionierte JSON-Pläne mit atomarem Speichern;
- automatische Wiederherstellungspunkte mit begrenzter Aufbewahrung;
- Import und Export über ausdrücklich ausgewählte Dateien;
- keine Telemetrie, keine Werbung und kein Benutzerkonto.

Die angezeigten Studien- und Prüfungsinformationen ersetzen keine verbindliche
Auskunft der Universität oder des Prüfungsamts.

## Installation

Downloads für diese Ausgabe sind auf [GitHub Releases](https://github.com/0Duc0/Uni_Goettingen_Studienplaner/releases)
für macOS vorgesehen. Hinweise zu Architektur, Signatur und Prüfsumme stehen
beim jeweiligen Download. Studienplaner Native benötigt keine Java-Laufzeit.

## Geprüfte Studieninformationen

Der [Prüfbericht vom 06.11.2026](docs/ORDNUNGSPRUEFUNG-2026-11-06.md)
beschreibt Quellen, korrigierte Regeln und Grenzen der Automatik. Unter
[docs/regulations/](docs/regulations/) stehen Quellenlinks und Prüfsummen der
amtlichen Originale. WiPäd-Zweitfachregeln und
individuelle Nachweise erfordern weiterhin eine zusätzliche Prüfung.

Die [Qualitätsprüfung für Version 11.1](docs/QUALITAETSPRUEFUNG-2026-11-07.md)
beschreibt Bedienung, historische Fassungen und die Grenzen der Anrechnung.
Der [universitätsweite Quellenbericht](docs/regulations/history/README.md)
legt die Dokumentabdeckung offen. Die Originale werden separat aufbewahrt. Ihr Inventar und der Download-Builder
gehören zum Quellcode.

## Lokale Entwicklung

Benötigt werden:

- Node.js 22.12 oder neuer (CI verwendet Node.js 24);
- Rust stable;
- die [Tauri-Systemabhängigkeiten](https://v2.tauri.app/start/prerequisites/)
  der jeweiligen Plattform.

```bash
npm ci
npm run check:release
node scripts/check-regulation-sources.mjs --manifest-only
npm test
npm run build
npm run tauri -- dev
```

Mit lokal vorliegenden Original-PDFs prüft `npm run check:regulations`
auch die Dateiinhalte gegen die hinterlegten Prüfsummen.

```bash
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

Lokale, nicht signierte Installationspakete lassen sich auf dem jeweiligen
Zielbetriebssystem erzeugen:

```bash
APPLE_SIGNING_IDENTITY=- npm run bundle:mac
npm run bundle:windows
```

Solche Pakete sind ausschließlich für Entwicklungstests gedacht. Der
signierte Release-Prozess ist in [docs/RELEASE.md](docs/RELEASE.md)
dokumentiert.

## Lokale Daten

Tauri legt die Daten unter der stabilen App-ID `app.studienplaner.desktop` ab:

- macOS: `~/Library/Application Support/app.studienplaner.desktop/`
- Windows: `%APPDATA%\app.studienplaner.desktop\`

Die zuletzt gewählte Ansicht und der Kompaktmodus liegen lokal im
WebView-Speicher. Unter `plans/` liegen die aktuellen `.studienplan.json`-Dateien, unter
`recovery/` die Wiederherstellungspunkte. Schreibvorgänge erfolgen über eine
temporäre Datei mit anschließendem atomarem Ersetzen. Importierte Planinhalte
sind auf 8 MiB begrenzt und werden vor dem Speichern validiert.

## Sicherheit und Datenschutz

Sicherheitsprobleme bitte nicht als öffentliche Issue melden. Der vertrauliche
Meldeweg und die unterstützten Versionen stehen in [SECURITY.md](SECURITY.md).

Die App arbeitet standardmäßig vollständig lokal. Dateioperationen sind auf
Pfade beschränkt, die über den nativen Öffnen-/Speichern-Dialog ausgewählt
wurden. Die WebView läuft mit einer restriktiven Content Security Policy und
ohne Shell- oder allgemeine Dateisystemberechtigung.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
