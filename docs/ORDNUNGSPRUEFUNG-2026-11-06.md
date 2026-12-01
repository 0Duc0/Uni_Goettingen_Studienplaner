# Prüfung der Ordnungen und Modulhandbücher

Stand: 6. November 2026. Geprüft wurde die neue Desktop-Anwendung 11.0.0 mit
den im Projekt enthaltenen Göttinger Studiengängen. Die Prüfung ist eine
technische und fachliche Qualitätskontrolle einer Planungshilfe, kein
rechtsverbindlicher Abschluss- oder Anerkennungsbescheid.

## Quellen und Nachvollziehbarkeit

Die Originaldokumente liegen unter `docs/regulations/`. Jedes Quellenmanifest
`sources.json` nennt die offizielle HTTPS-Adresse, Fassung, Abrufdatum und
SHA-256-Prüfsumme. Die 49 Quelleneinträge zu 48 verschiedenen Original-PDFs umfassen APO, allgemeine
Zwei-Fächer-Regeln, Professionalisierungsprofile, Fachordnungen, Modulverzeichnisse
und die Übergangs-/Wechselregelungen der Wirtschaftswissenschaften. Die
Fachbestimmungen der WiPäd-Zweitfächer liegen im Unterordner
`wipaed-subjects/`; dessen Manifest enthält die genaue Fassung je Fach.

Die Wirtschafts- und Fachquellen wurden zum Abschluss erneut online abgerufen;
die bereits geprüften PDF-Dateien waren bytegleich. Der Downloadprozess
verweigert ein stilles Überschreiben geänderter Quellen.

Wichtige offizielle Einstiege:

- [Allgemeine Prüfungsordnung](https://www.uni-goettingen.de/de/672631.html)
- [BWL, neue Ordnung und Modulverzeichnis](https://www.uni-goettingen.de/de/709081.html)
- [WINF, neue Ordnung und Modulverzeichnis](https://www.uni-goettingen.de/de/709084.html)
- [Wirtschaftspädagogik, neue Ordnung](https://www.uni-goettingen.de/de/709087.html)
- [VWL, neue Ordnung](https://www.uni-goettingen.de/de/709090.html)
- [Sustainable Development Studies, neue Ordnung](https://www.uni-goettingen.de/de/709093.html)
- [Zwei-Fächer-Bachelor, allgemeiner Teil](https://www.uni-goettingen.de/de/671010.html)
- [Professionalisierungsbereich, Anlage III 2026](https://www.uni-goettingen.de/de/709712.html)
- [Moderne Sinologie, Fachordnung](https://www.uni-goettingen.de/de/697994.html)
- [VWL Zwei-Fächer, amtliche Fachbestimmungen](https://www.uni-goettingen.de/de/704296.html)

Für VWL im Zwei-Fächer-Bachelor wird die amtlich veröffentlichte Fassung
AM I 35/2025 mit AM II 16/2025 verwendet. Ein auf der Fachseite angekündigter
Änderungsentwurf wird nicht als bereits geltende Ordnung ausgegeben.

## Modulhandbuch-Abgleich

`module-handbook-audit.json` dokumentiert den Abgleich von 12 konkreten
Modulverzeichnissen mit den ursprünglichen Programmdaten. Von 2.481
Katalogzeilen konnten 1.289 anhand von Modulcode und eigenem Credit-/SWS-Block
im jeweiligen Handbuch abgeglichen werden. Diese Zahlen enthalten historische
und wiederholt gelistete Fassungen und sind keine Quote vollständig geprüfter
Studienleistungen.

Bei aktuellen beziehungsweise gemeinsamen Einträgen wurden Abweichungen an
21 verschiedenen Modulcodes festgestellt. Die neue, getrennte Datei
`public/data/handbook-facts.json` korrigiert Credits und SWS bei neu eingeplanten
Modulen anhand des jeweils zugehörigen Modulhandbuchs. Sie nennt PDF-Seite und
Prüfdatum. Derselbe Code kann in unterschiedlichen Handbüchern oder historischen
Fassungen unterschiedliche Credits haben; deshalb gibt es keine pauschale
globale Überschreibung.

Historische Fassungen und bereits gespeicherte Modulleistungen behalten ihre
Snapshots. Aktuelle Katalogeinträge ohne Bestätigung im zugeordneten Handbuch
erhalten den Status `UNVERIFIED` und keine automatische Bereichszuordnung.
Manuelle Anrechnungsannahmen bleiben sichtbar und verhindern die Anzeige einer
vollständig bestätigten Planungsanforderung. Der Faktenabgleich bestätigt
Credits/SWS, nicht automatisch Teilnahmevoraussetzungen, Prüfungsform oder
Anrechenbarkeit in jedem Studienbereich.

## Korrigierte Planungsregeln

| Bereich | Umgesetzte Korrektur |
| --- | --- |
| Wirtschaftsordnungen | Option A/B getrennt; neue Kohorten ab WiSe 2026/27 dürfen keine Übergangsordnung verwenden; fehlende oder unbekannte Ordnungswahl wird gemeldet. |
| BWL | Pflichtseminar, zwei interdisziplinäre Wahlmodule, aktuelle quantitative Auswahlliste und Praktikumsersatz; gekoppelte Vertiefungs-/Spezialisierungsgrenzen der Übergangsordnung. |
| WINF | Gemeinsamer Spezialisierungsrahmen 51–63 C einschließlich Seminar; aktuelle Praxisalternativen; in Option A Projektseminarauswahl, Programmieralternative und Verteilung auf die vorgeschriebenen Schwerpunkte. |
| VWL Mono | Optionale 24-C-Zeugnisschwerpunkte erzeugen keine zusätzlichen Pflicht-Credits; Sprach-/Schlüsselkompetenzgrenzen; Ersatz des Sprachbereichs bei anerkanntem externem C1-Nachweis wird als gesondert zu prüfender Weg beschrieben. |
| SDS | Vier getrennte Schwerpunkte statt zusätzlichem doppelten Schwerpunktbereich; Pflichtmodule und 48-/54-C-Grenzen nach Ordnung; Regionalstudien mit getrenntem Sprachanteil. |
| Wirtschaftspädagogik | Genau ein der neun vorgesehenen Zweitfächer auswählbar; 36-C-Bereich wird passend eingeschränkt; vollständige Zweitfachprüfung bleibt ausdrücklich offen. |
| Zwei-Fächer-Bachelor | Je 66 C pro Fach, 36 C Professionalisierung und 12 C Bachelorarbeit getrennt begrenzt; Profil, Fachvertiefungen und Fach der Abschlussarbeit ausdrücklich auswählbar. |
| CAF / Modernes China | Regulärer Sprachweg und Erstsprachenweg, genaue Pflicht-/Wahlpflichtlisten und Mindestmodulzahlen; keine Wiederverwendung derselben Modulleistung. |
| Moderne Sinologie | Gemeinsame Pflichtmodule, 37 C außerfachlicher Bereich, mindestens 9 C Schlüsselkompetenzen sowie zusätzlicher externer Bereich im Erstsprachenweg; MS.021 ohne Note. |
| Sport / Erdkunde | Lehramtsabhängige Profile; Sport-Fachdidaktik aus B.Spo.250 wird mit 3+3 C verteilt, insgesamt nur einmal gezählt; Erdkunde verlangt das Lehramtsprofil. |
| Fortschritt | Credits allein genügen nicht: Pflichtgruppen, Modulzahlen, Schwerpunktverteilung, Bereichs-/Gesamtgrenzen und offene Regelungsfragen werden berücksichtigt. |

Amtliche Quellen widersprechen sich beim VWL-Seminar 0128: In einer
PStO-Auswahlliste steht `B.WIWI-BWL.0128`, im Modulverzeichnis und in der
Schwerpunktliste `B.WIWI-VWL.0128`. Die Planung verwendet den im Modulhandbuch
belegten VWL-Code und zeigt den Klärungshinweis an. Dies ist eine ausdrücklich
kenntlich gemachte Interpretation, keine eigenständige Berichtigung der Ordnung.

## Bewusste Grenzen der Automatik

- Die vollständigen Pflicht-/Wahlregeln des jeweiligen WiPäd-Zweitfachs sind
  noch nicht automatisiert. Ein dauerhafter Hinweis verhindert dort eine
  uneingeschränkte Vollständigkeitsanzeige. Die amtlichen Fachbestimmungen
  sind für die zusätzliche Prüfung beigefügt.
- Bedingte Übergangsausgleiche, anerkannte externe Sprachzertifikate,
  Muttersprache, Auslandsnachweise, genehmigte Modulersatzentscheidungen und
  Ausnahmen bei Lehramtskombinationen erfordern individuelle Nachweise.
- Zulassung zur Bachelorarbeit und zu Seminaren wird nicht durch die
  Terminplanung erteilt. Credits, bestimmte bestandene Module, Fristen und
  Nachweise sind vor Anmeldung zusätzlich anhand der Ordnung zu prüfen.
- Die angezeigte Note heißt deshalb **Planungsschnitt**. Sie ist kein amtliches
  Gesamtergebnis: antragsabhängige Notenausnahmen und die amtliche Abschneidung
  auf eine Nachkommastelle werden nicht als bereits genehmigt vorausgesetzt.
- Für Wiederholungen gelten je nach Fach und Modul Abweichungen. Die App
  dokumentiert Versuche, entscheidet aber nicht selbst über einen rechtlichen
  Prüfungsanspruch.

## Technische Abschlussprüfung

Erfolgreich: 46 Frontend-/Fachregeltests, 14 Rust-Tests, TypeScript-Prüfung,
Produktionsbuild, Rust-Formatprüfung und Clippy mit Warnungen als Fehlern.
`npm audit` meldete sowohl für Produktionsabhängigkeiten als auch für den
gesamten installierten npm-Abhängigkeitsbaum keine bekannten Schwachstellen.
Das ist keine Garantie für Fehler- oder Schwachstellenfreiheit.

Zusätzlich wurden im UI das erneute Öffnen des Anlageassistenten, Fächer- und
Profilwahl, die Sperre eines unzulässigen Sommerstarts, Profiländerungen und
die getrennten Credit-Bestandteile geprüft. Speicherung wird serialisiert;
Dateiimporte sind auf 8 MiB begrenzt und werden in der Desktop-App zusätzlich
durch Rust validiert. Native Installations- und Signaturprüfungen stehen im
Release-Ordner und im Bereinigungsprotokoll.

Die lokalen Installer sind intern nutzbare Testartefakte: macOS ARM64 ad-hoc
signiert, Windows x64 querkompiliert und ohne öffentliche Herausgebersignatur.
Ein Windows-Laufzeittest und eine notarisiert/Authenticode-signierte
öffentliche Veröffentlichung sind damit nicht ersetzt.

Für das interne Verschieben von Modulen ist der native Datei-Drop-Handler
deaktiviert. Dies ist insbesondere für HTML5-Drag-and-drop auf Windows
erforderlich, siehe [Tauri-Konfigurationsreferenz](https://v2.tauri.app/reference/config/#dragdropenabled).
