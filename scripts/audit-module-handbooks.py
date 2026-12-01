#!/usr/bin/env python3
"""Read the downloaded university handbooks and report machine-verifiable facts.

Requires pypdf==7.0.0. Does not write or silently modify programme data.
"""
import hashlib
import json
import re
from pathlib import Path
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
HEADER = re.compile(r"(?m)^Modul\s+(\S+)\s+-\s+Version\s+(\d+)\s*$")
FACTS = re.compile(r"(?m)^\s*(\d+)\s*C\s*\n\s*(\d+)\s*SWS\s*$")
BOOKS = {
    "BWL-Goettingen-Option-A-B.studiengang": "economics/bwl-modulverzeichnis-neu-2026.pdf",
    "WINF-Goettingen-Option-A-B.studiengang": "economics/winf-modulverzeichnis-neu-2026.pdf",
    "Wirtschaftspaedagogik-Goettingen-BA.studiengang": "economics/wipaed-modulverzeichnis-neu-2026.pdf",
    "VWL-Goettingen-BSc-2026.studiengang": "economics/vwl-modulverzeichnis-neu-2026.pdf",
    "Sustainable-Development-Studies-Goettingen-BA.studiengang": "economics/sds-modulverzeichnis-neu-2026.pdf",
    "Moderne-Sinologie-Goettingen-BA.studiengang": "subjects/moderne-sinologie-modulverzeichnis-am-ii-19-2024.pdf",
    "2FBA-Chinesisch-als-Fremdsprache-Goettingen.studiengang": "subjects/caf-2fba-modulverzeichnis-am-ii-18-2024.pdf",
    "2FBA-Ostasienwissenschaft-ModChina-Goettingen.studiengang": "subjects/modernes-china-2fba-modulverzeichnis-am-ii-18-2024.pdf",
    "2FBA-Erdkunde-Goettingen.studiengang": "subjects/erdkunde-lehramt-modulverzeichnis-am-ii-13-2025.pdf",
    "2FBA-Sport-Sportwissenschaften-Goettingen.studiengang": "subjects/sport-2fba-modulverzeichnis-am-ii-13-2025.pdf",
    "2FBA-Volkswirtschaftslehre-Goettingen.studiengang": "subjects/vwl-2fba-modulverzeichnis-am-ii-16-2025.pdf",
    "2FBA-Profil-Lehramt-Goettingen.studiengang": "subjects/2fba-lehramt-professionalisierung-modulverzeichnis-am-ii-13-2025.pdf",
}

def book_records(relative):
    path = ROOT / "docs/regulations" / relative
    reader = PdfReader(path)
    records = {}
    pages = [page.extract_text() or "" for page in reader.pages]
    for index, text in enumerate(pages):
        header = HEADER.search(text)
        if not header:
            continue
        facts = FACTS.search(text)
        prefix = re.split(r"Lernziele/Kompetenzen:|Arbeitsaufwand:", text, maxsplit=1)[0]
        credit = re.search(r"(?m)^\s*(\d+)\s*C\b", prefix)
        sws = re.search(r"(?m)^\s*(\d+)\s*SWS\b", prefix)
        if not facts and not credit:
            continue
        code, version = header.group(1), int(header.group(2))
        record = {"code":code,"credits":int(facts.group(1)) if facts else int(credit.group(1)),"sws":int(facts.group(2)) if facts else int(sws.group(1)) if sws else 0,"version":version,"page":index+1}
        name = re.search(r"Modul\s+" + re.escape(code) + r":\s*(.*?)\nEnglish title:", text, re.S)
        if name:
            record["name"] = re.sub(r"\s+", " ", name.group(1)).strip()
        content = text
        if index+1 < len(pages) and not HEADER.search(pages[index+1]):
            content += "\n" + pages[index+1]
        offering = re.search(r"Angebotshäufigkeit:\s*([^\n]+)", content)
        if offering and not offering.group(1).startswith("Dauer:"):
            record["offered"] = offering.group(1).strip()
        key = code.upper()
        if key not in records or version > records[key]["version"]:
            records[key] = record
    return {"file":relative,"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"pageCount":len(reader.pages),"modules":records}

books = {name:book_records(name) for name in dict.fromkeys(BOOKS.values())}
programmes = []
for filename, relative in BOOKS.items():
    raw = (ROOT / "public/data/programs" / filename).read_text()
    if raw.lstrip().startswith("{"):
        data = json.loads(raw)
        modules = data["modules"]
    else:
        modules = []
        in_modules = False
        for line in raw.splitlines():
            if line.lower().startswith("code;"):
                in_modules = True
                continue
            if not in_modules or not line.strip() or line.startswith("#"):
                continue
            row = line.split(";")
            if len(row) >= 10:
                modules.append({"code":row[0],"credits":int(row[2]),"sws":int(row[3]),"edition":row[9]})
    records = books[relative]["modules"]
    matched, mismatches, unverified = 0, [], []
    for module in modules:
        official = records.get(module["code"].upper())
        if official:
            matched += 1
            differing = {key:{"local":module.get(key),"official":official[key]} for key in ["credits","sws"] if module.get(key,0) != official[key]}
            if differing:
                mismatches.append({"code":module["code"],"differences":differing,"page":official["page"],"edition":module.get("edition")})
        else:
            unverified.append(module["code"])
    programmes.append({"programmeFile":filename,"handbook":relative,"localModules":len(modules),"matchedModules":matched,"mismatches":mismatches,"notInThisHandbook":unverified})

print(json.dumps({"checkedAt":"2026-11-06","method":"Module header + own facts block; latest module version within each exact handbook. No inference of admission, prerequisites, exam attempts or full grade mode from mixed sub-exams.","books":books,"programmes":programmes}, ensure_ascii=False))
