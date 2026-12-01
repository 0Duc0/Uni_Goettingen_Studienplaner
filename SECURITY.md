# Sicherheitsrichtlinie

## Unterstützte Versionen

Sicherheitskorrekturen werden für die jeweils aktuelle Hauptversion
bereitgestellt.

| Version | Unterstützt |
| --- | --- |
| 11.x | Ja |
| 10.x und älter | Nein |

Alte Java-Ausgaben erhalten keine Sicherheitsupdates und sollten nicht zum
Öffnen nicht vertrauenswürdiger Dateien verwendet werden.

## Sicherheitsproblem vertraulich melden

Bitte erstelle eine private GitHub Security Advisory über
[„Report a vulnerability“](https://github.com/0Duc0/Uni_Goettingen_Studienplaner/security/advisories/new).
Eröffne für unveröffentlichte Schwachstellen keine öffentliche Issue und sende
keine Testdateien mit echten persönlichen Studiendaten.

Eine hilfreiche Meldung enthält:

- betroffene Version und Betriebssystem;
- reproduzierbare Schritte oder einen minimalen Proof of Concept;
- erwartete und tatsächliche Auswirkung;
- bekannte Voraussetzungen und mögliche Abhilfen.

Der Eingang soll innerhalb von fünf Arbeitstagen bestätigt werden. Status und
Veröffentlichungszeitpunkt werden anschließend koordiniert. Es kann kein
Bug-Bounty-Programm zugesagt werden.

## Sicherheitsmodell

- Pläne und Einstellungen bleiben lokal und werden atomar geschrieben.
- Plan- und Recovery-IDs werden als UUIDs validiert und niemals ungeprüft als
  Pfad verwendet.
- JSON-Importe sind größenbegrenzt; Struktur und Wertebereiche werden validiert.
  Ob Modulleistungen nach der eigenen Ordnung anrechenbar sind, muss zusätzlich
  fachlich geprüft werden.
- Die Tauri-WebView lädt nur gebündelte Inhalte und verwendet eine restriktive
  Content Security Policy.
- Datei-Lese- und Schreibrechte werden erst durch eine Auswahl im nativen
  Dialog erweitert; Shell- und allgemeine Opener-Rechte sind nicht aktiviert.
- Amtliche Dokumentlinks dürfen ausschließlich HTTPS-URLs des exakten Hosts
  `www.uni-goettingen.de` im Standardbrowser öffnen. Dateipfade, andere Hosts,
  eigene Programme und URL-Zugangsdaten sind dafür nicht freigegeben.
- Reguläre Release-Tags setzen eine vertrauenswürdige Herausgebersignatur und
  auf macOS ein gestapeltes Notarisierungsticket voraus. Ein vom
  Projekteigentümer ausdrücklich freigegebener technischer Vorabrelease ist
  auf GitHub als solcher gekennzeichnet und nennt den Signaturstatus.

## Release-Geheimnisse

Apple-Zertifikate, App-spezifische Passwörter, Windows-PFX-Dateien und deren
Passwörter gehören ausschließlich in verschlüsselte GitHub Actions Secrets.
Sie dürfen weder in Logs noch in Quellcode, Release-Artefakten oder lokale
`.env`-Dateien des Projekts gelangen. Bei Verdacht auf Offenlegung müssen die
betroffenen Zertifikate beziehungsweise Zugangsdaten widerrufen und ersetzt
werden.
