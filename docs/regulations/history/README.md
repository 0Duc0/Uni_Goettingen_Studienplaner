# Universitätsweiter Modulhistorien-Katalog

Stand der Quellenprüfung: **7. November 2026**

Dieser Ordner dokumentiert den amtlichen Quellenbestand für den universitätsweiten Modulbrowser. Der erzeugte Katalog ist eine **Veröffentlichungshistorie**, kein Live-Vorlesungsverzeichnis. Ein Veröffentlichungsjahr, eine Modulversion oder frühere Credits belegen weder die aktuelle Belegbarkeit eines Moduls noch seine Anerkennung in einem konkreten Studiengang.

## Belegter Quellenumfang

- Vollständiges öffentliches AM-II-Ausgabenfenster 2021–2026: **105 von 105** Ausgaben der sechs amtlichen Jahresarchive (2021: 22, 2022: 13, 2023: 16, 2024: 20, 2025: 20, 2026: 14).
- Konservative ältere Baseline: **52 erreichbare Ausgaben** aus 2011–2020. Sie decken 77 normalisierte Modulverzeichnis-Titel ab, deren letzter Eintrag im amtlichen Gesamtinhaltsverzeichnis vor 2021 liegt. Die Baseline ist überdeckend und beweist weder Fortgeltung noch ein aktives Studienangebot.
- Eine amtlich indexierte Baseline ist nicht abrufbar: **AM II 10/2012 vom 24.05.2012**, `https://www.uni-goettingen.de/de/358838.html`, lieferte am Prüftag HTTP 404. Sie wird im Datenbestand als `OFFICIAL_INDEX_ENTRY_BUT_SOURCE_UNAVAILABLE` ausgewiesen und nicht durch eine inoffizielle Kopie ersetzt.
- Lokal aufbewahrt: **157 PDF-Ausgaben**, 520.188.415 Bytes und zusammen 158.032 PDF-Seiten. Alle PDF-Hashes und aufgelösten Download-URLs stehen in `university-catalog-sources.json`.
- Zusätzlich lokal aufbewahrt: das amtliche 313-seitige Gesamtinhaltsverzeichnis 2011–2026 als DOC sowie seine reine Textextraktion, jeweils mit SHA-256 im Quelleninventar.

Amtliche Einstiegspunkte:

- [Prüfungs- und Studienordnungen](https://www.uni-goettingen.de/de/49739.html)
- [Studienfächer von A bis Z](https://www.uni-goettingen.de/de/473404.html)
- [Gesamtinhaltsverzeichnis Amtliche Mitteilungen II](https://www.uni-goettingen.de/de/712236.html)

## Extraktion und Ergebnis

Der Builder hat 106.580 physische Modulüberschriften erkannt. Da dieselbe Überschrift auf Fortsetzungsseiten wiederholt wird, wurden sie zu 70.634 logischen Modulblöcken zusammengefasst. Für alle erkannten Blöcke konnten Code, Titel, Credits und Studiengangskontext gelesen werden; die ausgewiesene Parserlücke beträgt **0**. Das ist keine Behauptung, dass ein bildgescannter oder völlig anders formatierter, nicht erkannter Modulblock nicht existieren kann: Es findet kein OCR statt.

Die Quellendarstellung wurde außerdem stichprobenartig an einer älteren Fassung (AM II 9/2011, `M.ASp.01`) und einer aktuellen Fassung (AM II 11/2026, `B.Bio.112`, Version 6) visuell gegen Code, Titel, Credits und SWS geprüft.

Nach faktenbasierter Deduplizierung identischer Fakten innerhalb einer Fakultäts-/Katalogrubrik enthält der Katalog:

- **23.525** Katalog-/Quellenrecords in 17 Fakultäts-/Katalogrubriken,
- **284** aus Modulverzeichnis-Deckblättern erkannte Studiengangskontexte,
- **20.850** Datensätze mit veröffentlichter Modulversion und **2.675** ältere Datensätze ohne Versionsnummer im Modulheader,
- **22.911** Datensätze mit SWS/WLH-Angabe und **614** ohne veröffentlichte Angabe,
- **3.479** ausdrücklich unbenotete, **586** gemischte und **19.460** hinsichtlich der Benotungsart nicht bestätigte Fassungen.

Die 23.525 Records sind ausdrücklich **nicht** als 23.525 weltweit einzigartige Modulfassungen zu lesen: derselbe Code oder dieselbe Fassung kann in mehreren amtlichen Handbuch- und Fakultätskontexten vorkommen. Die Anwendung gruppiert diese Kontexte für die Gesamtsicht zusätzlich, ohne ihre Quellenreferenzen zu verlieren.

`UNKNOWN` bedeutet ausdrücklich nicht „benotet“. Der Parser setzt `PASS_FAIL` nur bei erkannter amtlicher Formulierung wie „unbenotet“/„not graded“. Eine bloße Prüfungsform wird nicht als numerische Benotung interpretiert. Kontaminierte Angebotssemester-Texte mit Prüfungs-, Leistungsnachweis- oder Credit-Feldern werden verworfen.

Die Fakultätszuordnung akzeptiert ausschließlich fest definierte amtliche Fakultätsnamen und Katalogrubriken. Schreibvarianten mit „Federführung“/„federführend“ werden auf den Stammnamen vereinheitlicht. Fließtext mit dem Wort „Fakultät“ erzeugt keine Filterrubrik; **15** nicht sicher zuordenbare Studiengangskontexte sind transparent als „Nicht automatisch zugeordnet“ markiert.

## Bekannter Quellenwiderspruch

`S.RW.9503`, Version 1, in AM II 6/2025 (PDF-Seite 79, amtliche Seite 10324) nennt im Modulheader **0 C**, in der Prüfungszeile jedoch **1 C**. Der Datensatz bewahrt die Headerangabe 0 C unverändert und kennzeichnet sie nicht als automatisch korrigiert. `S.RW.9705`, Version 1, hat ebenfalls eine amtliche Headerangabe von 0 C. Eine spätere Version mit 6 C bleibt als eigene Fassung erhalten.

## Daten- und Quellen-Dateien

- `pdf/amii-YYYY-NN.pdf`: heruntergeladene amtliche Originalausgaben; die gleichnamigen `.download.json`-Dateien enthalten Downloadmetadaten.
- `university-catalog-sources.json`: vollständiges Quelleninventar mit URL, aufgelöster URL, SHA-256, Größe und Extraktionszahlen.
- `../../../public/data/university-catalog/index.json`: schlanker Index mit `programmeList`, Coverage, Quellen und Shard-Liste.
- `../../../public/data/university-catalog/shards/*.json`: Moduldatensätze, nach amtlicher Fakultäts-/Katalogrubrik gruppiert.
- `../../../public/data/historical-modules.json`: kleiner Verweisdatensatz für den Loader; er dupliziert nicht den Gesamtkatalog.
- `../../../scripts/build-university-catalog.py`: reproduzierbarer Downloader, Parser, Deduplizierer und Validator.

Die PDF-Originale bleiben für die manuelle Prüfung lokal erhalten. Sie gehören nicht in die Installer-Nutzdaten und werden vom normalen Quellarchiv ausgeschlossen; Index und JSON-Shards sind die Laufzeitdaten der Anwendung.

## Reproduktion

Voraussetzung ist Python mit `pypdf==7.0.0`. Fehlende Quellen werden ausschließlich von offiziellen HTTPS-Hosts unter `uni-goettingen.de` geladen.

```sh
python3 -m venv tmp/pdfs/.venv
tmp/pdfs/.venv/bin/pip install pypdf==7.0.0
tmp/pdfs/.venv/bin/python scripts/build-university-catalog.py
```

Eine reine Normalisierung vorhandener Fakultätsmetadaten und Shards ohne erneute PDF-Textextraktion ist möglich mit:

```sh
tmp/pdfs/.venv/bin/python scripts/build-university-catalog.py --normalize-existing
```

Die Baseline-Auswahl ist eine nachvollziehbare Heuristik aus dem amtlichen Gesamtinhaltsverzeichnis. Sie ist bewusst als solche gekennzeichnet und keine rechtliche Gültigkeitsprüfung sämtlicher Studienordnungen.
