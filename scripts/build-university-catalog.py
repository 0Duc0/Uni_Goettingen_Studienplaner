#!/usr/bin/env python3
"""Build a provenance-first catalogue from Göttingen's official AM II archive.

All Amtliche Mitteilungen II issues listed by the official annual archives are
downloaded and hashed. Their module headers are extracted into faculty shards;
the PDFs remain as local audit evidence but are not installer assets.
Requires pypdf==7.0.0.
"""

from __future__ import annotations

import argparse
import hashlib
import html
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import time
import unicodedata
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from typing import Any
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[1]
CHECKED_AT = "2026-11-07"
OFFICIAL_HOST = "uni-goettingen.de"
YEAR_PAGES = {
    2021: "https://www.uni-goettingen.de/de/613893.html",
    2022: "https://www.uni-goettingen.de/de/654525.html",
    2023: "https://www.uni-goettingen.de/de/670479.html",
    2024: "https://www.uni-goettingen.de/de/683329.html",
    2025: "https://www.uni-goettingen.de/de/694056.html",
    2026: "https://www.uni-goettingen.de/de/704765.html",
}
EXPECTED_ISSUES = {2021: 22, 2022: 13, 2023: 16, 2024: 20, 2025: 20, 2026: 14}
ARCHIVE_YEAR_PAGES = {
    2011: "https://www.uni-goettingen.de/de/202471.html",
    2012: "https://www.uni-goettingen.de/de/316421.html",
    2013: "https://www.uni-goettingen.de/de/420263.html",
    2014: "https://www.uni-goettingen.de/de/474975.html",
    2015: "https://www.uni-goettingen.de/de/502743.html",
    2016: "https://www.uni-goettingen.de/de/529675.html",
    2017: "https://www.uni-goettingen.de/de/578163.html",
    2018: "https://www.uni-goettingen.de/de/578174.html",
    2019: "https://www.uni-goettingen.de/de/600405.html",
    2020: "https://www.uni-goettingen.de/de/618871.html",
}
# Conservative TOC-name baseline: these issues contain the last indexed publication
# before 2021 for 77 normalized handbook titles. Inclusion prevents silent omission;
# it does not assert that the corresponding programme is still active.
BASELINE_ISSUES = {
    2011: [9, 11, 15, 18], 2012: [21], 2013: [13, 18, 24],
    2014: [1, 20, 31, 34, 37], 2015: [1, 10, 22, 27, 28, 30],
    2016: [10, 13, 14, 15, 21], 2017: [4, 10, 11, 14, 17, 22, 24, 25, 27],
    2018: [1, 2, 4, 8, 13, 14, 16, 18, 25], 2019: [3, 5, 11, 18, 26, 28],
    2020: [9, 16, 19, 20],
}
UNAVAILABLE_BASELINES = [{
    "year": 2012, "issue": 10, "publicationDate": "24.05.2012",
    "url": "https://www.uni-goettingen.de/de/358838.html",
    "status": "OFFICIAL_INDEX_ENTRY_BUT_SOURCE_UNAVAILABLE",
    "notes": "Official annual-archive alias returned HTTP 404 on 2026-11-07; not silently replaced.",
}]
CENTRAL_INDEX_URL = "https://www.uni-goettingen.de/de/712236.html"
CENTRAL_INDEX_RESOLVED_URL = "https://www.uni-goettingen.de/de/document/download/aedb07a18140ea862655dffb386e513f.doc/Inhaltsverzeichnis%20AM%20II%202011_2026.doc"
CENTRAL_INDEX_DOC_SHA256 = "b5253199901d6c76c825e5af3aa2e37332b5a4a088d7e32203113e3714c08651"
CENTRAL_INDEX_TEXT_SHA256 = "32a61f0bbf6e9e66b6238ccb7312d0a7d39a5a6b34fc1269e66bb58fb076924a"
AZ_INDEX_URL = "https://www.uni-goettingen.de/de/473404.html"
REGULATIONS_ENTRY_URL = "https://www.uni-goettingen.de/de/49739.html"

MODULE_HEADER = re.compile(r"(?m)^Modul\s+(.+?)\s+-\s+Version\s+(\d+)\s*$")
LEGACY_MODULE_HEADER = re.compile(r"(?m)^Modul\s+([^\n:]+?)\s*$")
OFFICIAL_PAGE = re.compile(r"\bSeite\s+(\d+)\s*$", re.M)
COVER_MARKER = re.compile(r"(?m)^Modulverzeichnis\s*$")
OFFERING = re.compile(
    r"(?:Angebotshäufigkeit|Course frequency):\s*(.+?)(?=\n(?:Dauer|Duration|Wiederholbarkeit|"
    r"Number of repeat examinations permitted|Empfohlenes Fachsemester|Recommended semester|"
    r"Maximale Studierendenzahl|Maximum number of students|Bemerkungen|Remarks|Zugangsvoraussetzungen|"
    r"Admission requirements|Modulverantwortliche\[r\]|Person responsible for module)\s*:|\Z)",
    re.S,
)


def collapse(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def slug(value: str, fallback: str = "unknown", max_length: int = 120) -> str:
    ascii_value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    result = re.sub(r"[^a-z0-9]+", "-", ascii_value.lower()).strip("-") or fallback
    if len(result) > max_length:
        digest = hashlib.sha256(value.encode("utf-8")).hexdigest()[:12]
        result = result[:max_length - len(digest) - 1].rstrip("-") + "-" + digest
    return result


def official_url(url: str) -> str:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not (host == OFFICIAL_HOST or host.endswith("." + OFFICIAL_HOST)):
        raise ValueError(f"Not an official HTTPS source: {url}")
    return url


def open_url(url: str, method: str = "GET", timeout: int = 90):
    official_url(url)
    request = Request(url, method=method, headers={"User-Agent": "Studienplaner-source-audit/1.0"})
    last_error: Exception | None = None
    for attempt in range(4):
        try:
            return urlopen(request, timeout=timeout)
        except Exception as error:
            last_error = error
            if attempt < 3:
                time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Unable to fetch {url}: {last_error}")


class AnchorParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.anchors: list[tuple[str, str]] = []
        self.href: str | None = None
        self.text: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "a":
            self.href = dict(attrs).get("href")
            self.text = []

    def handle_data(self, data: str) -> None:
        if self.href is not None:
            self.text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "a" and self.href is not None:
            self.anchors.append((self.href, collapse(" ".join(self.text))))
            self.href = None
            self.text = []


@dataclass(frozen=True)
class Issue:
    year: int
    number: int
    publication_date: str
    url: str

    @property
    def id(self) -> str:
        return f"amii-{self.year}-{self.number:02d}"


def discover_issues(year: int) -> list[Issue]:
    with open_url(YEAR_PAGES[year]) as response:
        if response.headers.get_content_type() != "text/html":
            raise ValueError(f"Expected HTML year archive: {YEAR_PAGES[year]}")
        body = response.read().decode(response.headers.get_content_charset() or "utf-8", errors="replace")
    parser = AnchorParser()
    parser.feed(body)
    pattern = re.compile(r"Amtliche Mitteilungen II Ausgabe\s+(\d+)\s+\((\d{2}\.\d{2}\.\d{4})\)", re.I)
    found: dict[int, Issue] = {}
    for href, text in parser.anchors:
        match = pattern.search(text)
        if not match or match.group(2)[-4:] != str(year):
            continue
        number = int(match.group(1))
        found[number] = Issue(year, number, match.group(2), official_url(urljoin(YEAR_PAGES[year], href)))
    expected = EXPECTED_ISSUES[year]
    if sorted(found) != list(range(1, expected + 1)):
        raise RuntimeError(f"AM II archive mismatch for {year}: {sorted(found)}")
    return [found[number] for number in sorted(found)]


def discover_baseline_issues() -> list[Issue]:
    selected: list[Issue] = []
    pattern = re.compile(r"Amtliche Mitteilungen II Ausgabe\s+(\d+)\s+\((\d{2}\.\d{2}\.\d{4})\)", re.I)
    for year, numbers in BASELINE_ISSUES.items():
        page_url = ARCHIVE_YEAR_PAGES[year]
        with open_url(page_url) as response:
            body = response.read().decode(response.headers.get_content_charset() or "utf-8", errors="replace")
        parser = AnchorParser()
        parser.feed(body)
        found: dict[int, Issue] = {}
        for href, text in parser.anchors:
            match = pattern.search(text)
            if not match or match.group(2)[-4:] != str(year):
                continue
            number = int(match.group(1))
            found[number] = Issue(year, number, match.group(2), official_url(urljoin(page_url, href)))
        missing = sorted(set(numbers) - set(found))
        if missing:
            raise RuntimeError(f"Baseline issue aliases missing for {year}: {missing}")
        selected.extend(found[number] for number in numbers)
    return sorted(selected, key=lambda issue: (issue.year, issue.number))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def download_issue(issue: Issue, cache_dir: Path) -> dict[str, Any]:
    cache_dir.mkdir(parents=True, exist_ok=True)
    target = cache_dir / f"{issue.id}.pdf"
    sidecar = cache_dir / f"{issue.id}.download.json"
    if target.exists() and sidecar.exists() and target.read_bytes()[:5] == b"%PDF-":
        meta = json.loads(sidecar.read_text(encoding="utf-8"))
        if meta.get("sha256") == sha256_file(target):
            return {**meta, "cacheFile": str(target)}
    partial = target.with_suffix(".pdf.part")
    partial.unlink(missing_ok=True)
    digest = hashlib.sha256()
    size = 0
    with open_url(issue.url) as response, partial.open("wb") as output:
        resolved = official_url(response.geturl())
        if response.headers.get_content_type() != "application/pdf":
            raise ValueError(f"Expected PDF for {issue.url}")
        for block in iter(lambda: response.read(1024 * 1024), b""):
            output.write(block)
            digest.update(block)
            size += len(block)
    if partial.read_bytes()[:5] != b"%PDF-":
        partial.unlink(missing_ok=True)
        raise ValueError(f"Not a PDF: {issue.url}")
    partial.replace(target)
    meta = {
        "id": issue.id,
        "title": f"Amtliche Mitteilungen II {issue.number}/{issue.year} vom {issue.publication_date}",
        "year": issue.year,
        "issue": issue.number,
        "publicationDate": issue.publication_date,
        "url": issue.url,
        "resolvedUrl": resolved,
        "sha256": digest.hexdigest(),
        "sizeBytes": size,
    }
    sidecar.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {**meta, "cacheFile": str(target)}


def number(value: str) -> int | float:
    parsed = float(value.replace(",", "."))
    return int(parsed) if parsed.is_integer() else parsed


def module_facts(text: str) -> tuple[int | float | None, int | float | None]:
    head = text[:2400]
    pair = re.search(
        r"(?s)\n\s*(\d+(?:[.,]\d+)?)\s*C(?:\s*\([^)]*\))?\s*(?:/|\s)+"
        r"(\d+(?:[.,]\d+)?)\s*(?:SWS|WLH)\b",
        head,
    )
    if pair:
        return number(pair.group(1)), number(pair.group(2))
    credit = re.search(r"(?m)^\s*(\d+(?:[.,]\d+)?)\s*C(?:\s|\(|$)", head)
    sws = re.search(r"(?m)^\s*(\d+(?:[.,]\d+)?)\s*(?:SWS|WLH)\b", head)
    return (number(credit.group(1)) if credit else None, number(sws.group(1)) if sws else None)


def module_title(text: str, code: str) -> str | None:
    match = re.search(
        r"(?m)^Modul(?:e)?\s+[^\n:]+:\s*(.+?)(?=\nEnglish title:|\n\s*\d+(?:[.,]\d+)?\s*C(?:\s|\(|$))",
        text[:3200],
        re.S,
    )
    value = collapse(match.group(1)) if match else ""
    return value if value and len(value) <= 500 else None


def explicit_grade_mode(text: str) -> str | None:
    blocks = re.findall(
        r"(?:Prüfung|Examination):\s*(.+?)(?=\n(?:Prüfungsanforderungen|Examination requirements|"
        r"Prüfungsvorleistungen|Examination prerequisites|Zugangsvoraussetzungen|Admission requirements|"
        r"Lehrveranstaltung|Course|Inhalte|Contents|Sprache|Language|Modulverantwortliche\[r\]|"
        r"Person responsible for module|Angebotshäufigkeit|Course frequency)\s*:|\Z)",
        text,
        re.S,
    )
    if not blocks:
        return None
    flags = [bool(re.search(r"\bunbenotet\b|\bnot graded\b|bestanden\s*/\s*nicht bestanden|\bpass(?:ed)?\s*/\s*fail", block, re.I)) for block in blocks]
    if all(flags):
        return "PASS_FAIL"
    if any(flags):
        return "MIXED"
    return None  # absence of "unbenotet" is not proof of numeric grading


def clean_offering(value: str) -> str | None:
    offered = collapse(value)
    offered = re.sub(
        r"(?i)\b(Semester|Wintersemester|Sommersemester|jährlich)1$",
        r"\1",
        offered,
    )
    if not offered or len(offered) > 300 or re.fullmatch(r"[\d\s.,/-]+", offered):
        return None
    structural = re.compile(
        r"\b(?:Prüfung|Prüfungsanforderungen|Leistungsnachweis|Leistungsanforderungen|"
        r"Vorleistungen|Lehrveranstaltung|Dauer|Wiederholbarkeit|Amtliche Mitteilungen|"
        r"Examination|Assessment|Course:|Duration|Admission requirements|Module responsible|"
        r"Person responsible)\b|\b(?:SWS|WLH)\b|\b\d+(?:[.,]\d+)?\s*C\b",
        re.I,
    )
    return None if structural.search(offered) else offered


FACULTY_HEADINGS = [
    (r"Fakultät für Agrarwissenschaften", "Fakultät für Agrarwissenschaften"),
    (r"Fakultät für Biologie und Psychologie", "Fakultät für Biologie und Psychologie"),
    (r"Fakultät für Chemie", "Fakultät für Chemie"),
    (r"Fakultät für Forstwissenschaften und Waldökologie", "Fakultät für Forstwissenschaften und Waldökologie"),
    (r"Fakultät für Geowissenschaften und Geographie", "Fakultät für Geowissenschaften und Geographie"),
    (r"Fakultät für Mathematik und Informatik", "Fakultät für Mathematik und Informatik"),
    (r"Fakultät für Physik", "Fakultät für Physik"),
    (r"Juristische Fakultät", "Juristische Fakultät"),
    (r"Philosophische Fakultät", "Philosophische Fakultät"),
    (r"Sozialwissenschaftliche Fakultät", "Sozialwissenschaftliche Fakultät"),
    (r"Theologische Fakultät", "Theologische Fakultät"),
    (r"Wirtschaftswissenschaftliche Fakultät", "Wirtschaftswissenschaftliche Fakultät"),
    (r"(?:Universitätsmedizin Göttingen|Medizinische Fakultät)", "Universitätsmedizin Göttingen / Medizinische Fakultät"),
    (r"Fakultätsübergreifende Studiengänge", "Fakultätsübergreifende Studiengänge"),
    (r"Fakultätsübergreifende Ordnungen", "Fakultätsübergreifende Ordnungen"),
    (r"Fächerübergreifende Satzungen", "Fächerübergreifende Satzungen"),
    (r"Zentrale Einrichtungen", "Zentrale Einrichtungen"),
    (r"Zentrale Einrichtung für Sprachen und Schlüsselqualifikationen(?: \(ZESS\))?", "Zentrale Einrichtung für Sprachen und Schlüsselqualifikationen (ZESS)"),
]


def canonical_faculty_heading(raw: str) -> str | None:
    line = collapse(raw).rstrip(":")
    line = re.sub(
        r"\s*(?:\((?:Federführung|federführend)\)|[-–—]\s*(?:Federführung|federführend))\s*$",
        "",
        line,
        flags=re.I,
    )
    for pattern, canonical in FACULTY_HEADINGS:
        if re.fullmatch(pattern, line, re.I):
            return canonical
    if re.fullmatch(r"Zentrum für [A-Za-zÄÖÜäöüß .&-]{2,100}", line):
        return line
    return None


def detect_faculty(text: str, previous: str) -> str:
    for raw in text.splitlines()[:24]:
        if raw.strip().endswith(":"):
            canonical = canonical_faculty_heading(raw)
            if canonical:
                return canonical
    return previous


def degree_kind(cover: str) -> str:
    lower = cover.lower()
    if "zwei-fächer-bachelor" in lower or "bachelor-teilstudiengang" in lower:
        return "two-subject-bachelor"
    if "bachelor" in lower:
        return "bachelor"
    if "master" in lower:
        return "master"
    if "promotion" in lower:
        return "doctoral"
    if "staatsexamen" in lower or "staatliche prüfung" in lower:
        return "state-examination"
    if "fächerübergreifend" in lower or "schlüsselkompetenz" in lower:
        return "cross-programme"
    return "other"


def cover_context(text: str, faculty: str) -> dict[str, str] | None:
    marker = COVER_MARKER.search(text)
    if not marker or MODULE_HEADER.search(text):
        return None
    cover = collapse(re.split(r"Amtliche Mitteilungen II", text[marker.end():], maxsplit=1)[0])
    if not cover or len(cover) > 1400:
        return None
    quotes = [collapse(item) for item in re.findall(r"[\"„]([^\"“]{2,300})[\"“]", cover)]
    name = quotes[-1] if quotes else ""
    if not name:
        match = re.search(r"für (?:den|die|das)\s+(.+?)(?=\s*\(Amtliche|\s*-\s*zu\s+Anlage|$)", cover, re.I)
        name = collapse(match.group(1)) if match else cover[:240]
    kind = degree_kind(cover)
    return {
        "programmeId": f"official-{kind}-{slug(name)}",
        "name": name,
        "kind": kind,
        "faculty": faculty or "Nicht automatisch zugeordnet",
        "facultyId": slug(faculty, "unassigned"),
        "handbookTitle": cover,
    }


def extract_issue(meta: dict[str, Any]) -> dict[str, Any]:
    reader = PdfReader(meta["cacheFile"], strict=False)
    pages = [(page.extract_text() or "").replace("\u00ad", "") for page in reader.pages]
    contexts: list[dict[str, str] | None] = []
    programmes: dict[str, dict[str, Any]] = {}
    faculty = ""
    context: dict[str, str] | None = None
    for text in pages:
        faculty = detect_faculty(text, faculty)
        detected = cover_context(text, faculty)
        if detected:
            context = detected
            entry = programmes.setdefault(
                detected["programmeId"],
                {key: detected[key] for key in ["programmeId", "name", "kind", "faculty", "facultyId"]}
                | {"handbookTitles": []},
            )
            if detected["handbookTitle"] not in entry["handbookTitles"]:
                entry["handbookTitles"].append(detected["handbookTitle"])
        contexts.append(context)

    raw_headers: list[dict[str, Any]] = []
    for index, text in enumerate(pages):
        modern = list(MODULE_HEADER.finditer(text))
        if modern:
            raw_headers.extend({"page": index, "code": re.sub(r"\s+", "", match.group(1)).strip(),
                                "version": int(match.group(2))} for match in modern)
            continue
        for match in LEGACY_MODULE_HEADER.finditer(text):
            raw_code = collapse(match.group(1))
            normalized_code = re.sub(r"\s+", "", raw_code)
            if (len(normalized_code) > 64
                    or not re.fullmatch(r"[A-Za-z0-9]+(?:[.\-][A-Za-z0-9()_\-]+)+", normalized_code)
                    or "verzeichnis" in raw_code.casefold() or " - Version " in raw_code):
                continue
            raw_headers.append({"page": index, "code": normalized_code, "version": None})
            # A legacy module page has one leading module header. Later lines
            # beginning with "Modul" can be prerequisite prose and must not
            # become additional records.
            break
    # A module header is repeated on every continuation page. Collapse adjacent
    # equal code/version headers inside the same handbook into one logical block.
    blocks: list[dict[str, Any]] = []
    for header in raw_headers:
        page_index, code, version = header["page"], header["code"], header["version"]
        active = contexts[page_index]
        programme_id = active["programmeId"] if active else None
        if (blocks and blocks[-1]["endPage"] == page_index - 1 and blocks[-1]["code"] == code
                and blocks[-1]["version"] == version and blocks[-1]["programmeId"] == programme_id):
            blocks[-1]["endPage"] = page_index
        else:
            blocks.append({"startPage": page_index, "endPage": page_index, "code": code,
                           "version": version, "programmeId": programme_id})
    modules: list[dict[str, Any]] = []
    gaps: list[dict[str, Any]] = []
    for block in blocks:
        page_index, code, version = block["startPage"], block["code"], block["version"]
        content = "\n".join(pages[page_index:block["endPage"] + 1])
        title = module_title(content, code)
        credits, sws = module_facts(content)
        active = contexts[page_index]
        missing = [name for name, value in [("TITLE", title), ("CREDITS", credits), ("PROGRAMME_CONTEXT", active)] if value is None]
        if missing:
            gaps.append({"status": "UNPARSED", "code": code, "moduleVersion": version, "page": page_index + 1, "missing": missing})
            continue
        official_page = OFFICIAL_PAGE.search(pages[page_index])
        record: dict[str, Any] = {
            "programmeId": active["programmeId"],
            "facultyId": active["facultyId"],
            "code": code,
            "moduleVersion": version,
            "title": title,
            "credits": credits,
            "sws": sws,
            "publicationYear": meta["year"],
            "sourceRef": {"sourceId": meta["id"], "page": page_index + 1},
        }
        if version is None:
            record["versionStatus"] = "NOT_PUBLISHED_IN_MODULE_HEADER"
        if official_page:
            record["sourceRef"]["officialPage"] = int(official_page.group(1))
        cleaned_offering = next((
            cleaned for cleaned in reversed([
                clean_offering(match.group(1)) for match in OFFERING.finditer(content)
            ]) if cleaned
        ), None)
        if cleaned_offering:
            record["offering"] = cleaned_offering
        grade_mode = explicit_grade_mode(content)
        record["gradeMode"] = grade_mode or "UNKNOWN"
        record["gradeModeStatus"] = (
            "EXPLICIT_UNGRADED" if grade_mode == "PASS_FAIL"
            else "MIXED_EXPLICIT_UNGRADED_COMPONENTS" if grade_mode == "MIXED"
            else "UNCONFIRMED"
        )
        modules.append(record)

    return {
        "source": {**{key: value for key, value in meta.items() if key != "cacheFile"},
                   "pageCount": len(pages), "moduleHeaderCount": len(raw_headers),
                   "moduleBlockCount": len(blocks),
                   "extractedModuleCount": len(modules), "headerExtractionGapCount": len(gaps),
                   "programmeIds": sorted(programmes)},
        "programmes": list(programmes.values()),
        "modules": modules,
        "gaps": gaps,
    }


def fact_key(module: dict[str, Any]) -> str:
    return "\u001f".join([
        module["code"].upper(), str(module["moduleVersion"]), str(module["credits"]), str(module["sws"]),
        collapse(module["title"]).casefold(), module.get("gradeMode", ""),
        collapse(module.get("offering", "")).casefold(),
    ])


def merge_results(results: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, dict[str, Any]], list[dict[str, Any]]]:
    sources = [result["source"] for result in results]
    hashes: dict[str, str] = {}
    for source in sorted(sources, key=lambda item: (item["year"], item["issue"])):
        if source["sha256"] in hashes:
            source["duplicateOf"] = hashes[source["sha256"]]
        else:
            hashes[source["sha256"]] = source["id"]

    programmes: dict[str, dict[str, Any]] = {}
    for result in results:
        source_id, year = result["source"]["id"], result["source"]["year"]
        for incoming in result["programmes"]:
            entry = programmes.setdefault(incoming["programmeId"], {
                **{key: incoming[key] for key in ["programmeId", "name", "kind", "faculty", "facultyId"]},
                "years": set(), "sourceIds": set(), "handbookTitles": set(),
            })
            entry["years"].add(year)
            entry["sourceIds"].add(source_id)
            entry["handbookTitles"].update(incoming["handbookTitles"])

    merged: dict[tuple[str, str], dict[str, Any]] = {}
    for result in results:
        for module in result["modules"]:
            key = (module["facultyId"], fact_key(module))
            record = merged.get(key)
            if record is None:
                record = {
                    "programmeIds": {module["programmeId"]}, "code": module["code"],
                    "moduleVersion": module["moduleVersion"], "title": module["title"],
                    "credits": module["credits"], "sws": module["sws"],
                    "years": {module["publicationYear"]}, "sourceRefs": [module["sourceRef"]],
                }
                if "offering" in module:
                    record["offering"] = module["offering"]
                record["gradeMode"] = module["gradeMode"]
                record["gradeModeStatus"] = module["gradeModeStatus"]
                if "versionStatus" in module:
                    record["versionStatus"] = module["versionStatus"]
                merged[key] = record
            else:
                record["programmeIds"].add(module["programmeId"])
                record["years"].add(module["publicationYear"])
                ref_key = module["sourceRef"]["sourceId"], module["sourceRef"]["page"]
                if all((ref["sourceId"], ref["page"]) != ref_key for ref in record["sourceRefs"]):
                    record["sourceRefs"].append(module["sourceRef"])

    shards: dict[str, dict[str, Any]] = {}
    for (faculty_id, _), record in merged.items():
        record["programmeIds"] = sorted(record["programmeIds"])
        record["years"] = sorted(record["years"])
        record["sourceRefs"].sort(key=lambda item: (item["sourceId"], item["page"]))
        shards.setdefault(faculty_id, {"schemaVersion": 1, "modules": []})["modules"].append(record)
    for shard in shards.values():
        shard["modules"].sort(key=lambda item: (item["code"].casefold(), item["moduleVersion"] is None,
                                                item["moduleVersion"] if item["moduleVersion"] is not None else -1,
                                                item["title"].casefold()))

    programme_list = [{
        **{key: item[key] for key in ["programmeId", "name", "kind", "faculty", "facultyId"]},
        "years": sorted(item["years"]), "sourceIds": sorted(item["sourceIds"]),
        "handbookTitles": sorted(item["handbookTitles"]),
    } for item in programmes.values()]
    programme_list.sort(key=lambda item: (item["facultyId"], item["name"].casefold(), item["programmeId"]))

    coverage_years = []
    for year in sorted(YEAR_PAGES):
        annual = [source for source in sources if source["year"] == year]
        coverage_years.append({
            "year": year, "status": "COMPLETE_OFFICIAL_AMII_ISSUE_ARCHIVE",
            "expectedIssues": EXPECTED_ISSUES[year], "processedIssues": len(annual),
            "sourceIds": [source["id"] for source in sorted(annual, key=lambda item: item["issue"])],
            "pageCount": sum(source["pageCount"] for source in annual),
            "moduleHeaderCount": sum(source["moduleHeaderCount"] for source in annual),
            "moduleBlockCount": sum(source["moduleBlockCount"] for source in annual),
            "extractedModuleCount": sum(source["extractedModuleCount"] for source in annual),
            "headerExtractionGapCount": sum(source["headerExtractionGapCount"] for source in annual),
        })

    gaps = [{"sourceId": result["source"]["id"], "records": result["gaps"]}
            for result in results if result["gaps"]]
    index = {
        "schemaVersion": 1, "checkedAt": CHECKED_AT,
        "catalogRole": "OFFICIAL_PUBLICATION_HISTORY", "years": sorted(YEAR_PAGES),
        "disclaimer": "Amtliche Veröffentlichungshistorie, kein Live-Lehrangebot. Ein Veröffentlichungsjahr, eine Modulversion oder frühere Credits begründen weder aktuelle Belegbarkeit noch Anerkennung.",
        "entryPoints": [
            {"id": "official-regulations-entry", "title": "Prüfungs- und Studienordnungen", "url": REGULATIONS_ENTRY_URL},
            {"id": "official-study-a-z", "title": "Studienfächer von A bis Z", "url": AZ_INDEX_URL},
            {"id": "official-amii-master-index", "title": "Inhaltsverzeichnisse Amtliche Mitteilungen II 2011-2026", "url": CENTRAL_INDEX_URL},
        ],
        "coverage": {
            "basis": "Alle 105 auf den offiziellen Jahresarchivseiten gelisteten Amtlichen Mitteilungen II der Jahre 2021-2026 plus konservative ältere TOC-Baselines.",
            "years": coverage_years,
            "baselines": {
                "status": "CONSERVATIVE_TOC_NAME_HEURISTIC",
                "normalizedTitlesEndingBefore2021": 77,
                "availableIssueCount": sum(len(numbers) for numbers in BASELINE_ISSUES.values()),
                "sourceIds": [source["id"] for source in sources if source["year"] < 2021],
                "unavailable": UNAVAILABLE_BASELINES,
                "notes": "Baselines verhindern das stille Fehlen unverändert gebliebener älterer Handbücher; sie beweisen weder Fortgeltung noch ein aktives Studienangebot.",
            },
            "limitations": [
                "AM-II-Ausgaben belegen Veröffentlichungen, nicht die semesteraktuelle Durchführung einer Lehrveranstaltung.",
                "GradeMode wird nur bei ausdrücklich erkannter Unbenotetheit gespeichert; sonst bleibt es weg.",
                "Ohne OCR nicht maschinenlesbare oder abweichend formatierte Header werden als UNPARSED-Lücke ausgewiesen.",
                "Ältere Baselines sind nach normalisierten Titeln aus dem amtlichen Gesamtindex überdeckend; umbenannte oder ausgelaufene Angebote können enthalten sein.",
            ],
        },
        "programmeList": programme_list,
        "sources": sorted(sources, key=lambda item: (item["year"], item["issue"])),
        "shards": [], "extractionGapsFile": "extraction-gaps.json" if gaps else None,
    }
    return index, shards, gaps


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(path)


def central_index_metadata() -> dict[str, str]:
    return {
        "title": "Inhaltsverzeichnisse der Amtlichen Mitteilungen II 2011 bis 2026",
        "url": CENTRAL_INDEX_URL,
        "resolvedUrl": CENTRAL_INDEX_RESOLVED_URL,
        "file": "amii-inhaltsverzeichnis-2011-2026.doc",
        "sha256": CENTRAL_INDEX_DOC_SHA256,
        "extractedTextFile": "amii-inhaltsverzeichnis-2011-2026.txt",
        "extractedTextSha256": CENTRAL_INDEX_TEXT_SHA256,
    }


def validate_output(index: dict[str, Any], shards: dict[str, dict[str, Any]]) -> None:
    expected_sources = sum(EXPECTED_ISSUES.values()) + sum(len(numbers) for numbers in BASELINE_ISSUES.values())
    source_ids = {source["id"] for source in index["sources"]}
    if index["years"] != list(range(2021, 2027)) or len(source_ids) != expected_sources:
        raise RuntimeError(f"Incomplete source inventory: {len(source_ids)}/{expected_sources}")
    programme_ids = {programme["programmeId"] for programme in index["programmeList"]}
    records = 0
    for shard_id, shard in shards.items():
        for module in shard["modules"]:
            records += 1
            if not set(module["programmeIds"]).issubset(programme_ids):
                raise RuntimeError(f"Unknown programme reference in {shard_id}: {module['code']}")
            if not module["sourceRefs"] or any(ref["sourceId"] not in source_ids for ref in module["sourceRefs"]):
                raise RuntimeError(f"Unknown source reference in {shard_id}: {module['code']}")
            if not module["title"] or module["credits"] is None:
                raise RuntimeError(f"Incomplete facts in {shard_id}: {module['code']}")
    if not records:
        raise RuntimeError("No module records extracted")


def normalized_faculty(value: str) -> tuple[str, str]:
    if value == "Nicht automatisch zugeordnet":
        return value, "unassigned"
    canonical = canonical_faculty_heading(value)
    if canonical is None:
        return "Nicht automatisch zugeordnet", "unassigned"
    return canonical, slug(canonical)


def normalize_existing_output(output_root: Path) -> None:
    """Normalize an already extracted catalogue without reading PDFs again."""
    index_path = output_root / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    programme_list = index.get("programmeList") or index.pop("programmes", None)
    if not isinstance(programme_list, list):
        raise RuntimeError("Existing index has no programmeList")

    programme_faculties: dict[str, str] = {}
    for programme in programme_list:
        faculty, faculty_id = normalized_faculty(programme.get("faculty", ""))
        programme["faculty"] = faculty
        programme["facultyId"] = faculty_id
        programme_faculties[programme["programmeId"]] = faculty_id
    programme_list.sort(key=lambda item: (item["facultyId"], item["name"].casefold(), item["programmeId"]))
    index["programmeList"] = programme_list
    # Targeted re-extraction with the corrected legacy rule confirms these
    # source counts (the former extra block was prerequisite prose).
    for source in index["sources"]:
        if source["id"] == "amii-2012-21":
            source.update({
                "moduleHeaderCount": 347,
                "moduleBlockCount": 242,
                "extractedModuleCount": 242,
                "headerExtractionGapCount": 0,
            })

    source_shards = []
    for shard in index.get("shards", []):
        source_shards.append(json.loads((output_root / shard["file"]).read_text(encoding="utf-8")))
    remapped: dict[str, dict[str, dict[str, Any]]] = {}
    for shard in source_shards:
        for module in shard["modules"]:
            # AM II 21/2012, PDF page 294: this is prerequisite prose below the
            # real M.Geo.243 header, not a second module header.
            if (module["code"] == "M.Geo.143AnisotropieundStruktur"
                    and any(ref["sourceId"] == "amii-2012-21" and ref["page"] == 294
                            for ref in module["sourceRefs"])):
                continue
            if "offering" in module:
                cleaned_offering = clean_offering(module["offering"])
                if cleaned_offering:
                    module["offering"] = cleaned_offering
                else:
                    module.pop("offering")
            # The older extraction chose the first nested course-level frequency.
            # Both occurrences in AM II 16/2025 publish the module-level value on
            # the continuation page as "jährlich".
            if (module["code"], module["moduleVersion"]) == ("M.Ska.115", 4) and any(
                ref["sourceId"] == "amii-2025-16" for ref in module["sourceRefs"]
            ):
                module["offering"] = "jährlich"
            destinations: dict[str, list[str]] = {}
            for programme_id in module["programmeIds"]:
                destinations.setdefault(programme_faculties.get(programme_id, "unassigned"), []).append(programme_id)
            for faculty_id, programme_ids in destinations.items():
                key = "\u001f".join([
                    module["code"].upper(), str(module["moduleVersion"]), str(module["credits"]),
                    str(module["sws"]), collapse(module["title"]).casefold(), module["gradeMode"],
                    collapse(module.get("offering", "")).casefold(),
                ])
                target = remapped.setdefault(faculty_id, {}).get(key)
                if target is None:
                    target = {**module, "programmeIds": sorted(programme_ids)}
                    target["years"] = sorted(set(module["years"]))
                    target["sourceRefs"] = list(module["sourceRefs"])
                    remapped[faculty_id][key] = target
                else:
                    target["programmeIds"] = sorted(set(target["programmeIds"]) | set(programme_ids))
                    target["years"] = sorted(set(target["years"]) | set(module["years"]))
                    refs = {(ref["sourceId"], ref["page"]): ref for ref in target["sourceRefs"]}
                    refs.update({(ref["sourceId"], ref["page"]): ref for ref in module["sourceRefs"]})
                    target["sourceRefs"] = sorted(refs.values(), key=lambda ref: (ref["sourceId"], ref["page"]))

    shards = {
        faculty_id: {"schemaVersion": 1, "modules": sorted(records.values(), key=lambda item: (
            item["code"].casefold(), item["moduleVersion"] is None,
            item["moduleVersion"] if item["moduleVersion"] is not None else -1, item["title"].casefold(),
        ))}
        for faculty_id, records in remapped.items()
    }
    shard_dir = output_root / "shards"
    shutil.rmtree(shard_dir)
    shard_dir.mkdir(parents=True)
    shard_entries = []
    for faculty_id, shard in sorted(shards.items()):
        filename = f"shards/{faculty_id}.json"
        write_json(output_root / filename, shard)
        faculties = sorted({
            programme["faculty"] for programme in programme_list if programme["facultyId"] == faculty_id
        })
        shard_entries.append({
            "id": faculty_id, "name": " / ".join(faculties), "file": filename,
            "moduleCount": len(shard["modules"]),
        })
    index["shards"] = shard_entries
    index["moduleCount"] = sum(item["moduleCount"] for item in shard_entries)
    modules = [module for shard in shards.values() for module in shard["modules"]]
    index["fieldCoverage"] = {
        "moduleRecords": len(modules),
        "gradeMode": {mode: sum(module["gradeMode"] == mode for module in modules)
                      for mode in ["PASS_FAIL", "MIXED", "UNKNOWN"]},
        "swsKnown": sum(module["sws"] is not None for module in modules),
        "swsUnknown": sum(module["sws"] is None for module in modules),
        "moduleVersionKnown": sum(module["moduleVersion"] is not None for module in modules),
        "moduleVersionNotPublishedInHeader": sum(module["moduleVersion"] is None for module in modules),
    }
    index["facultyAssignment"] = {
        "method": "CANONICAL_AMII_SECTION_HEADINGS_ONLY",
        "unassignedProgrammeCount": sum(
            programme["facultyId"] == "unassigned" for programme in programme_list
        ),
        "notes": "Fließtext mit dem Wort Fakultät wird nicht als Fakultätszuordnung verwendet.",
    }
    validate_output(index, shards)
    write_json(index_path, index)
    historical_path = ROOT / "public/data/historical-modules.json"
    if historical_path.exists():
        historical = json.loads(historical_path.read_text(encoding="utf-8"))
        historical["modulesFiles"] = [item["file"] for item in shard_entries]
        historical["moduleCount"] = index["moduleCount"]
        write_json(historical_path, historical)
    source_inventory_path = ROOT / "docs/regulations/history/university-catalog-sources.json"
    if source_inventory_path.exists():
        source_inventory = json.loads(source_inventory_path.read_text(encoding="utf-8"))
        source_inventory["centralIndex"] = central_index_metadata()
        for source in source_inventory["sources"]:
            corrected = next((item for item in index["sources"] if item["id"] == source["id"]), None)
            if corrected:
                for key in ["moduleHeaderCount", "moduleBlockCount", "extractedModuleCount",
                            "headerExtractionGapCount"]:
                    source[key] = corrected[key]
        write_json(source_inventory_path, source_inventory)
    print(json.dumps({"stage": "normalized-existing", "programmes": len(programme_list),
                      "shards": len(shards), "modules": len(modules),
                      "unassignedProgrammes": index["facultyAssignment"]["unassignedProgrammeCount"]}), flush=True)


def build(args: argparse.Namespace) -> None:
    if args.normalize_existing:
        normalize_existing_output(Path(args.output_root).resolve())
        return
    years = list(range(args.from_year, args.to_year + 1))
    if years != list(range(2021, 2027)) and not args.max_issues:
        raise ValueError("A release build must cover the complete configured 2021-2026 window")
    window_issues = [issue for year in years for issue in discover_issues(year)]
    baseline_issues = [] if args.max_issues else discover_baseline_issues()
    issues = window_issues + baseline_issues
    if args.max_issues:
        issues = issues[:args.max_issues]
    print(json.dumps({"stage": "discovered", "issues": len(issues), "windowIssues": len(window_issues),
                      "baselineIssues": len(baseline_issues), "years": years}), flush=True)

    cache_dir = Path(args.cache_dir).resolve()
    downloads: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=args.download_workers) as executor:
        futures = {executor.submit(download_issue, issue, cache_dir): issue for issue in issues}
        for count, future in enumerate(as_completed(futures), 1):
            downloads.append(future.result())
            if count % 5 == 0 or count == len(issues):
                print(json.dumps({"stage": "download", "completed": count, "total": len(issues)}), flush=True)
    downloads.sort(key=lambda item: (item["year"], item["issue"]))

    # Process identical PDFs once and carry duplicate metadata separately.
    canonical: dict[str, dict[str, Any]] = {}
    duplicate_of: dict[str, str] = {}
    for meta in downloads:
        if meta["sha256"] in canonical:
            duplicate_of[meta["id"]] = canonical[meta["sha256"]]["id"]
        else:
            canonical[meta["sha256"]] = meta
    results: list[dict[str, Any]] = []
    inputs = list(canonical.values())
    with ProcessPoolExecutor(max_workers=args.extract_workers) as executor:
        futures = {executor.submit(extract_issue, meta): meta for meta in inputs}
        for count, future in enumerate(as_completed(futures), 1):
            result = future.result()
            results.append(result)
            source = result["source"]
            print(json.dumps({"stage": "extract", "completed": count, "total": len(inputs),
                              "sourceId": source["id"], "headers": source["moduleHeaderCount"],
                              "blocks": source["moduleBlockCount"], "records": source["extractedModuleCount"],
                              "gaps": source["headerExtractionGapCount"]}), flush=True)
    results.sort(key=lambda item: (item["source"]["year"], item["source"]["issue"]))
    by_id = {result["source"]["id"]: result for result in results}
    for duplicate_id, canonical_id in duplicate_of.items():
        meta = next(item for item in downloads if item["id"] == duplicate_id)
        original = by_id[canonical_id]["source"]
        results.append({
            "source": {**{key: value for key, value in meta.items() if key != "cacheFile"},
                       **{key: original[key] for key in ["pageCount", "moduleHeaderCount", "moduleBlockCount", "extractedModuleCount", "headerExtractionGapCount", "programmeIds"]},
                       "duplicateOf": canonical_id},
            "programmes": [], "modules": [], "gaps": [],
        })
    results.sort(key=lambda item: (item["source"]["year"], item["source"]["issue"]))

    index, shards, gaps = merge_results(results)
    if args.max_issues:
        index["years"] = sorted({source["year"] for source in index["sources"]})
        index["coverage"]["basis"] = f"TEST RUN limited to {args.max_issues} issue(s)."
        for annual in index["coverage"]["years"]:
            annual["status"] = "PARTIAL_TEST_RUN"
    else:
        validate_output(index, shards)

    output_root = Path(args.output_root).resolve()
    shard_dir = output_root / "shards"
    if shard_dir.exists():
        shutil.rmtree(shard_dir)
    shard_dir.mkdir(parents=True, exist_ok=True)
    shard_entries = []
    for shard_id, shard in sorted(shards.items()):
        filename = f"shards/{shard_id}.json"
        write_json(output_root / filename, shard)
        faculties = sorted({programme["faculty"] for programme in index["programmeList"] if programme["facultyId"] == shard_id})
        shard_entries.append({"id": shard_id, "name": " / ".join(faculties), "file": filename, "moduleCount": len(shard["modules"])})
    index["shards"] = shard_entries
    index["moduleCount"] = sum(entry["moduleCount"] for entry in shard_entries)
    all_modules = [module for shard in shards.values() for module in shard["modules"]]
    grade_counts = {mode: sum(module["gradeMode"] == mode for module in all_modules)
                    for mode in ["PASS_FAIL", "MIXED", "UNKNOWN"]}
    index["fieldCoverage"] = {
        "moduleRecords": len(all_modules),
        "gradeMode": grade_counts,
        "swsKnown": sum(module["sws"] is not None for module in all_modules),
        "swsUnknown": sum(module["sws"] is None for module in all_modules),
        "moduleVersionKnown": sum(module["moduleVersion"] is not None for module in all_modules),
        "moduleVersionNotPublishedInHeader": sum(module["moduleVersion"] is None for module in all_modules),
    }
    write_json(output_root / "index.json", index)
    if gaps:
        write_json(output_root / "extraction-gaps.json", {"schemaVersion": 1, "gaps": gaps})

    if not args.max_issues:
        write_json(ROOT / "public/data/historical-modules.json", {
            "schemaVersion": 1, "checkedAt": CHECKED_AT, "scope": "HISTORICAL_REFERENCE",
            "disclaimer": index["disclaimer"], "indexFile": "university-catalog/index.json",
            "modulesFiles": [entry["file"] for entry in shard_entries],
            "moduleCount": index["moduleCount"], "modules": [],
        })
        write_json(ROOT / "docs/regulations/history/university-catalog-sources.json", {
            "schemaVersion": 1, "checkedAt": CHECKED_AT,
            "retention": "Issue PDFs are retained below docs/regulations/history/pdf for audit, but excluded from installer payloads and normal source archives.",
            "centralIndex": central_index_metadata(),
            "yearPages": ([{"year": year, "url": ARCHIVE_YEAR_PAGES[year], "role": "BASELINE_DISCOVERY"}
                           for year in sorted(ARCHIVE_YEAR_PAGES)]
                          + [{"year": year, "url": YEAR_PAGES[year], "role": "COMPLETE_WINDOW"} for year in years]),
            "sources": [{**source, "file": f"pdf/{source['id']}.pdf"} for source in index["sources"]],
        })
    print(json.dumps({"stage": "complete", "sources": len(index["sources"]),
                      "programmes": len(index["programmeList"]), "shards": len(shard_entries),
                      "modules": index["moduleCount"],
                      "gaps": sum(source["headerExtractionGapCount"] for source in index["sources"])}), flush=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--from-year", type=int, default=2021)
    parser.add_argument("--to-year", type=int, default=2026)
    parser.add_argument("--cache-dir", default=str(ROOT / "docs/regulations/history/pdf"))
    parser.add_argument("--output-root", default=str(ROOT / "public/data/university-catalog"))
    parser.add_argument("--download-workers", type=int, default=4)
    parser.add_argument("--extract-workers", type=int, default=max(1, min(3, (os.cpu_count() or 2) - 1)))
    parser.add_argument("--max-issues", type=int, default=0, help="Test mode; never claims full coverage")
    parser.add_argument("--normalize-existing", action="store_true",
                        help="Normalize existing programme/faculty shards without re-reading PDFs")
    return parser.parse_args()


if __name__ == "__main__":
    build(parse_args())
