#!/usr/bin/env python3
"""Validate the generated Göttingen publication-history catalogue and evidence."""

from __future__ import annotations

from collections import Counter
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "public/data/university-catalog"
HISTORY = ROOT / "docs/regulations/history"
EXPECTED_WINDOW = {2021: 22, 2022: 13, 2023: 16, 2024: 20, 2025: 20, 2026: 14}
ALLOWED_GRADE_MODES = {"PASS_FAIL", "MIXED", "UNKNOWN"}
GRADE_STATUSES = {
    "PASS_FAIL": "EXPLICIT_UNGRADED",
    "MIXED": "MIXED_EXPLICIT_UNGRADED_COMPONENTS",
    "UNKNOWN": "UNCONFIRMED",
}
OFFERING_CONTAMINATION = re.compile(
    r"\b(?:Prüfung|Prüfungsanforderungen|Leistungsnachweis|Leistungsanforderungen|"
    r"Vorleistungen|Amtliche Mitteilungen|Examination|Assessment|Course:|Duration|"
    r"Admission requirements|Module responsible|Person responsible)\b|"
    r"\b(?:SWS|WLH)\b|\b\d+(?:[.,]\d+)?\s*C\b",
    re.I,
)


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def assert_official_url(url: str) -> None:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    assert parsed.scheme == "https" and (host == "uni-goettingen.de" or host.endswith(".uni-goettingen.de")), url


def main() -> None:
    index = load(CATALOG / "index.json")
    inventory = load(HISTORY / "university-catalog-sources.json")
    historical = load(ROOT / "public/data/historical-modules.json")
    assert index["schemaVersion"] == inventory["schemaVersion"] == historical["schemaVersion"] == 1
    assert index["years"] == list(EXPECTED_WINDOW)
    assert len(index["sources"]) == 157
    assert len([source for source in index["sources"] if source["year"] < 2021]) == 52
    assert Counter(source["year"] for source in index["sources"] if source["year"] >= 2021) == Counter(EXPECTED_WINDOW)
    assert sum(item["expectedIssues"] for item in index["coverage"]["years"]) == 105
    assert all(item["processedIssues"] == item["expectedIssues"] for item in index["coverage"]["years"])
    assert sum(source["headerExtractionGapCount"] for source in index["sources"]) == 0
    assert index["extractionGapsFile"] is None
    unavailable = index["coverage"]["baselines"]["unavailable"]
    assert unavailable == [{
        "year": 2012,
        "issue": 10,
        "publicationDate": "24.05.2012",
        "url": "https://www.uni-goettingen.de/de/358838.html",
        "status": "OFFICIAL_INDEX_ENTRY_BUT_SOURCE_UNAVAILABLE",
        "notes": "Official annual-archive alias returned HTTP 404 on 2026-11-07; not silently replaced.",
    }]

    inventory_sources = {source["id"]: source for source in inventory["sources"]}
    index_sources = {source["id"]: source for source in index["sources"]}
    assert inventory_sources.keys() == index_sources.keys()
    for source_id, source in inventory_sources.items():
        assert_official_url(source["url"])
        assert_official_url(source["resolvedUrl"])
        path = HISTORY / source["file"]
        assert path.is_file() and path.read_bytes()[:5] == b"%PDF-", path
        assert path.stat().st_size == source["sizeBytes"], path
        assert sha256(path) == source["sha256"], path
        for key in ["sha256", "sizeBytes", "pageCount", "moduleHeaderCount", "moduleBlockCount",
                    "extractedModuleCount", "headerExtractionGapCount"]:
            assert source[key] == index_sources[source_id][key], (source_id, key)

    central = inventory["centralIndex"]
    for key in ["url", "resolvedUrl"]:
        assert_official_url(central[key])
    assert sha256(HISTORY / central["file"]) == central["sha256"]
    assert sha256(HISTORY / central["extractedTextFile"]) == central["extractedTextSha256"]

    programmes = index["programmeList"]
    programme_ids = {programme["programmeId"] for programme in programmes}
    assert len(programme_ids) == len(programmes)
    assert max(map(len, programme_ids)) <= 160
    assert all("belegt werden" not in programme["faculty"].casefold() for programme in programmes)
    assert all("absolviert werden" not in programme["faculty"].casefold() for programme in programmes)
    assert all("federführ" not in programme["faculty"].casefold() for programme in programmes)
    unassigned = sum(programme["facultyId"] == "unassigned" for programme in programmes)
    assert unassigned == index["facultyAssignment"]["unassignedProgrammeCount"]
    programme_faculties = {programme["programmeId"]: programme["facultyId"] for programme in programmes}

    modules = []
    shard_files = []
    for shard in index["shards"]:
        path = CATALOG / shard["file"]
        shard_files.append(shard["file"])
        data = load(path)
        assert data["schemaVersion"] == 1
        assert len(data["modules"]) == shard["moduleCount"]
        for module in data["modules"]:
            assert module["programmeIds"] and set(module["programmeIds"]).issubset(programme_ids)
            assert {programme_faculties[item] for item in module["programmeIds"]} == {shard["id"]}
            assert isinstance(module["code"], str) and module["code"]
            assert isinstance(module["title"], str) and module["title"]
            assert isinstance(module["credits"], (int, float)) and module["credits"] >= 0
            assert module["sws"] is None or (isinstance(module["sws"], (int, float)) and module["sws"] >= 0)
            assert module["moduleVersion"] is None or isinstance(module["moduleVersion"], int)
            assert module["gradeMode"] in ALLOWED_GRADE_MODES
            assert module["gradeModeStatus"] == GRADE_STATUSES[module["gradeMode"]]
            if "offering" in module:
                assert not OFFERING_CONTAMINATION.search(module["offering"]), module["offering"]
            assert module["sourceRefs"]
            source_years = {index_sources[ref["sourceId"]]["year"] for ref in module["sourceRefs"]}
            assert set(module["years"]) == source_years
            modules.append(module)

    assert len(modules) == index["moduleCount"] == index["fieldCoverage"]["moduleRecords"]
    assert all(module["code"] != "M.Geo.143AnisotropieundStruktur" for module in modules)
    assert len({shard["id"] for shard in index["shards"]}) == len(index["shards"])
    assert sum(shard["moduleCount"] for shard in index["shards"]) == len(modules)
    fields = index["fieldCoverage"]
    assert fields["gradeMode"] == {mode: sum(module["gradeMode"] == mode for module in modules)
                                   for mode in ["PASS_FAIL", "MIXED", "UNKNOWN"]}
    assert fields["swsKnown"] == sum(module["sws"] is not None for module in modules)
    assert fields["swsUnknown"] == sum(module["sws"] is None for module in modules)
    assert fields["moduleVersionKnown"] == sum(module["moduleVersion"] is not None for module in modules)
    assert fields["moduleVersionNotPublishedInHeader"] == sum(module["moduleVersion"] is None for module in modules)
    assert historical["indexFile"] == "university-catalog/index.json"
    assert historical["modulesFiles"] == shard_files
    assert historical["moduleCount"] == len(modules) and historical["modules"] == []

    zero_credit = sorted((module["code"], module["moduleVersion"]) for module in modules if module["credits"] == 0)
    print(json.dumps({
        "status": "ok",
        "sources": len(index_sources),
        "pages": sum(source["pageCount"] for source in index["sources"]),
        "programmeContexts": len(programmes),
        "shards": len(index["shards"]),
        "modules": len(modules),
        "unassignedProgrammes": unassigned,
        "zeroCreditVersions": zero_credit,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
