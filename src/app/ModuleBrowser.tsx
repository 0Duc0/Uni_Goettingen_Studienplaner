import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import type { CourseModule, ProgrammeV3, StudyPlan } from "../domain/models";
import { createPlannedModuleMatcher } from "../domain/duplicates";
import { latestCatalogueYear, normalizeLibraryText, type LibrarySort } from "../domain/module-library";
import { groupedLibrary, preferProgrammeAssignments, prepareLibrary } from "../services/library-cache";
import { adaptUniversityModules, getCachedUniversityIndex, getCachedUniversityModules, loadUniversityIndex, loadUniversityModules, loadUniversityProgrammeModules, programmeCatalogueHistory, type UniversityCatalogueIndex } from "../services/university-catalog";
import { Button, EmptyState, IconButton, StatusBadge } from "../ui";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, InfoIcon, PlusIcon, SearchIcon } from "../ui/icons";
import { OfficialSourceLink } from "../ui/OfficialSourceLink";
import "./module-browser.css";

export interface ModuleBrowserProps {
  readonly modules: readonly CourseModule[];
  readonly customModules?: readonly CourseModule[];
  readonly plan?: StudyPlan;
  readonly programme?: ProgrammeV3 | null;
  readonly initialAreaId?: string;
  readonly initialScope?: "PROGRAMME" | "UNIVERSITY" | "CUSTOM";
  readonly onAddModule: (module: CourseModule) => void;
  readonly onDeleteCustom?: (id: string) => void;
}

type Scope = "PROGRAMME" | "UNIVERSITY" | "CUSTOM";
type CatalogueLoadState =
  | { readonly phase: "IDLE" | "READY" }
  | { readonly phase: "LOADING"; readonly loaded: number; readonly total: number }
  | { readonly phase: "ERROR"; readonly message: string };
export function ModuleBrowser({ modules, customModules = [], plan, programme, initialAreaId, initialScope = "PROGRAMME", onAddModule, onDeleteCustom }: ModuleBrowserProps) {
  const [scope, setScope] = useState<Scope>(initialScope);
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("ALL");
  const [areaId, setAreaId] = useState(initialAreaId ?? "ALL");
  const [credits, setCredits] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [faculty, setFaculty] = useState("ALL");
  const [sort, setSort] = useState<LibrarySort>("CODE");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [university, setUniversity] = useState<readonly CourseModule[]>(() => getCachedUniversityModules() ?? []);
  const [programmeHistory, setProgrammeHistory] = useState<readonly CourseModule[]>([]);
  const [index, setIndex] = useState<UniversityCatalogueIndex | null>(() => getCachedUniversityIndex());
  const [catalogueState, setCatalogueState] = useState<CatalogueLoadState>(() => getCachedUniversityModules() ? { phase: "READY" } : { phase: "IDLE" });
  const [programmeHistoryState, setProgrammeHistoryState] = useState<"IDLE" | "LOADING" | "ERROR">("IDLE");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [, startTransition] = useTransition();
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLElement>(null);
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const deferredQuery = useDeferredValue(query);
  const isPlanned = useMemo(() => {
    const matchesPlanned = createPlannedModuleMatcher(plan?.semesters ?? [], programme);
    const cache = new WeakMap<CourseModule, boolean>();
    return (module: CourseModule) => {
      const cached = cache.get(module);
      if (cached !== undefined) return cached;
      const planned = matchesPlanned(module);
      cache.set(module, planned);
      return planned;
    };
  }, [plan?.semesters, programme]);
  useEffect(() => { setAreaId(initialAreaId ?? "ALL"); }, [initialAreaId]);
  useEffect(() => { setScope(initialScope); }, [initialScope]);
  useEffect(() => {
    if (scope !== "PROGRAMME") return;
    let active = true;
    setProgrammeHistory((current) => current.length ? [] : current);
    setProgrammeHistoryState("LOADING");
    void loadUniversityIndex().then((value) => {
      if (!active) return [];
      setIndex(value);
      return loadUniversityProgrammeModules(modules, programme?.name);
    }).then((value) => {
      if (!active) return;
      startTransition(() => setProgrammeHistory(value));
      setProgrammeHistoryState("IDLE");
    }).catch(() => {
      if (active) setProgrammeHistoryState("ERROR");
    });
    return () => { active = false; };
  }, [scope, modules, programme?.name, startTransition, loadAttempt]);
  useEffect(() => {
    if (scope !== "UNIVERSITY") return;
    const cached = getCachedUniversityModules();
    if (cached) {
      setUniversity(cached);
      setCatalogueState({ phase: "READY" });
      return;
    }
    let active = true;
    setCatalogueState({ phase: "LOADING", loaded: 0, total: index?.shards.length ?? 0 });
    void loadUniversityIndex().then((value) => {
      if (!active) return null;
      setIndex(value);
      return loadUniversityModules((loaded, total) => {
        if (active) setCatalogueState({ phase: "LOADING", loaded, total });
      });
    }).then((value) => {
      if (!active || !value) return;
      startTransition(() => {
        setUniversity(value);
        setCatalogueState({ phase: "READY" });
      });
    }).catch((reason) => {
      if (active) setCatalogueState({ phase: "ERROR", message: reason instanceof Error ? reason.message : String(reason) });
    });
    return () => { active = false; };
  }, [scope, startTransition, loadAttempt]);
  const adaptedProgrammeHistory = useMemo(() => adaptUniversityModules(programmeHistory, modules), [programmeHistory, modules]);
  const programmeModules = useMemo(() => [...modules, ...programmeCatalogueHistory(adaptedProgrammeHistory, modules, programme?.name)], [adaptedProgrammeHistory, modules, programme?.name]);
  const universityInput = university.length ? university : programmeHistory;
  const universeForPlan = useMemo(() => scope === "UNIVERSITY" ? adaptUniversityModules(universityInput, modules) : [], [scope, universityInput, modules]);
  const source = scope === "CUSTOM" ? customModules : scope === "UNIVERSITY" ? universeForPlan : programmeModules;
  const prepared = useMemo(() => prepareLibrary(source), [source]);
  const searchIndex = prepared.searchText;
  const queryParts = useMemo(() => normalizeLibraryText(deferredQuery).split(/\s+/).filter(Boolean), [deferredQuery]);
  const hasFilters = queryParts.length > 0 || year !== "ALL" || credits !== "ALL" || faculty !== "ALL" || (scope === "PROGRAMME" && areaId !== "ALL") || status !== "ALL";
  const matching = useMemo(() => !hasFilters ? source : source.filter((module) => queryParts.every((part) => searchIndex.get(module.id)?.includes(part))
    && (year === "ALL" || module.catalogueYears?.includes(Number(year)))
    && (credits === "ALL" || module.credits === Number(credits))
    && (faculty === "ALL" || module.faculty === faculty)
    && (scope !== "PROGRAMME" || areaId === "ALL" || module.eligibleAreaIds.includes(areaId) || module.defaultAreaId === areaId)
    && (status !== "UNPLANNED" || !isPlanned(module))
    && (status !== "REVIEW" || module.requiresRecognition || module.catalogueStatus === "UNVERIFIED" || module.edition === "CUSTOM")), [hasFilters, source, scope, queryParts, searchIndex, year, credits, areaId, faculty, status, isPlanned]);
  const groupedFamilies = useMemo(() => groupedLibrary(matching, sort), [matching, sort]);
  const families = useMemo(() => scope === "PROGRAMME" ? preferProgrammeAssignments(groupedFamilies) : groupedFamilies, [groupedFamilies, scope]);
  const selectedFamily = useMemo(() => families.find((family) => family.versions.some((module) => module.id === selectedId)), [families, selectedId]);
  const selected = useMemo(() => selectedFamily?.versions.find((module) => module.id === selectedId) ?? null, [selectedFamily, selectedId]);
  const hasSelection = Boolean(selected);
  useEffect(() => { if (hasSelection) detailsRef.current?.focus(); }, [hasSelection]);
  const openDetails = (button: HTMLButtonElement, moduleId: string) => {
    detailsTrigger.current = button;
    setSelectedId(moduleId);
    detailsRef.current?.focus();
  };
  const closeDetails = () => {
    setSelectedId(null);
    const trigger = detailsTrigger.current;
    if (trigger?.isConnected) trigger.focus();
    else searchRef.current?.focus();
  };
  const years = prepared.years;
  const faculties = prepared.faculties;
  const creditOptions = prepared.credits;
  const pageCount = Math.max(1, Math.ceil(families.length / 50));
  const safePage = Math.min(page, pageCount - 1);
  const visible = families.slice(safePage * 50, safePage * 50 + 50);
  useEffect(() => { setPage(0); if (tableRef.current) tableRef.current.scrollTop = 0; }, [scope, query, year, credits, areaId, faculty, status, sort]);
  const labelForArea = (module: CourseModule) => programme?.areas.find((area) => area.id === module.defaultAreaId)?.name ?? module.faculty ?? module.category;
  const changeScope = (value: Scope) => { setScope(value); setSelectedId(null); setYear("ALL"); setCredits("ALL"); setAreaId("ALL"); setFaculty("ALL"); };
  const versionCount = useMemo(() => families.reduce((count, family) => count + family.versions.length, 0), [families]);
  const universityLoading = scope === "UNIVERSITY" && catalogueState.phase === "LOADING";
  const universityError = scope === "UNIVERSITY" && catalogueState.phase === "ERROR" ? catalogueState.message || "Der Katalog konnte nicht geladen werden." : "";
  const historyError = scope === "PROGRAMME" && programmeHistoryState === "ERROR";
  const loadFailed = Boolean(universityError || historyError);
  const loadProgress = catalogueState.phase === "LOADING" && catalogueState.total > 0 ? `${catalogueState.loaded} von ${catalogueState.total} Katalogteilen` : "";
  const resultSummary = `${families.length.toLocaleString("de")} ${families.length === 1 ? "Modul" : "Module"} · ${versionCount.toLocaleString("de")} Fassungen`;
  const primarySummary = universityLoading ? (families.length ? `${resultSummary} · weitere Katalogteile werden geladen${loadProgress ? ` (${loadProgress})` : ""}` : `Katalog wird geladen … ${loadProgress}`) : resultSummary;
  const secondarySummary = universityError
    || (historyError ? "Historische Modulfassungen konnten nicht geladen werden."
      : scope === "UNIVERSITY" ? `Amtliche Modulhandbücher${index?.checkedAt ? ` · geprüft ${index.checkedAt}` : ""}`
      : scope === "PROGRAMME" && programmeHistoryState === "LOADING" ? "Aktuelle Module sind bereit · historische Fassungen werden ergänzt"
      : "Identische Module werden nach Modulcode zusammengefasst");
  return <div className={`module-browser ${selected ? "has-selection" : ""}`}>
    <div className="module-browser__toolbar">
      <div className="module-browser__search-row">
        <div className="search-field"><SearchIcon /><label className="sr-only" htmlFor={searchId}>Module suchen</label><input id={searchId} ref={searchRef} value={query} onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Modulcode, Titel oder Studienfach suchen …" /></div>
        <select aria-label="Katalog auswählen" value={scope} onChange={(event) => changeScope(event.currentTarget.value as Scope)}><option value="PROGRAMME">Mein Studiengang</option><option value="UNIVERSITY">Universität Göttingen</option><option value="CUSTOM">Eigene Module</option></select>
      </div>
      <details className="module-browser__filter-panel">
        <summary>Filter und Sortierung{year !== "ALL" || credits !== "ALL" || faculty !== "ALL" || (scope === "PROGRAMME" && areaId !== "ALL") || status !== "ALL" ? " · Filter aktiv" : sort !== "CODE" ? " · Sortierung geändert" : ""}</summary>
      <div className="module-browser__filters">
        <label>Handbuchjahr<select value={year} onChange={(event) => setYear(event.currentTarget.value)}><option value="ALL">Alle Fassungen</option>{years.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        {scope === "UNIVERSITY" ? <label>Fakultät / Katalog<select value={faculty} onChange={(event) => setFaculty(event.currentTarget.value)}><option value="ALL">Alle Fakultäten</option>{faculties.map((name) => <option key={name} value={name}>{name}</option>)}</select></label> : scope === "CUSTOM" ? null : <label>Bereich<select value={areaId} onChange={(event) => setAreaId(event.currentTarget.value)}><option value="ALL">Alle Bereiche</option>{programme?.areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>}
        <label>Credits<select value={credits} onChange={(event) => setCredits(event.currentTarget.value)}><option value="ALL">Alle Credits</option>{creditOptions.map((value) => <option key={value} value={value}>{value} C</option>)}</select></label>
        <label>Einplanung<select value={status} onChange={(event) => setStatus(event.currentTarget.value)}><option value="ALL">Alle Module</option><option value="UNPLANNED">Noch nicht geplant</option><option value="REVIEW">Anrechnung offen</option></select></label>
        <label>Sortieren<select value={sort} onChange={(event) => setSort(event.currentTarget.value as LibrarySort)}><option value="CODE">Modulcode</option><option value="NAME">Titel A–Z</option><option value="CREDITS">Credits absteigend</option><option value="NEWEST">Neuester Handbuchstand</option></select></label>
      </div>
      </details>
      <div className="module-browser__summary" aria-live="polite"><span>{primarySummary}</span><span className={loadFailed ? "module-browser__load-error" : undefined}>{secondarySummary}</span></div>
      {loadFailed ? <div className="module-browser__retry"><Button onClick={() => setLoadAttempt((attempt) => attempt + 1)} size="small" variant="secondary">Katalog erneut laden</Button></div> : null}
    </div>
      {index ? <details className="module-browser__coverage"><summary>Quellen und Abdeckung · {Array.isArray(index.sources) ? index.sources.length : 0} amtliche Ausgaben</summary>{typeof index.disclaimer === "string" ? <p>{index.disclaimer}</p> : null}<p>Veröffentlichungen 2021–2026 und ergänzende ältere Handbücher. Identische Fassungen mehrerer Handbücher werden zusammengefasst. Die Regelprüfung gilt für die in deinem Plan gewählte Ordnung.</p></details> : null}
    <div className="module-browser__body">
      <div className="module-browser__list" ref={tableRef}>
        {universityError && !visible.length ? <EmptyState title="Katalog konnte nicht geladen werden" icon={<InfoIcon />} /> : universityLoading && !visible.length ? <div className="module-browser__loading" role="status">Die amtlichen Modulfassungen werden vorbereitet …</div> : visible.length ? <table className="module-browser__table">
          <thead><tr><th>Modul</th><th>Bereich / Fach</th><th>Fassungen</th><th>Credits</th><th><span className="sr-only">Aktion</span></th></tr></thead>
          <tbody>{visible.map((family) => { const module = family.current; const planned = isPlanned(module); return <tr className={selectedFamily?.code === family.code ? "is-selected" : ""} key={family.code}>
            <td><button className="module-browser__module" onClick={(event) => openDetails(event.currentTarget, module.id)} type="button"><span className="module-code">{module.code}</span><strong>{module.name}</strong>{planned ? <small>Bereits im Studienplan</small> : null}</button></td>
            <td className="module-browser__category">{labelForArea(module)}</td><td><button className="module-browser__version" onClick={(event) => openDetails(event.currentTarget, module.id)} type="button">{latestCatalogueYear(module) || (module.edition === "LEGACY" ? "Früher" : "Planfassung")}{family.versions.length > 1 ? <small>{family.versions.length} Fassungen</small> : null}</button></td>
            <td><strong>{module.credits} C</strong></td><td><IconButton disabled={planned} icon={<PlusIcon />} label={`${module.code} einplanen`} onClick={() => onAddModule(module)} size="small" variant="secondary" /></td>
          </tr>; })}</tbody>
        </table> : <EmptyState title="Keine passenden Module" description="Passe Suche oder Filter an, oder wechsle zum gesamten Göttinger Katalog." icon={<SearchIcon />} />}
      </div>
      {selected ? <aside ref={detailsRef} tabIndex={-1} className="module-browser__details" aria-label="Moduldetails" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeDetails(); } }}>
        <header><span className="module-code">{selected.code}</span><IconButton icon={<CloseIcon />} label="Moduldetails schließen" onClick={closeDetails} size="small" /></header>
        <h2>{selected.name}</h2><p className="muted-copy">{labelForArea(selected)}</p>
        <dl><div><dt>Credits</dt><dd>{selected.credits} C</dd></div><div><dt>Umfang</dt><dd>{selected.swsStatus === "UNKNOWN" ? "Nicht angegeben" : `${selected.sws} SWS`}</dd></div><div><dt>Modulversion</dt><dd>{selected.moduleVersion ?? "Nicht angegeben"}</dd></div><div><dt>Handbuchjahre</dt><dd>{selected.catalogueYears?.join(", ") || "Planfassung"}</dd></div></dl>
        {selectedFamily && selectedFamily.versions.length > 1 ? <label className="module-browser__version-select">Andere Modulfassung<select aria-label="Modulfassung auswählen" value={selected.id} onChange={(event) => setSelectedId(event.currentTarget.value)}>{selectedFamily.versions.map((module) => <option key={module.id} value={module.id}>{module.catalogueYears?.join(", ") || "Planfassung"} · Version {module.moduleVersion ?? "–"} · {module.credits} C{module.gradeModeStatus === "MIXED" ? " · gemischte Prüfung" : module.gradeModeStatus === "UNKNOWN" ? " · Bewertung offen" : module.gradeMode === "PASS_FAIL" ? " · unbenotet" : ""}</option>)}</select></label> : null}
        <details className="module-browser__description"><summary>Lernziele und Beschreibung</summary><p>{selected.description || "Die vollständige Modulbeschreibung steht im amtlichen Modulhandbuch."}</p></details>
        {selected.credits === 0 ? <p>0 Credits laut amtlichem Modulkopf. Prüfe abweichende Angaben im Originaldokument, bevor du diese Fassung verwendest.</p> : null}<h3>Angebot</h3><p>{selected.offered}</p><h3>Bewertung</h3><p>{selected.gradeModeStatus === "MIXED" ? "Mehrere Prüfungsarten – siehe Handbuch. Bewertungsart im Ergebnisdialog wählen." : selected.gradeModeStatus === "UNKNOWN" ? "Nicht eindeutig angegeben. Bewertungsart im Ergebnisdialog wählen." : selected.gradeMode === "PASS_FAIL" ? "Bestanden / Nicht bestanden" : "Numerische Note"}</p>
        {selected.programmeNames?.length ? <details><summary>Studienfächer und Katalogzuordnung</summary><p>{selected.programmeNames.join(" · ")}</p></details> : null}
        {selected.requiresRecognition || selected.catalogueStatus === "UNVERIFIED" ? <p className="module-browser__recognition"><InfoIcon /> Die Anrechnung in deinem Studiengang ist gesondert zu prüfen.</p> : <StatusBadge tone="info">Dem Studiengang zugeordnet</StatusBadge>}
        <Button disabled={isPlanned(selected)} onClick={() => onAddModule(selected)} startIcon={<PlusIcon />} variant="primary">Diese Fassung einplanen</Button>
        {selected.edition === "CUSTOM" && onDeleteCustom ? <Button onClick={() => { onDeleteCustom(selected.id); setSelectedId(null); searchRef.current?.focus(); }} variant="ghost">Eigenes Modul löschen</Button> : null}
        <details className="module-browser__source"><summary>Amtliche Quelle</summary><p>{selected.source}</p>{selected.sourceUrl ? <OfficialSourceLink url={selected.sourceUrl} /> : null}<p>Handbuchstand und tatsächlich angebotene Lehrveranstaltungen können voneinander abweichen.</p></details>
      </aside> : null}
    </div>
    <footer className="module-browser__pagination"><span>{families.length ? `${safePage * 50 + 1}–${Math.min((safePage + 1) * 50, families.length)} von ${families.length.toLocaleString("de")}` : "0 Treffer"}</span><div><IconButton disabled={safePage === 0} icon={<ChevronLeftIcon />} label="Vorherige Katalogseite" onClick={() => { setPage(safePage - 1); if (tableRef.current) tableRef.current.scrollTop = 0; }} size="small" /><span>Seite {safePage + 1} / {pageCount}</span><IconButton disabled={safePage + 1 >= pageCount} icon={<ChevronRightIcon />} label="Nächste Katalogseite" onClick={() => { setPage(safePage + 1); if (tableRef.current) tableRef.current.scrollTop = 0; }} size="small" /></div></footer>
  </div>;
}
