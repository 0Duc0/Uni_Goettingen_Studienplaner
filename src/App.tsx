import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import appIcon from "./assets/brand/app-icon.png";
import {
  createStudyPlan,
  courseModulesForPlan,
  resolvePlanProgramme,
  type PlannedModule,
  type Semester,
  type StudyPlan,
} from "./domain";
import {
  loadCatalog,
  toDomainProgramme,
  type CatalogBundle,
} from "./services/catalog";
import { applyStudyPath, selectStudyPath } from "./services/official-study-paths";
import { readWorkspacePreferences, saveWorkspacePreferences, type AppView, type WorkspacePreferences } from "./services/workspace-preferences";
import {
  DEFAULT_SETTINGS,
  toPlanSummary,
  deletePlan,
  duplicatePlan,
  exportPlanToFile,
  getSettings,
  getStorageInfo,
  importPlanFromFile,
  listPlans,
  listRecoverySnapshots,
  loadPlan as loadStoredPlan,
  restoreRecoverySnapshot,
  savePlan,
  saveSettings,
  type AppSettings,
  type PlanSummary,
  type RecoverySnapshotSummary,
  type StorageInfo,
} from "./services/storage";
import {
  Button,
  EmptyState,
  IconButton,
  Toast,
  ToastViewport,
} from "./ui";
import {
  CalendarIcon,
  DashboardIcon,
  DownloadIcon,
  FileTextIcon,
  GraduationCapIcon,
  ModulesIcon,
  PlanIcon,
  PlusIcon,
  RedoIcon,
  SettingsIcon,
  UndoIcon,
  UploadIcon,
  WarningIcon,
} from "./ui/icons";
import { AssessmentDialog } from "./app/AssessmentDialog";
import { CreatePlanDialog, type NewPlanRequest } from "./app/CreatePlanDialog";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { ExamsView } from "./app/ExamsView";
import { ModulesView } from "./app/ModulesView";
import { OverviewView } from "./app/OverviewView";
import { PlanView } from "./app/PlanView";
import { ProgressView } from "./app/ProgressView";
import { ConfirmDialog, DeleteSemesterDialog, EditSemesterDialog } from "./app/SemesterDialogs";
import { SettingsView } from "./app/SettingsView";
import { PlanRulesDialog } from "./app/PlanRulesDialog";
import { AddModuleDialog, type ModuleAddRequest } from "./app/ModulePickerDialog";
import { PlanSwitcher } from "./app/PlanSwitcher";
import { PlanDetailsDialog, copyPlanName } from "./app/PlanDetailsDialog";
import { PlanRecoveryDialog } from "./app/PlanRecoveryDialog";
import { SaveIndicator } from "./app/SaveIndicator";
import { usePlanEditor } from "./app/usePlanEditor";
import { createLocalId } from "./utils/platform";
import "./App.css";

interface AppToast {
  readonly id: string;
  readonly message: string;
  readonly tone: "info" | "success" | "warning" | "error";
}

const navigation: Array<{ id: AppView; label: string; icon: ReactNode }> = [
  { id: "overview", label: "Übersicht", icon: <DashboardIcon /> },
  { id: "plan", label: "Studienplan", icon: <PlanIcon /> },
  { id: "exams", label: "Prüfungen", icon: <CalendarIcon /> },
  { id: "modules", label: "Module", icon: <ModulesIcon /> },
  { id: "progress", label: "Fortschritt", icon: <GraduationCapIcon /> },
];

function App() {
  const [catalog, setCatalog] = useState<CatalogBundle | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [summaries, setSummaries] = useState<PlanSummary[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [recovery, setRecovery] = useState<RecoverySnapshotSummary[]>([]);
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  const [workspace, setWorkspace] = useState(readWorkspacePreferences);
  const latestWorkspace = useRef(workspace);
  const activeView = workspace.view;
  const updateWorkspace = useCallback((change: Partial<WorkspacePreferences>) => {
    const next = { ...latestWorkspace.current, ...change };
    latestWorkspace.current = next;
    saveWorkspacePreferences(next);
    setWorkspace(next);
  }, []);
  const setActiveView = useCallback((view: AppView) => {
    if (latestWorkspace.current.view !== view) updateWorkspace({ view });
  }, [updateWorkspace]);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [assessment, setAssessment] = useState<{ module: PlannedModule; initialAttemptId?: string } | null>(null);
  const [editSemester, setEditSemester] = useState<Semester | null>(null);
  const [deleteSemesterTarget, setDeleteSemesterTarget] = useState<Semester | null>(null);
  const [deletePlanOpen, setDeletePlanOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [planDetailsMode, setPlanDetailsMode] = useState<"rename" | "edit" | null>(null);
  const [planRecoveryOpen, setPlanRecoveryOpen] = useState(false);
  const [planSwitching, setPlanSwitching] = useState(false);
  const planOperation = useRef<Promise<void> | null>(null);
  const [windowClosing, setWindowClosing] = useState(false);
  const closingRef = useRef(false);
  const latestSettings = useRef(DEFAULT_SETTINGS);
  const settingsWrite = useRef(Promise.resolve());
  const [moduleAddRequest, setModuleAddRequest] = useState<ModuleAddRequest | null>(null);
  const [libraryAreaId, setLibraryAreaId] = useState<string | undefined>();
  const [focusedModuleId, setFocusedModuleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<AppToast[]>([]);
  const notify = useCallback((message: string, tone: "info" | "success" | "warning" | "danger" = "info") => {
    const id = createLocalId("toast");
    const translatedTone = tone === "danger" ? "error" : tone;
    setToasts((current) => [...current.slice(-2), { id, message, tone: translatedTone }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4800);
  }, []);

  const refreshSummaries = useCallback(async () => {
    const values = await listPlans();
    setSummaries(values);
    return values;
  }, []);

  const updateSummary = useCallback((plan: StudyPlan) => {
    setSummaries((current) => [toPlanSummary(plan), ...current.filter((entry) => entry.id !== plan.id)]
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.name.localeCompare(right.name, "de")));
  }, []);

  const persistPlan = useCallback(async (plan: StudyPlan) => {
    updateSummary(await savePlan(plan));
  }, [updateSummary]);

  const editor = usePlanEditor({ onSave: persistPlan });

  const domainProgrammes = useMemo(
    () => catalog?.programs.map((programme) => toDomainProgramme(programme, catalog.officialModules)) ?? [],
    [catalog],
  );
  const programmeMap = useMemo(
    () => new Map(domainProgrammes.map((programme) => [programme.id, programme])),
    [domainProgrammes],
  );
  const programmeSelectionKey = JSON.stringify(editor.plan?.programme ?? null);
  const currentProgramme = useMemo(
    () => (editor.plan ? resolvePlanProgramme(editor.plan.programme, programmeMap) : null),
    [programmeSelectionKey, programmeMap],
  );
  const currentCatalogModules = useMemo(
    () => (editor.plan ? courseModulesForPlan(editor.plan, programmeMap) : []),
    [programmeSelectionKey, programmeMap, editor.plan?.studyStart.year, editor.plan?.studyStart.season],
  );

  const updateSettings = useCallback((value: AppSettings) => {
    latestSettings.current = value;
    setSettings(value);
    settingsWrite.current = settingsWrite.current.then(async () => {
      try {
        await saveSettings(value);
      } catch (error) {
        notify(`Einstellungen konnten nicht gespeichert werden. ${error instanceof Error ? error.message : String(error)}`, "warning");
      }
    });
    return settingsWrite.current;
  }, [notify]);

  const activatePlan = (plan: StudyPlan | null) => {
    editor.loadPlan(plan);
    setCatalogOpen(false);
    setFocusedModuleId(null);
    setAssessment(null);
    setEditSemester(null);
    setDeleteSemesterTarget(null);
    setDeletePlanOpen(false);
    setRulesOpen(false);
    setPlanDetailsMode(null);
    setPlanRecoveryOpen(false);
    setModuleAddRequest(null);
    setLibraryAreaId(undefined);
    setCreateOpen(false);
    if (plan) updateSummary(plan);
    const planId = plan?.id ?? null;
    if (latestSettings.current.lastPlanId !== planId) {
      void updateSettings({ ...latestSettings.current, lastPlanId: planId });
    }
  };

  const runPlanOperation = (run: () => Promise<void>) => {
    if (planOperation.current) return planOperation.current;
    if (closingRef.current) return Promise.resolve();
    setPlanSwitching(true);
    const operation = Promise.resolve().then(async () => {
      await editor.flush();
      await run();
    }).catch((error: unknown) => {
      notify(error instanceof Error ? error.message : String(error), "danger");
    }).finally(() => {
      planOperation.current = null;
      setPlanSwitching(false);
    });
    planOperation.current = operation;
    return operation;
  };

  const openPlan = (planId: string) => {
    if (editor.plan?.id !== planId) {
      void runPlanOperation(async () => activatePlan(await loadStoredPlan(planId)));
    }
  };

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const currentWindow = getCurrentWindow();
    void currentWindow.onCloseRequested(async (event) => {
      event.preventDefault();
      if (closingRef.current) return;
      closingRef.current = true;
      setWindowClosing(true);
      try {
        await planOperation.current;
        await settingsWrite.current;
        await editor.flush();
        await currentWindow.destroy();
      } catch (error) {
        closingRef.current = false;
        setWindowClosing(false);
        notify(`Das Fenster bleibt geöffnet: ${error instanceof Error ? error.message : String(error)}`, "danger");
      }
    }).then((stop) => { if (disposed) stop(); else unlisten = stop; }, (error) => notify(String(error), "danger"));
    return () => { disposed = true; unlisten?.(); };
  }, [editor.flush, notify]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (editor.saveStatus === "dirty" || editor.saveStatus === "saving" || editor.saveStatus === "error") {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [editor.saveStatus]);

  const exportCurrentPlan = (planId: string) => runPlanOperation(async () => {
    if (await exportPlanToFile(planId)) notify("Der Studienplan wurde exportiert.", "success");
  });

  useEffect(() => {
    let cancelled = false;
    loadCatalog().then(
      (data) => { if (!cancelled) setCatalog(data); },
      (error: unknown) => { if (!cancelled) setCatalogError(error instanceof Error ? error.message : String(error)); },
    );
    return () => { cancelled = true; };
  }, [catalogAttempt]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listPlans(), getSettings(), getStorageInfo()])
      .then(async ([plans, storedSettings, info]) => {
        if (cancelled) return;
        setSummaries(plans);
        latestSettings.current = storedSettings;
        setSettings(storedSettings);
        setStorageInfo(info);
        const preferred = plans.find((plan) => plan.id === storedSettings.lastPlanId && plan.isValid) ?? plans.find((plan) => plan.isValid);
        if (preferred) {
          const plan = await loadStoredPlan(preferred.id);
          if (!cancelled) editor.loadPlan(plan);
        }
        if (!cancelled) setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFatalError(error instanceof Error ? error.message : String(error));
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [editor.loadPlan]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.fontSize = `${15 * settings.uiScale}px`;
    document.documentElement.classList.toggle("reduce-motion", settings.reducedMotion);
  }, [settings.reducedMotion, settings.theme, settings.uiScale]);

  useEffect(() => {
    const planId = editor.plan?.id;
    if (!planId || editor.saveStatus !== "saved") return;
    let active = true;
    listRecoverySnapshots(planId).then(
      (snapshots) => { if (active) setRecovery(snapshots); },
      () => { if (active) setRecovery([]); },
    );
    return () => { active = false; };
  }, [editor.plan?.id, editor.saveStatus, recoveryRevision]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (planOperation.current || closingRef.current || !(event.metaKey || event.ctrlKey)) return;
      const target = event.target;
      const isEditing = target instanceof Element
        && Boolean(target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
      const modalOpen = Boolean(document.querySelector("[role='dialog'][aria-modal='true']"));
      if (isEditing || modalOpen) return;
      const key = event.key.toLocaleLowerCase("de");
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) editor.redo(); else editor.undo();
      } else if (key === "y") {
        event.preventDefault();
        editor.redo();
      } else if (key === "k") {
        event.preventDefault();
        setActiveView("plan");
        setCatalogOpen(true);
      } else if (key === "p") {
        event.preventDefault();
        setActiveView("plan");
        setCatalogOpen(false);
        window.setTimeout(() => window.print(), 80);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editor.redo, editor.undo, setActiveView]);

  const createNewPlan = (request: NewPlanRequest) => runPlanOperation(async () => {
    let plan = createStudyPlan({
      name: request.name,
      programmeSelection: request.selection,
      studyStart: request.studyStart,
      semesterCount: request.programme?.degree.initialSemesters ?? request.programme?.degree.semesters ?? 6,
    });
    if (request.useRecommendedPlan && request.selection?.mode === "SINGLE") {
      const path = selectStudyPath(request.programme?.recommendedPlans, request.studyStart, request.selection.variantId);
      if (path) plan = applyStudyPath(plan, path, courseModulesForPlan(plan, programmeMap));
    }
    activatePlan(await savePlan(plan));
    setActiveView("plan");
    notify("Der Studienplan wurde angelegt.", "success");
  });

  const duplicateCurrentPlan = () => {
    const plan = editor.plan;
    if (!plan) return Promise.resolve();
    return runPlanOperation(async () => {
      const copy = await duplicatePlan(plan.id, copyPlanName(plan.name, summaries.map((entry) => entry.name)));
      activatePlan(copy);
      notify("Die Kopie ist geöffnet.", "success");
    });
  };

  const importPlan = () => runPlanOperation(async () => {
    const imported = await importPlanFromFile();
    if (!imported) return;
    activatePlan(imported);
    setActiveView("plan");
    notify("Der Studienplan wurde importiert.", "success");
  });

  const restorePlan = (planId: string, snapshotId: string) => runPlanOperation(async () => {
    activatePlan(await restoreRecoverySnapshot(planId, snapshotId));
    setRecoveryRevision((current) => current + 1);
    notify("Der Stand wurde wiederhergestellt.", "success");
  });

  const removeCurrentPlan = () => {
    const plan = editor.plan;
    if (!plan) return;
    void runPlanOperation(async () => {
      await deletePlan(plan.id);
      activatePlan(null);
      setSummaries((current) => current.filter((entry) => entry.id !== plan.id));
      notify("Der Studienplan wurde gelöscht.", "info");
      const next = (await refreshSummaries()).find((entry) => entry.isValid);
      if (next) activatePlan(await loadStoredPlan(next.id));
    });
  };

  if (loading) return <LoadingScreen />;
  if (fatalError) return <FatalStartup message={fatalError} />;

  const plan = editor.plan;
  const interactionBusy = planSwitching || windowClosing;
  const unavailablePlans = summaries.filter((entry) => !entry.isValid);
  const blockWhileBusy = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!planOperation.current && !closingRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const openPlannedModule = (id: string) => { setFocusedModuleId(id); setActiveView("plan"); setCatalogOpen(false); };
  const browseArea = (areaId: string) => { setLibraryAreaId(areaId); setActiveView("modules"); setCatalogOpen(false); };
  const retryCatalog = () => { setCatalogError(null); setCatalogAttempt((current) => current + 1); };
  const requestCreatePlan = () => {
    if (catalog) setCreateOpen(true);
    else notify(catalogError ?? "Die Studiengangsdaten werden noch geladen.", catalogError ? "warning" : "info");
  };
  const programmeLabel = plan?.programme?.mode === "TWO_SUBJECT"
    ? plan.programme.displayName
    : currentProgramme?.name ?? (plan?.programme ? (catalog ? "Studiengang nicht im Katalog" : "Studiengangsdaten fehlen noch") : "Kein Studiengang");

  return (
    <div className="app-shell" onChangeCapture={blockWhileBusy} onClickCapture={blockWhileBusy} onDropCapture={blockWhileBusy} onKeyDownCapture={blockWhileBusy}>
      <nav className="app-nav" aria-label="Hauptnavigation" inert={interactionBusy}>
        <button aria-label="Übersicht öffnen" className="brand-button" onClick={() => setActiveView("overview")} title="Studienplaner" type="button"><img alt="" src={appIcon} /></button>
        <div className="app-nav__items">
          {navigation.map((item) => <button aria-current={activeView === item.id ? "page" : undefined} className={activeView === item.id ? "is-active" : ""} disabled={!plan} key={item.id} onClick={() => { setActiveView(item.id); if (item.id === "modules") setLibraryAreaId(undefined); if (item.id !== "plan") setCatalogOpen(false); }} title={item.label} type="button"><span>{item.icon}</span><small>{item.label}</small></button>)}
        </div>
        <button aria-current={activeView === "settings" ? "page" : undefined} className={activeView === "settings" ? "is-active" : ""} disabled={!plan} onClick={() => setActiveView("settings")} title="Einstellungen" type="button"><span><SettingsIcon /></span><small>Einstellungen</small></button>
      </nav>

      <div aria-busy={interactionBusy} className="app-main" inert={interactionBusy}>
        <header className="app-topbar">
          <div className="plan-context">
            {plan ? <PlanSwitcher busy={interactionBusy} name={plan.name} planId={plan.id} plans={summaries.filter((entry) => entry.isValid).map((entry) => entry.id === plan.id ? { ...entry, name: plan.name } : entry)} onSwitch={openPlan} onRename={() => setPlanDetailsMode("rename")} onEdit={() => setPlanDetailsMode("edit")} onDuplicate={() => { void duplicateCurrentPlan(); }} onRules={() => { if (catalog) setRulesOpen(true); }} onCreate={requestCreatePlan} onImport={() => { void importPlan(); }} /> : <strong>Studienplaner</strong>}
            {plan ? <span>{programmeLabel}</span> : <span>Lokale Studienplanung</span>}
          </div>
          <div className="topbar-actions">
            {plan ? <SaveIndicator error={editor.saveError} status={editor.saveStatus} /> : null}
            {plan && !plan.programme && catalogError ? <IconButton icon={<WarningIcon />} label="Studiengangsdaten erneut laden" tooltip={catalogError} onClick={retryCatalog} /> : null}
            <IconButton disabled={!editor.canUndo} icon={<UndoIcon />} label="Rückgängig" onClick={editor.undo} />
            <IconButton disabled={!editor.canRedo} icon={<RedoIcon />} label="Wiederholen" onClick={editor.redo} />
            {plan ? <IconButton icon={<DownloadIcon />} label="Studienplan exportieren" onClick={() => { void exportCurrentPlan(plan.id); }} /> : null}
            {plan ? <IconButton disabled={Boolean(plan.programme && !catalog)} icon={<FileTextIcon />} label="Drucken oder als PDF speichern" onClick={() => { setActiveView("plan"); setCatalogOpen(false); window.setTimeout(() => window.print(), 80); }} /> : null}
            {plan?.programme ? <IconButton disabled={!catalog} icon={<GraduationCapIcon />} label="Studienordnung und Profil bearbeiten" onClick={() => setRulesOpen(true)} /> : null}
            {plan && unavailablePlans.length ? <IconButton icon={<WarningIcon />} label="Pläne wiederherstellen" onClick={() => setPlanRecoveryOpen(true)} /> : null}
            <Button disabled={!catalog} onClick={requestCreatePlan} startIcon={<PlusIcon />} variant="primary">Neuer Plan</Button>
          </div>
        </header>

        <div className="app-content">
          {plan?.programme && !catalog && activeView !== "settings" ? (
            <div className="no-plan-screen"><EmptyState icon={<ModulesIcon />} title="Studiengangsdaten" description={<CatalogStatus error={catalogError} onRetry={retryCatalog} />} /></div>
          ) : plan ? (
            <ErrorBoundary key={`${plan.id}:${activeView}`} viewOnly>
              {activeView === "overview" ? <OverviewView onBrowseArea={browseArea} onOpenModule={openPlannedModule} onNavigate={setActiveView} onOpenCatalog={() => { setActiveView("plan"); setCatalogOpen(true); }} plan={plan} programme={currentProgramme} /> : null}
              {activeView === "plan" ? <PlanView key={plan.id} focusedModuleId={focusedModuleId} onModuleFocusConsumed={() => setFocusedModuleId(null)} layout={workspace.planLayout} onLayoutChange={(planLayout) => updateWorkspace({ planLayout })} boardDensity={workspace.boardDensity} onBoardDensityChange={(boardDensity) => updateWorkspace({ boardDensity })} catalogModules={currentCatalogModules} catalogOpen={catalogOpen} onAddModule={(module, semesterId) => editor.addModule(module, semesterId, currentProgramme)} onAddSemester={editor.addSemester} onCatalogOpenChange={setCatalogOpen} onDeleteSemester={setDeleteSemesterTarget} onEditSemester={setEditSemester} onMoveModule={editor.moveModule} onMoveSemester={editor.moveSemester} onNotice={notify} onOpenAssessment={(module) => setAssessment({ module })} onRemoveModule={editor.removeModule} onUpdateModule={editor.updatePlannedModule} plan={plan} programme={currentProgramme} reducedMotion={settings.reducedMotion} /> : null}
              {activeView === "exams" ? <ExamsView onEdit={(module, initialAttemptId) => setAssessment({ module, initialAttemptId })} plan={plan} programme={currentProgramme} /> : null}
              {activeView === "modules" ? <ModulesView customModules={plan.customModules} initialAreaId={libraryAreaId} modules={currentCatalogModules} onAddCustom={editor.addCustomModule} onAddCustomBatch={(modules) => planOperation.current || closingRef.current ? 0 : editor.addCustomModules(modules)} onDeleteCustom={editor.deleteCustomModule} onNotice={notify} onAddModule={(module) => setModuleAddRequest({ module })} plan={plan} programme={currentProgramme} /> : null}
              {activeView === "progress" ? <ProgressView availableModules={currentCatalogModules} onAddModule={(module, areaId) => setModuleAddRequest({ module, areaId })} onBrowseArea={browseArea} onOpenModule={openPlannedModule} plan={plan} programme={currentProgramme} /> : null}
              {activeView === "settings" ? <SettingsView onDelete={() => setDeletePlanOpen(true)} onDuplicate={() => { void duplicateCurrentPlan(); }} onExport={() => exportCurrentPlan(plan.id)} onImport={importPlan} onRename={(name) => editor.updateMetadata({ name })} onRestore={(snapshotId) => restorePlan(plan.id, snapshotId)} onSettingsChange={updateSettings} plan={plan} recovery={recovery.filter((snapshot) => snapshot.planId === plan.id)} settings={settings} storageInfo={storageInfo} /> : null}
            </ErrorBoundary>
          ) : <NoPlanScreen catalogReady={Boolean(catalog)} catalogStatus={!catalog ? <CatalogStatus error={catalogError} onRetry={retryCatalog} /> : undefined} onCreate={requestCreatePlan} onImport={importPlan} onRecover={unavailablePlans.length ? () => setPlanRecoveryOpen(true) : undefined} />}
        </div>
      </div>

      <CreatePlanDialog busy={interactionBusy} existingNames={summaries.filter((summary) => summary.isValid).map((summary) => summary.name)} onClose={() => setCreateOpen(false)} onCreate={createNewPlan} open={createOpen} programmes={catalog?.programs ?? []} />
      {planRecoveryOpen ? <PlanRecoveryDialog busy={interactionBusy} plans={unavailablePlans} onClose={() => setPlanRecoveryOpen(false)} onRestore={restorePlan} /> : null}
      <PlanDetailsDialog mode={planDetailsMode} plan={plan} onClose={() => setPlanDetailsMode(null)} onSave={(value) => { editor.updateMetadata(value); notify("Der Studienplan wurde aktualisiert.", "success"); }} />
      <PlanRulesDialog onClose={() => setRulesOpen(false)} onSave={(programme) => { editor.commit((current) => ({ ...current, programme })); setRulesOpen(false); notify("Planungsregeln geändert. Bitte Bereichszuordnungen und geltende Modulfassungen prüfen.", "warning"); }} open={rulesOpen} plan={plan} programmes={programmeMap} />
      <AssessmentDialog initialAttemptId={assessment?.initialAttemptId} module={assessment?.module ?? null} onClose={() => setAssessment(null)} onSave={(module) => editor.updatePlannedModule(module.id, () => module)} />
      <AddModuleDialog request={moduleAddRequest} plan={plan} programme={currentProgramme} onClose={() => setModuleAddRequest(null)} onAdd={(module, semesterId, areaId) => { const result = editor.addModule(module, semesterId, currentProgramme, areaId); notify(result.ok ? `${module.code} wurde eingeplant.` : result.duplicate ? "Diese Modulleistung ist bereits im Studienplan." : "Das Modul konnte nicht eingeplant werden.", result.ok ? "success" : "warning"); return result.ok; }} />
      <EditSemesterDialog onClose={() => setEditSemester(null)} onSave={(semester) => editor.updateSemester(semester.id, () => semester)} semester={editSemester} />
      <DeleteSemesterDialog alternatives={plan?.semesters.filter((semester) => semester.id !== deleteSemesterTarget?.id) ?? []} onClose={() => setDeleteSemesterTarget(null)} onDelete={(target) => { if (deleteSemesterTarget) editor.removeSemester(deleteSemesterTarget.id, target); }} semester={deleteSemesterTarget} />
      <ConfirmDialog confirmLabel="Plan löschen" danger description={storageInfo?.maxRecoverySnapshots ? "Der Plan wird aus der Bibliothek entfernt. Ein Wiederherstellungspunkt bleibt für die eingestellte Aufbewahrungsdauer verfügbar." : "Der Plan wird aus dem Browser-Speicher entfernt."} onClose={() => setDeletePlanOpen(false)} onConfirm={removeCurrentPlan} open={deletePlanOpen} title="Studienplan wirklich löschen?" />
      <ToastViewport>{toasts.map((toast) => <Toast key={toast.id} onClose={() => setToasts((current) => current.filter((item) => item.id !== toast.id))} title={toast.message} tone={toast.tone} />)}</ToastViewport>
    </div>
  );
}

function LoadingScreen() {
  return <main className="loading-screen"><img alt="" src={appIcon} /><div className="loading-spinner" /><h1>Studienplaner</h1><p>Programme und lokale Pläne werden vorbereitet …</p></main>;
}

function FatalStartup({ message }: { message: string }) {
  return <main className="fatal-error"><div className="fatal-error__card"><img alt="" src={appIcon} width="72" /><p className="eyebrow">Start fehlgeschlagen</p><h1>Der Studienplaner konnte nicht geöffnet werden.</h1><p>{message}</p><Button onClick={() => window.location.reload()} variant="primary">Erneut versuchen</Button></div></main>;
}

function CatalogStatus({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return error ? (
    <><p role="alert">{error}</p><Button onClick={onRetry} size="small" variant="secondary">Studiengangsdaten erneut laden</Button></>
  ) : <p role="status">Studiengänge und Modulpläne werden geladen …</p>;
}

function NoPlanScreen({ catalogReady, catalogStatus, onCreate, onImport, onRecover }: { catalogReady: boolean; catalogStatus?: ReactNode; onCreate: () => void; onImport: () => void; onRecover?: () => void }) {
  return (
    <div className="no-plan-screen">
      <EmptyState
        action={<Button disabled={!catalogReady} onClick={onCreate} startIcon={<PlusIcon />} variant="primary">Studienplan anlegen</Button>}
        description={catalogStatus}
        icon={<GraduationCapIcon />}
        secondaryAction={<>
          <Button onClick={onImport} startIcon={<UploadIcon />} variant="secondary">Plan importieren</Button>
          {onRecover ? <Button onClick={onRecover} variant="ghost">Pläne wiederherstellen</Button> : null}
        </>}
        title="Deine Studienpläne"
      />
    </div>
  );
}

export default App;
