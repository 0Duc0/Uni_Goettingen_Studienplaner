# Studienplaner 11.1 · Prüfung vom 07.11.2026

Abschlussstand: **67 Frontendtests und 15 Rust-Tests bestanden**.
Der universitätsweite Bestand enthält **23.525 Quellenrecords aus 157
amtlichen Ausgaben**. Das npm-Audit der Produktionsabhängigkeiten meldet
0 bekannte Sicherheitslücken. Rustfmt, Clippy, Produktionsbuild und beide
Installer-Builds sind erfolgreich.

## Bedienung

Die Planung öffnet standardmäßig eine kompakte Semesterliste mit direkter
Semesterauswahl. „Alle Semester“ zeigt eine Übersicht mit kurzen Modullisten.
Lange Modulbeschreibungen und Quellen werden bei Bedarf aufgeklappt. Der
Katalog ist ein eigener Arbeitsbereich und zusätzlich als Auswahldialog
verfügbar. Listen verwenden Seiten mit jeweils höchstens 50 Modulcodes.

Als Referenz wurde das Umschalten zwischen Listen- und Boardansichten sowie
Gruppierung und Sortierung in den offiziellen
[Linear-Display-Options](https://linear.app/docs/display-options) geprüft.
Die Umsetzung berücksichtigt den konkreten Studienplan: ein Semester gezielt
bearbeiten, mehrere Semester kompakt vergleichen.

Noten können mit Dezimalkomma oder Dezimalpunkt ohne Prüfungsdatum gespeichert
werden. Die Ursache des gemeldeten WebKit-Absturzes war der spätere Zugriff auf
`event.currentTarget` in einem React-Zustandsupdate. Die benötigten Werte werden
jetzt vor dem Update ausgelesen. Weitere entsprechende Event-Zugriffe wurden
ebenfalls überprüft.

Fortschritt zeigt geplante Credits blau-grau und bestandene Credits grün.
Bereiche lassen sich auswählen, geplante Module öffnen und passende Module
direkt einfügen. Auswahlregeln werden in Klartext erklärt; ergänzende Hinweise
sind zusammengefasst. Die Druckansicht enthält alle Semester, unabhängig von
der aktuell ausgewählten Bildschirmansicht.

## Amtliche Quellen und Fassungen

Der universitätsweite Bestand basiert auf den amtlichen Göttinger
Modulhandbuch-Veröffentlichungen. Der separate
[Katalogbericht](regulations/history/README.md) und das
[Quelleninventar](regulations/history/university-catalog-sources.json) nennen
Zeitraum, tatsächlich verarbeitete Ausgaben, ergänzende ältere Quellen und
verbleibende Grenzen. Die Original-PDFs liegen außerhalb des Installers unter
`docs/regulations/history/pdf/`. Moduldatensätze verweisen auf die konkrete
Quelle und PDF-Seite. Quellenidentität wird mit SHA-256 dokumentiert.

Verschiedene Modulversionen, Creditwerte und Prüfungsarten bleiben getrennt.
Identische Fassungen über mehrere Veröffentlichungen werden zusammengefasst.
Abweichende Angebotsintervalle bleiben auch bei gleicher Modulversionsnummer
als eigene Fassungen auswählbar. Bei identischen Fakten verweist die Auswahl
auf das neueste belegte Handbuchjahr. Die Erhaltung jeder Angebotsangabe wurde
zusätzlich über den gesamten Katalog geprüft; die gefilterte Detailauswahl
wurde im Produktionsstand für 2021 und 2022 kontrolliert.
Bei mehreren Belegen mit identischen Fakten innerhalb desselben Jahres wird
einer dieser Belege angezeigt; eine tagegenaue Reihenfolge wird dabei nicht
behauptet. Die übrigen Belegstellen bleiben im vollständigen Quellenbestand
erhalten.
Auch 0 Credits und Bruchwerte werden erhalten, wenn der amtliche Modulkopf
sie so ausweist. Insbesondere stehen in AM II 6/2025 bei S.RW.9503 und
S.RW.9705 jeweils 0 Credits; spätere Fassungen haben andere Werte. Ein
Widerspruch zwischen Kopf und Prüfungszeile bei S.RW.9503 wird nicht durch
einen geratenen Wert ersetzt.

Unklare Bewertungsarten und fehlende SWS werden als unbestätigt angezeigt.
Das numerische Eingabefeld ist bei unklarer Bewertung lediglich eine
Formularvoreinstellung; die Bewertungsart kann im Ergebnisdialog geändert
werden. Ein Eintrag in einem Modulhandbuch belegt keine tatsächliche
Lehrveranstaltung in einem bestimmten Semester.

## Anrechnung und Ordnungen

Der vollständige Dokumentenkatalog erweitert die verfügbaren Module. Er
erweitert nicht automatisch die maschinell geprüften Studienordnungen auf
alle Göttinger Studiengänge. Die Regelautomatik der bislang enthaltenen
Studiengänge richtet sich weiterhin nach dem
[fachlichen Ordnungsbericht](ORDNUNGSPRUEFUNG-2026-11-06.md) und der gewählten
Ordnungs-/Profilvariante.

Eine Fassung aus dem Gesamtkatalog erhält nur dann eine automatische Zuordnung,
wenn Code, Modulversion, Name, Credits und SWS mit einem aktuell anhand des
zugeordneten Handbuchs bestätigten Programmeintrag übereinstimmen. Historische
oder fremde Fassungen benötigen sonst eine manuelle Zuordnung und bestätigte
Anrechnung. Ungeklärte Anrechnung verhindert die Meldung eines vollständig
erfüllten Plans. Vorhandene Pläne behalten ihre gespeicherten Modulwerte und
Ergebnisse bei späteren Katalogänderungen.

## Technische Prüfung und Grenzen

Die Prüfung umfasst TypeScript-/Produktionsbuild, Frontendtests für Regeln,
Noten und Katalogfassungen, Rust-Validierung und Persistenztests, Rustfmt,
Clippy und npm-Audit. Browserprüfungen decken Noteneintrag ohne Datum,
Modulzuordnung, Semesteransichten und direkte Aktionen im Fortschritt ab.
Die Druckansicht wurde als PDF erzeugt, gerendert und auf Seitenumbrüche
geprüft. Die exakten abschließenden Testergebnisse und Installer-Prüfsummen
werden in `release/BUILD-INFO.json` festgehalten.

Externe Dokumente werden ausschließlich über `https://www.uni-goettingen.de/`
im Standardbrowser geöffnet. Allgemeine Shell-, Dateiöffnungs- oder beliebige
URL-Berechtigungen sind nicht freigegeben. Persönliche Studienpläne bleiben
lokal; die Suche im gebündelten Katalog benötigt keine Netzwerkverbindung.

Das lokale macOS-Paket ist ad-hoc signiert und nicht notarisiert. Der
Windows-Installer wird auf macOS querkompiliert und ist nicht öffentlich
signiert; eine Laufzeitprüfung unter Windows steht aus. Bestandene Prüfungen
begründen keine Garantie völliger Fehler- oder Sicherheitsmängelfreiheit.

Das fertige macOS-DMG wurde schreibgeschützt eingebunden, seine Integrität
und gehärtete Ad-hoc-Signatur geprüft und die App daraus gestartet. Die
gebündelte Katalogsuche und ein Notenentwurf mit Dezimalkomma ohne Termin
funktionierten im nativen WebKit. Der Entwurf wurde verworfen; SHA-256-Vergleich
aller vorhandenen Benutzerdateien vor und nach dieser Prüfung ergab keine
Änderungen. Die bestehende Installation wurde dabei nicht ersetzt.
