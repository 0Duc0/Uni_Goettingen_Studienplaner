#!/usr/bin/env python3
"""Derive reviewed code lists from exact published PStO sections; stdout JSON."""
import json
import re
from pathlib import Path
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
def text(file):
    return re.sub(r"\s+", " ", " ".join(page.extract_text() or "" for page in PdfReader(ROOT / "docs/regulations" / file).pages).replace("\xad", "")).strip()
def cut(value, start, end=None):
    begin = value.index(start)
    return value[begin:value.index(end, begin+len(start))] if end else value[begin:]
def codes(value):
    return list(dict.fromkeys(code.rstrip(".,:;") for code in re.findall(r"(?:B\.|M\.|SK\.|SQ\.|S\.RW\.)[\wÄÖÜäöü().-]+", value) if not code.endswith("-")))
def code_selectors(allowed):
    return ["code:" + code for code in dict.fromkeys(allowed)]

def elective_selectors(block, economic_prefixes, extra_codes=()):
    listed_modules = [code for code in codes(block) if re.search(r"\.\d", code)]
    return ["prefix:B.WIWI-" + prefix + "." for prefix in economic_prefixes] + code_selectors([*listed_modules, *extra_codes]) + ["prefix:SK.", "prefix:SQ."]

def area(id, name, minimum, maximum, allowed, required=False, count=None):
    result = {"id":id,"name":name,"minCredits":minimum,"maxCredits":maximum,"selectors":[("prefix:" if code in ["SK.FS.ES","SK.FS.FR","SK.FS.PT"] else "code:")+code for code in allowed if code != "B.1.1"]}
    if required: result["requiredGroups"] = [[code] for code in allowed]
    if count: result["moduleCountRules"] = [{"codes":allowed,"minCount":count}]
    return result

result = {}
new = text("economics/sds-neue-psto-2026.pdf")
old = text("economics/sds-uebergangsordnung-2026.pdf")
focuses = []
labels = [("entwicklungs-oekonomik","Entwicklungsökonomik"),("globalisierung","Globalisierung"),("nachhaltigkeit","Nachhaltigkeit"),("regionalstudien","Regionalstudien")]
new_markers = ["a. Schwerpunkt Entwicklungsökonomik", "b. Schwerpunkt Globalisierung", "c. Schwerpunkt Nachhaltigkeit", "d. Schwerpunkt Regionalstudien", "7. Wahlbereich"]
old_markers = ["a. Schwerpunktbereich „Entwicklungsökonomik“", "b. Schwerpunktbereich „Globalisierung“", "c. Schwerpunktbereich „Nachhaltigkeit“", "d. Schwerpunktbereich „Regionalstudien“", "3. Wahlbereich"]
for index, (id, label) in enumerate(labels):
    by_variant = {}
    for variant, document, markers in [("OPTION_A_UEBERGANG",old,old_markers),("OPTION_B_NEU",new,new_markers)]:
        block = cut(document, markers[index], markers[index+1])
        maximum = 54 if variant == "OPTION_A_UEBERGANG" else 48
        if index < 3:
            allowed = [code for code in codes(block) if code != "B.WIWI-SDS.0005"]
            mandatory = ["B.WIWI-VWL.0006","B.WIWI-VWL.0007"] if index == 0 else ["B.WIWI-VWL.0005","B.WIWI-VWL.0007"] if index == 1 else ["B.WIWI-VWL.0065", "B.WIWI-SDS.0014"] if variant == "OPTION_A_UEBERGANG" else ["B.Agr.0430","B.WIWI-VWL.0065"]
            assert all(code in allowed for code in mandatory), (label,variant,mandatory)
            value = area("focus-"+id, "Schwerpunkt "+label,48,maximum,allowed)
            value["requiredGroups"] = [[code] for code in mandatory]
            by_variant[variant] = [value]
        else:
            language_at = block.index("db.")
            theme = [code for code in codes(block[:language_at]) if code != "B.WIWI-SDS.0005"]
            languages = codes(block[language_at:])
            by_variant[variant] = [area("regional-themes", "Regionalstudien · thematische Module",36,maximum-12,theme),area("regional-languages", "Regionalstudien · Sprachmodule",12,maximum-36,languages)]
    focuses.append({"id":id,"name":label,"replacesAreas":["Schwerpunkt","Sustainable Development Studies / Schwerpunkt"],"areas":by_variant["OPTION_B_NEU"],"areasByVariant":by_variant,"creditPoolsByVariant":{variant:[{"id":"sds-focus","name":"Gewählter SDS-Schwerpunkt","areaIds":[item["id"] for item in areas],"minCredits":48,"maxCredits":54 if variant=="OPTION_A_UEBERGANG" else 48}] for variant,areas in by_variant.items()}})

result["goe-ba-sustainable-development-studies"] = {"focuses":focuses,"profileRules":{
 "OPTION_A_UEBERGANG":{
  "Orientierungsphase":{"requiredGroups":[["B.Eth.311B"],["B.WIWI-OPH.0002","B.WIWI-QMW.0015","B.WIWI-SDS.0013"],["B.WIWI-OPH.0006","B.WIWI-QMW.0016"],["B.WIWI-OPH.0007","B.WIWI-VWL.0113"],["B.WIWI-OPH.0008","B.WIWI-VWL.0114"],["B.WIWI-SDS.0001"],["B.WIWI-SDS.0002"],["B.WIWI-VWL.0002"],["SK.FS.EN-FSD-B2-2"],["SK.FS.EN-FSD-C1-1"]]},
  "Vertiefungsbereich":{"requiredGroups":[[code] for code in ["B.Eth.312A(SDS)","B.WIWI-SDS.0003","B.WIWI-SDS.0004","B.WIWI-SDS.0012","B.WIWI-VWL.0001","B.WIWI-VWL.0041"]]}},
 "OPTION_B_NEU":{name:{"requiredGroups":[[code] for code in allowed]} for name,allowed in {
  "Sustainable Development Studies":["B.WIWI-SDS.0001","B.WIWI-SDS.0002","B.WIWI-SDS.0003","B.WIWI-SDS.0012","B.WIWI-SDS.0014","B.WIWI-VWL.0041"],
  "Volkswirtschaftslehre":["B.WIWI-VWL.0001","B.WIWI-VWL.0002","B.WIWI-VWL.0113","B.WIWI-VWL.0114"],
  "Ethnologie":["B.Eth.311B","B.Eth.312A(SDS)"],
  "Methoden":["B.WIWI-QMW.0016","B.WIWI-SDS.0004","B.WIWI-SDS.0013"],
  "Englisch":["SK.FS.EN-FSD-B2-2","SK.FS.EN-FSD-C1-1"]}.items()}}
}

bwl = text("economics/bwl-neue-psto-2026.pdf")
seminars = codes(cut(bwl,"Folgende als Seminare ausgewiesenen Module", "Die Zugangsvoraussetzung für alle ausgewiesenen Seminare"))
assert "B.WIWI-WIN.0027" in seminars and len(seminars)>=18
result["bsc-betriebswirtschaftslehre-goettingen"] = {"profileRules":{"OPTION_B_NEU":{
 "Interdisziplinäre Grundlagen":{"selectors":code_selectors(["B.WIWI-ECON.0005","B.WIWI-ECON.0007","B.WIWI-VWL.0113","B.WIWI-VWL.0114"]),"moduleCountRules":[{"codes":["B.WIWI-ECON.0007","B.WIWI-VWL.0113","B.WIWI-VWL.0114"],"minCount":2,"maxCount":2}]},
 "Betriebswirtschaftliche Spezialisierung":{"requiredGroups":[["B.WIWI-ECON.0003"],seminars]}
}}}

vwl = text("subjects/vwl-2fba-psto-am-i-35-2025.pdf")
core = area("core","Pflichtmodule",24,24,["B.WIWI-OPH.0007","B.WIWI-OPH.0008","B.WIWI-VWL.0001","B.WIWI-VWL.0002"],True)
applied = cut(vwl,"ba. Schwerpunkt I:","bb. Schwerpunkt II:")
statistics = cut(vwl,"bb. Schwerpunkt II:","bc. Schwerpunkt III:")
general = cut(vwl,"bc. Schwerpunkt III:","2. Studienangebot")
seminars = codes(cut(applied,"iii. Seminare"))
statistic_codes = codes(cut(statistics,"i. Statistik", "ii. Quantitative fachspezifische"))
statistic_optional = codes(cut(statistics,"ii. Quantitative fachspezifische", "iii. Quantitative Seminare"))
statistic_seminars = codes(cut(statistics,"iii. Quantitative Seminare"))
quant = area("quant","Quantitative Grundlage (genau ein Modul)",6,8,["B.WIWI-OPH.0002","B.WIWI-OPH.0006","B.WIWI-VWL.0007"])
quant["moduleCountRules"] = [{"codes":["B.WIWI-OPH.0002","B.WIWI-OPH.0006","B.WIWI-VWL.0007"],"minCount":1,"maxCount":1}]
subject_module = area("specialist","Fachspezifische Module",0,30,["B.WIWI-OPH.0010"])
subject_module["selectors"] += ["prefix:B.WIWI-VWL.","prefix:B.WIWI-QMW."]
all_module = area("specialist","Fachspezifische Module",0,36,["B.WIWI-OPH.0002","B.WIWI-OPH.0006","B.WIWI-OPH.0010"])
all_module["selectors"] += ["prefix:B.WIWI-VWL.","prefix:B.WIWI-QMW."]
result["goe-2fba-vwl"] = {"areas":[core],"programProfiles":None,"focuses":[
 {"id":"angewandte-oekonomik","name":"Angewandte Ökonomik","areas":[quant,subject_module,area("seminars","Seminare",6,36,seminars)]},
 {"id":"angewandte-statistik","name":"Angewandte Statistik","incompatibleSubjects":["goe-2fba-angewandte-statistik"],"areas":[area("statistics","Statistische Module",24,32,statistic_codes),area("quant-specialist","Quantitative Fachmodule",0,12,statistic_optional),area("seminars","Quantitative Seminare",6,18,statistic_seminars)]},
 {"id":"allgemeine-vwl","name":"Allgemeine Volkswirtschaftslehre","areas":[all_module,area("seminars","Seminare",6,42,codes(cut(general,"ii. Seminare")))]}
],"regulationNotes":["Verwendet wird die amtlich veröffentlichte Fachordnung AM I 35/2025 mit Modulverzeichnis AM II 16/2025. Die auf der Fachseite angekündigten Änderungen für WiSe 2026/27 sind kein Ersatz für eine amtlich veröffentlichte Fassung. Es erfolgt keine anteilige Modulberücksichtigung im Kerncurriculum."]}

china = text("subjects/modernes-china-2fba-psto-am-i-37-2024.pdf")
plain = cut(china,"i. Wahlpflichtmodule Bereich Modernes China ohne Fokus", "ii. Wahlpflichtmodule Vertiefungsbereich")
choice = codes(cut(plain,"b. Wahlpflichtmodule B"))
result["goe-2fba-modernes-china"] = {"plainChinaChoiceCodes":choice}

# Lists are kept attached to their exact published section and profile.
bwl_old = text("economics/bwl-uebergangsordnung-2026.pdf")
old_seminars = codes(cut(bwl_old,"Folgende als Seminare ausgewiesenen Module", "3. Volkswirtschaftliche Vertiefung"))
business_specialisation = ["prefix:B.WIWI-BWL.", *code_selectors(["B.WIWI-WIN.0027", "B.WIWI-WIN.0028", "B.WIWI-WIN.0033", "B.WIWI-WIN.0040"])]
economics_electives = ["BWL", "VWL", "QMW", "WIN", "WIP", "WB"]
result["bsc-betriebswirtschaftslehre-goettingen"]["profileRules"]["OPTION_A_UEBERGANG"] = {
 "Betriebswirtschaftliche Vertiefung":{"selectors":["code-title:B.WIWI-BWL.0001|Unternehmenssteuern I", *code_selectors(["B.WIWI-BWL.0002", "B.WIWI-BWL.0003", "B.WIWI-BWL.0004", "B.WIWI-BWL.0005"])]},
 "Betriebswirtschaftliche Spezialisierung":{"minCredits":30,"requiredGroups":[old_seminars],"selectors":business_specialisation},
 "Volkswirtschaftliche Vertiefung":{"selectors":["prefix:B.WIWI-VWL."]},
 "Wahlbereich":{"selectors":elective_selectors(cut(bwl_old,"4. Wahlbereich (0 bis 42 C)","c. Fremdsprachen"), economics_electives)},
}
quant = [code for code in codes(cut(bwl,"3. Quantitative Grundlagen", "4. Interdisziplinäre Grundlagen")) if code != "B.WIWI-QMW"]
result["bsc-betriebswirtschaftslehre-goettingen"]["profileRules"]["OPTION_B_NEU"]["Quantitative Grundlagen"] = {"selectors":["code:"+code for code in quant],"moduleCountRules":[{"codes":[code for code in quant if code not in ["B.WIWI-QMW.0015","B.WIWI-QMW.0016"]],"minCount":1,"maxCount":1}]}
bwl_current = result["bsc-betriebswirtschaftslehre-goettingen"]["profileRules"]["OPTION_B_NEU"]
new_specialisation = [*business_specialisation, "code:B.WIWI-ECON.0009"]
bwl_current["Betriebswirtschaftliche Praxis"] = {"selectors":[*new_specialisation, *code_selectors(["B.WIWI-ECON.0002", "B.WIWI-ECON.0006", "B.WIWI-WB.1000"])]}
bwl_current["Betriebswirtschaftliche Spezialisierung"]["selectors"] = [*new_specialisation, "code:B.WIWI-ECON.0003"]
bwl_current["Wahlbereich"] = {"selectors":elective_selectors(cut(bwl,"8. Wahlbereich (18 C)","c. Fremdsprachen"), economics_electives, ["B.WIWI-ECON.0009"])}

winf_old = text("economics/winf-uebergangsordnung-2026.pdf")
winf_new = text("economics/winf-neue-psto-2026.pdf")
def coverage(document, markers, minimum_groups, minimum_credits):
    groups = [{"name":start.split("Schwerpunkt")[-1].strip(": "),"codes":codes(cut(document,start,markers[index+1]))} for index,start in enumerate(markers[:-1])]
    assert all(group["codes"] for group in groups)
    return {"groups":groups,"minGroups":minimum_groups,"minCredits":minimum_credits}
win_coverage = coverage(winf_old,["ba. Schwerpunkt:","bb. Schwerpunkt:","bc. Schwerpunkt:","bd. Schwerpunkt:","2. Vertiefung"],3,18)
inf_coverage = coverage(winf_old,["da. Schwerpunkt Praktische", "db. Schwerpunkt Theoretische", "dc. Schwerpunkt Technische", "3. Betriebswirtschaftslehre"],2,10)
for group, name in zip(win_coverage["groups"], ["Integrierte Informationsverarbeitung", "Daten, Informationen, Wissen", "Informations- und Kommunikationstechnologie", "Standardsoftware, Referenzmodelle, Systementwicklung"]): group["name"] = name
for group, name in zip(inf_coverage["groups"], ["Praktische Informatik", "Theoretische Informatik", "Technische Informatik"]): group["name"] = name
winf_old_business = codes(cut(winf_old,"3. Betriebswirtschaftslehre (18 C)", "4. Freier Wahlbereich"))
winf_old_informatics = list(dict.fromkeys(["B.Inf.1102","B.Inf.1802","B.WIWI-WIN.0003","B.WIWI-WIN.0005","B.WIWI-WIN.0023"]+[c for group in inf_coverage["groups"] for c in group["codes"]]))
winf_old_electives = cut(winf_old, "4. Freier Wahlbereich (0 – 20 C)", "e. Wahlbereich Fremdsprachen").replace("B.Inf 1803", "B.Inf.1803").replace("B.Inf 1804", "B.Inf.1804")
result["bsc-wirtschaftsinformatik-goettingen"] = {"profileRules":{
 "OPTION_A_UEBERGANG":{
  "Vertiefung Wirtschaftsinformatik":{"coverageRules":[win_coverage],"selectors":["code:"+code for code in list(dict.fromkeys(["B.WIWI-WIN.0001","B.WIWI-WIN.0002","B.WIWI-WIN.0027"]+[c for group in win_coverage["groups"] for c in group["codes"]]))]},
  "Vertiefung Informatik":{"requiredGroups":[["B.Inf.1102"],["B.Inf.1802","B.WIWI-WIN.0003"],["B.WIWI-WIN.0005","B.WIWI-WIN.0023"]],"moduleCountRules":[{"codes":["B.WIWI-WIN.0005","B.WIWI-WIN.0023"],"minCount":1,"maxCount":1},{"codes":["B.Inf.1802","B.WIWI-WIN.0003"],"minCount":1,"maxCount":1}],"coverageRules":[inf_coverage],"selectors":code_selectors(winf_old_informatics)},
  "Betriebswirtschaftslehre":{"selectors":code_selectors(winf_old_business),"moduleCountRules":[{"codes":winf_old_business,"minCount":3,"maxCount":3}]},
  "Freier Wahlbereich":{"selectors":elective_selectors(winf_old_electives,["WIN", "BWL", "QMW", "WB"],winf_old_informatics)},
 },
 "OPTION_B_NEU":{
  "Interdisziplinäre Grundlagen":{"selectors":code_selectors(["B.WIWI-ECON.0005", "B.WIWI-ECON.0007", "B.WIWI-VWL.0113"]),"moduleCountRules":[{"codes":["B.WIWI-ECON.0007", "B.WIWI-VWL.0113"],"minCount":1,"maxCount":1}]},
  "Praktische Anwendung":{"selectors":["code:B.WIWI-ECON.0006","code:B.Inf.1802","code:B.WIWI-WIN.0003","code:B.WIWI-WB.1000","code:B.WIWI-ECON.0009","prefix:B.WIWI-WIN."]},
  "Spezialisierung Wirtschaftsinformatik":{"selectors":["prefix:B.WIWI-WIN."]},
  "Spezialisierung Informatik":{"selectors":["code:"+code for code in codes(cut(winf_new,"b. Informatik (max. 54 C)","c. Betriebswirtschaftslehre (max. 54 C)"))]},
  "Spezialisierung Betriebswirtschaftslehre":{"selectors":["prefix:B.WIWI-BWL.","code:B.WIWI-ECON.0009"]},
  "Wahlbereich":{"selectors":elective_selectors(cut(winf_new,"9. Wahlbereich (0 – 12 C)","e. Fremdsprachen"), economics_electives, ["B.WIWI-ECON.0009"])},
 }
}}
print(json.dumps(result,ensure_ascii=False))
