import { useState } from "react";
import {
  programmeAreas,
  programmeProfileKeyForPlan,
  validateAreaAssignment,
} from "../domain/area-rules";
import { createPlannedModuleMatcher } from "../domain/duplicates";
import { calculateGradeSummary, isModulePassed } from "../domain/grades";
import {
  calculatePlanProgress,
  type AreaProgress,
  type CreditPoolProgress,
} from "../domain/progress";
import type {
  CourseModule,
  PlannedModule,
  ProgrammeModuleV3,
  ProgrammeV3,
  StudyPlan,
} from "../domain/models";
import {
  Button,
  DualProgressBar,
  EmptyState,
  ProgressRing,
  StatusBadge,
} from "../ui";
import { OfficialSourceLink } from "../ui/OfficialSourceLink";
import {
  BookIcon,
  CheckIcon,
  ChevronRightIcon,
  GraduationCapIcon,
  InfoIcon,
  ModulesIcon,
  PlusIcon,
  WarningIcon,
} from "../ui/icons";
import "./progress-view.css";

export interface ProgressViewProps {
  readonly availableModules?: readonly CourseModule[];
  readonly onAddModule?: (module: CourseModule, areaId: string) => void;
  readonly onBrowseArea?: (areaId: string) => void;
  readonly onOpenModule?: (plannedModuleId: string) => void;
  readonly plan: StudyPlan;
  readonly programme: ProgrammeV3 | null;
}

interface ModuleReference {
  readonly code: string;
  readonly equivalentCodes?: readonly string[];
  readonly name: string;
}

interface ReviewEntry {
  readonly module: PlannedModule;
  readonly reasons: readonly string[];
}

function normalize(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("de-DE");
}

function areaTarget(area: AreaProgress | CreditPoolProgress): number {
  return area.minimumCredits || area.maximumCredits || 1;
}

function creditRequirement(minimum: number, maximum: number): string {
  if (minimum === maximum) return `${minimum} C erforderlich`;
  if (!minimum) return `bis ${maximum} C anrechenbar`;
  return `${minimum}–${maximum} C`;
}

function areaComplete(area: AreaProgress): boolean {
  return area.remainingPassedCredits === 0 && area.passedRequirementsMet;
}

function areaStatus(area: AreaProgress, recognitionPending: boolean): { label: string; tone: "success" | "warning" | "info" } {
  if (area.status === "OVER_MAXIMUM") return { label: "Überbelegt", tone: "warning" };
  if (recognitionPending) return { label: "Anrechnung offen", tone: "warning" };
  if (areaComplete(area)) return { label: "Erfüllt", tone: "success" };
  if (area.remainingPlannedCredits > 0) return { label: `${area.remainingPlannedCredits} C einplanen`, tone: "info" };
  if (!area.plannedRequirementsMet) return { label: "Auswahl offen", tone: "info" };
  return { label: "Eingeplant", tone: "info" };
}

function referenceMatches(reference: ModuleReference, code: string): boolean {
  const expected = normalize(code).replace(/\s+/g, "");
  return [reference.code, ...(reference.equivalentCodes ?? [])]
    .some((candidate) => normalize(candidate).replace(/\s+/g, "") === expected);
}

function moduleName(code: string, references: readonly ModuleReference[]): string {
  return references.find((reference) => referenceMatches(reference, code))?.name ?? code;
}

function compactNames(codes: readonly string[], references: readonly ModuleReference[]): string {
  const names = [...new Set(codes.map((code) => moduleName(code, references)))];
  if (names.length <= 2) return names.join(" oder ");
  return `${names.slice(0, 2).join(", ")} oder ${names.length - 2} weitere`;
}

function reviewEntries(
  modules: readonly PlannedModule[],
  groups: readonly { ids: readonly string[]; reason: string }[],
): readonly ReviewEntry[] {
  const reasons = new Map<string, string[]>();
  for (const group of groups) {
    for (const id of group.ids) reasons.set(id, [...(reasons.get(id) ?? []), group.reason]);
  }
  return modules.flatMap((module) => {
    const moduleReasons = reasons.get(module.id);
    return moduleReasons?.length ? [{ module, reasons: moduleReasons }] : [];
  });
}

export function ProgressView({
  availableModules = [],
  onAddModule,
  onBrowseArea,
  onOpenModule,
  plan,
  programme,
}: ProgressViewProps) {
  const [requestedAreaId, setRequestedAreaId] = useState("");
  const modules = plan.semesters.flatMap((semester) => semester.modules);
  if (!programme) {
    const grade = calculateGradeSummary(modules);
    const planned = modules.reduce((sum, module) => sum + module.module.credits, 0);
    return (
      <div className="view-scroll progress-view progress-view--unlinked">
        <header className="page-heading">
          <div><p className="eyebrow">Auswertung</p><h1>Studienfortschritt</h1><p>Credits, Noten und Anrechnung auf einen Blick.</p></div>
        </header>
        <section className="surface-card progress-unlinked-summary">
          <DualProgressBar label="Credits im Plan" max={180} passedValue={grade.passedCredits} plannedValue={planned} />
          <dl className="progress-unlinked-facts">
            <div><dt>Eingeplant</dt><dd>{planned} C</dd></div>
            <div><dt>Bestanden</dt><dd>{grade.passedCredits} C</dd></div>
            <div><dt>Notenschnitt</dt><dd>{grade.average?.toFixed(2).replace(".", ",") ?? "–"}</dd></div>
          </dl>
        </section>
        <EmptyState description="Für eine ordnungsbasierte Bereichsauswertung muss dem Plan ein Studiengang zugeordnet sein." icon={<GraduationCapIcon />} title="Keine Prüfungsordnung verknüpft" />
      </div>
    );
  }

  const progress = calculatePlanProgress(plan, programme);
  const pendingRecognition = new Set(progress.manualReviewModuleIds);
  const pendingAreaIds = new Set(progress.areas.filter((area) => area.moduleIds.some((id) => pendingRecognition.has(id))).map((area) => area.areaId));
  const officialSources = new Map((programme.sources ?? []).flatMap((source) => source.url ? [[source.url, source.title] as const] : []));
  const selectedArea = progress.areas.find((area) => area.areaId === requestedAreaId) ?? progress.areas[0];
  const moduleById = new Map(modules.map((module) => [module.id, module]));
  const profileKey = programmeProfileKeyForPlan(plan);
  const definitions = programmeAreas(programme, profileKey);
  const selectedDefinition = selectedArea
    ? definitions.find((area) => normalize(area.id) === normalize(selectedArea.areaId) || normalize(area.name) === normalize(selectedArea.name))
    : undefined;
  const references: ModuleReference[] = [
    ...modules.map((module) => module.module),
    ...availableModules,
    ...programme.modules.map((module: ProgrammeModuleV3) => ({
      code: module.code,
      equivalentCodes: module.equivalentCodes,
      name: module.name,
    })),
  ];
  const selectedModules = selectedArea
    ? selectedArea.moduleIds.flatMap((id) => moduleById.get(id) ?? [])
    : [];
  const isPlanned = createPlannedModuleMatcher(plan.semesters, programme);
  const suggestions = selectedArea
    ? availableModules
      .filter((module) => module.catalogueStatus !== "UNVERIFIED" && !module.requiresRecognition
        && validateAreaAssignment(module, selectedArea.areaId, programme, profileKey).valid && !isPlanned(module))
      .sort((left, right) => {
        const editionRank = (module: CourseModule) => module.edition === "CURRENT" || module.edition === "COMMON" ? 0 : module.edition === "CUSTOM" ? 1 : 2;
        const verificationRank = (module: CourseModule) => module.catalogueStatus === "FACTS_CHECKED" ? 0 : module.catalogueStatus === "UNVERIFIED" ? 2 : 1;
        return editionRank(left) - editionRank(right)
          || verificationRank(left) - verificationRank(right)
          || Number(left.requiresRecognition === true) - Number(right.requiresRecognition === true)
          || left.name.localeCompare(right.name, "de");
      })
    : [];
  const review = reviewEntries(modules, [
    { ids: progress.unassignedModuleIds, reason: "Keinem Studienbereich zugeordnet" },
    { ids: progress.invalidAssignmentModuleIds, reason: "Bereichszuordnung laut Katalog nicht zulässig" },
    { ids: progress.manualReviewModuleIds, reason: "Anrechenbarkeit muss manuell bestätigt werden" },
    { ids: progress.duplicateModuleIds, reason: "Mögliche doppelte oder gleichwertige Leistung" },
  ]);
  const completionTitle = progress.passedCompletionMet
    ? "Alle hinterlegten Anforderungen sind erfüllt"
    : progress.remainingToPlan > 0
      ? `${progress.remainingToPlan} C fehlen noch in der Planung`
      : progress.remainingToPass > 0
        ? `${progress.remainingToPass} C sind noch nicht bestanden`
        : "Credit-Ziel erreicht – eine Auswahlregel ist noch offen";

  return (
    <div className="view-scroll progress-view">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Auswertung</p>
          <h1>Studienfortschritt</h1>
          <p>{programme.name} · Planung, bestandene Leistungen und Regeln verständlich zusammengeführt.</p>
        </div>
      </header>

      <section className="surface-card progress-summary" aria-labelledby="progress-summary-title">
        <ProgressRing
          label="Bestandene Credits laut Planungsrechnung"
          max={progress.targetCredits}
          size={132}
          tone="success"
          value={progress.allocatedPassedCredits}
          valueLabel={<><strong>{progress.allocatedPassedCredits}</strong><small>von {progress.targetCredits} C</small></>}
        />
        <div className="progress-summary__main">
          <p className="eyebrow">Dein Stand</p>
          <h2 id="progress-summary-title">{completionTitle}</h2>
          <p>Die Planungsrechnung berücksichtigt nach Bereichsgrenzen {progress.allocatedPlannedCredits} geplante und {progress.allocatedPassedCredits} bestandene Credits.</p>
          {pendingRecognition.size ? <p>{pendingRecognition.size} {pendingRecognition.size === 1 ? "Modul ist" : "Module sind"} darin vorläufig zugeordnet.</p> : null}
          <DualProgressBar
            label="Gesamtfortschritt laut Planungsrechnung"
            max={progress.targetCredits}
            passedValue={progress.allocatedPassedCredits}
            plannedValue={progress.allocatedPlannedCredits}
          />
        </div>
        <dl className="progress-summary__facts">
          <div><dt>Bestanden</dt><dd>{progress.passedCredits} C</dd><small>vor Bereichsgrenzen</small></div>
          <div><dt>Geplant</dt><dd>{progress.plannedCredits} C</dd><small>im gesamten Plan</small></div>
          <div><dt>Notenschnitt</dt><dd>{progress.grade.average?.toFixed(2).replace(".", ",") ?? "–"}</dd><small>{progress.grade.gradedCredits} benotete C</small></div>
        </dl>
      </section>

      {progress.regulationIssues.length ? (
        <section className="progress-critical" role="alert" aria-labelledby="progress-critical-title">
          <WarningIcon />
          <div>
            <h2 id="progress-critical-title">Vor dem Abschluss klären</h2>
            <ul>{progress.regulationIssues.map((issue, index) => <li key={`${issue}-${index}`}>{issue}</li>)}</ul>
          </div>
        </section>
      ) : null}

      {review.length ? (
        <section className="surface-card progress-review" aria-labelledby="progress-review-title">
          <header>
            <div><span className="progress-section-icon"><InfoIcon /></span><div><h2 id="progress-review-title">Anrechnung zentral prüfen</h2><p>Diese Einträge zählen nicht automatisch oder benötigen eine Bestätigung.</p></div></div>
            <StatusBadge tone="warning">{review.length} {review.length === 1 ? "Modul" : "Module"}</StatusBadge>
          </header>
          <div className="progress-review__counts" aria-label="Arten offener Anrechnungshinweise">
            {progress.unassignedModuleIds.length ? <span>{progress.unassignedModuleIds.length} ohne Bereich</span> : null}
            {progress.invalidAssignmentModuleIds.length ? <span>{progress.invalidAssignmentModuleIds.length} unzulässig zugeordnet</span> : null}
            {progress.manualReviewModuleIds.length ? <span>{progress.manualReviewModuleIds.length} manuell zu prüfen</span> : null}
            {progress.duplicateModuleIds.length ? <span>{progress.duplicateModuleIds.length} mögliche Dubletten</span> : null}
          </div>
          <details>
            <summary>Betroffene Module anzeigen</summary>
            <ul className="progress-review__list">
              {review.map(({ module, reasons }) => (
                <li key={module.id}>
                  {onOpenModule ? (
                    <button onClick={() => onOpenModule(module.id)} type="button">
                      <span><strong>{module.module.name}</strong><small>{module.module.code}</small></span><ChevronRightIcon />
                    </button>
                  ) : <span><strong>{module.module.name}</strong><small>{module.module.code}</small></span>}
                  <p>{reasons.join(" · ")}</p>
                </li>
              ))}
            </ul>
          </details>
        </section>
      ) : null}

      {progress.regulationNotes.length ? (
        <details className="surface-card regulation-summary">
          <summary><span><BookIcon /><strong>Regeln kurz erklärt</strong></span><span>{progress.regulationNotes.length} Hinweise</span></summary>
          <ul>{progress.regulationNotes.map((note, index) => <li key={`${note}-${index}`}>{note}</li>)}</ul>
        </details>
      ) : null}

      {officialSources.size ? (
        <details className="surface-card regulation-summary">
          <summary><span><BookIcon /><strong>Amtliche Quellen zur Prüfungsordnung</strong></span></summary>
          <ul>{[...officialSources].map(([url, title]) => <li key={url}><OfficialSourceLink label={title} url={url} /></li>)}</ul>
        </details>
      ) : null}

      {progress.creditPools.length ? (
        <section className="progress-pools" aria-labelledby="progress-pools-title">
          <header className="section-heading"><div><p className="eyebrow">Gesamtrahmen</p><h2 id="progress-pools-title">Studienbestandteile</h2></div><p>Credits eines Bestandteils ersetzen keine fehlenden Credits in einem anderen.</p></header>
          <div className="progress-pool-grid">
            {progress.creditPools.map((pool) => {
              const recognitionPending = pool.areaIds.some((id) => pendingAreaIds.has(id));
              const complete = !recognitionPending && pool.remainingPassedCredits === 0 && pool.passedRequirementsMet;
              return (
                <article className="surface-card progress-pool" key={pool.poolId}>
                  <header><div><h3>{pool.name}</h3><p>{creditRequirement(pool.minimumCredits, pool.maximumCredits)}</p></div><StatusBadge icon={complete ? <CheckIcon /> : <InfoIcon />} tone={complete ? "success" : recognitionPending || pool.status === "OVER_MAXIMUM" ? "warning" : "info"}>{pool.status === "OVER_MAXIMUM" ? "Überbelegt" : recognitionPending ? "Anrechnung offen" : complete ? "Erfüllt" : `${pool.remainingPassedCredits} C offen`}</StatusBadge></header>
                  <DualProgressBar label={`${pool.name}: Fortschritt`} max={areaTarget(pool)} passedValue={pool.creditedPassedCredits} plannedValue={pool.creditedPlannedCredits} />
                  {pool.unknownAreaIds.length ? <p className="progress-inline-warning"><WarningIcon /> Die Regel enthält noch unbekannte Studienbereiche.</p> : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {selectedArea ? (
        <section className="progress-area-section" aria-labelledby="progress-areas-title">
          <header className="section-heading"><div><p className="eyebrow">Prüfungsordnung</p><h2 id="progress-areas-title">Studienbereiche</h2></div><p>Wähle einen Bereich, um Anforderungen, deine Module und passende nächste Schritte zu sehen.</p></header>
          <div className="progress-master-detail">
            <nav className="surface-card progress-area-nav" aria-label="Studienbereich auswählen">
              {progress.areas.map((area) => {
                const status = areaStatus(area, pendingAreaIds.has(area.areaId));
                const selected = area.areaId === selectedArea.areaId;
                return (
                  <button
                    aria-controls="progress-area-detail"
                    aria-pressed={selected}
                    className={selected ? "is-selected" : ""}
                    key={area.areaId}
                    onClick={() => setRequestedAreaId(area.areaId)}
                    type="button"
                  >
                    <span className="progress-area-nav__heading"><strong>{area.name}</strong><StatusBadge tone={status.tone}>{status.label}</StatusBadge></span>
                    <DualProgressBar aria-hidden="true" label={`${area.name}: Fortschritt`} max={areaTarget(area)} passedValue={area.creditedPassedCredits} plannedValue={area.creditedPlannedCredits} showValues={false} />
                    <span className="progress-area-nav__credits"><span>Geplant {area.plannedCredits} C</span><span>Bestanden {area.passedCredits} C</span></span>
                  </button>
                );
              })}
            </nav>

            <article className="surface-card progress-area-detail" id="progress-area-detail">
              <header className="progress-area-detail__header">
                <div><p className="eyebrow">Ausgewählter Bereich</p><h2>{selectedArea.name}</h2><p>{selectedDefinition?.description || creditRequirement(selectedArea.minimumCredits, selectedArea.maximumCredits)}</p></div>
                <StatusBadge icon={areaComplete(selectedArea) && !pendingAreaIds.has(selectedArea.areaId) ? <CheckIcon /> : <InfoIcon />} tone={areaStatus(selectedArea, pendingAreaIds.has(selectedArea.areaId)).tone}>{areaStatus(selectedArea, pendingAreaIds.has(selectedArea.areaId)).label}</StatusBadge>
              </header>
              <DualProgressBar label="Credits in diesem Bereich" max={areaTarget(selectedArea)} passedValue={selectedArea.creditedPassedCredits} plannedValue={selectedArea.creditedPlannedCredits} />
              <div className="progress-area-detail__numbers">
                <span><strong>{selectedArea.minimumCredits} C</strong> erforderlich</span>
                <span><strong>{selectedArea.remainingPlannedCredits} C</strong> noch einplanen</span>
                <span><strong>{selectedArea.remainingPassedCredits} C</strong> noch bestehen</span>
                {selectedArea.excessCredits ? <span><strong>{selectedArea.excessCredits} C</strong> über Bereichsgrenze</span> : null}
              </div>

              <AreaRequirements area={selectedArea} references={references} />
              <PlannedAreaModules modules={selectedModules} onOpenModule={onOpenModule} credits={selectedArea.moduleCredits} />
              <CatalogSuggestions
                areaId={selectedArea.areaId}
                modules={suggestions}
                onAddModule={onAddModule}
                onBrowseArea={onBrowseArea}
                totalCount={suggestions.length}
              />
            </article>
          </div>
        </section>
      ) : null}

      <p className="legal-hint"><InfoIcon /> Diese Auswertung ist eine Planungshilfe. Verbindliche Entscheidungen trifft das zuständige Prüfungsamt anhand der aktuellen Ordnung.</p>
    </div>
  );
}

function AreaRequirements({ area, references }: { area: AreaProgress; references: readonly ModuleReference[] }) {
  const hasRules = [
    area.requiredGroups.length,
    area.moduleCountRules.length,
    area.creditLimits.length,
    area.coverageRules.length,
  ].some((count) => count > 0);
  return (
    <section className="progress-detail-section" aria-labelledby="progress-area-requirements-title">
      <header><div><h3 id="progress-area-requirements-title">Was hier erfüllt sein muss</h3><p>{hasRules ? "Die wichtigsten Auswahlregeln in Klartext." : "Für diesen Bereich gilt nur der angezeigte Creditumfang."}</p></div></header>
      {hasRules ? (
        <ul className="progress-rule-list">
          {area.requiredGroups.map((group, index) => (
            <li key={`${area.areaId}-required-${index}`}>
              <RuleState passed={group.passed} planned={group.planned} />
              <div><strong>{compactNames(group.alternatives, references)}</strong><p>{group.alternatives.length === 1 ? "Dieses Modul ist erforderlich." : "Eine dieser Optionen ist erforderlich."}</p>{group.alternatives.length > 2 ? <ModuleOptions codes={group.alternatives} references={references} /> : null}</div>
            </li>
          ))}
          {area.moduleCountRules.map((rule, index) => (
            <li key={`${area.areaId}-count-${index}`}>
              <RuleState passed={rule.passed} planned={rule.planned} />
              <div><strong>{rule.maximumCount === rule.minimumCount ? `${rule.minimumCount} passende Module` : `Mindestens ${rule.minimumCount} passende Module`}</strong><p>{rule.passedCount} bestanden · {rule.plannedCount} eingeplant · Auswahl: {compactNames(rule.codes, references)}</p><ModuleOptions codes={rule.codes} references={references} /></div>
            </li>
          ))}
          {area.creditLimits.map((limit) => (
            <li key={`${area.areaId}-limit-${limit.name}`}>
              <RuleState passed={limit.passed} planned={limit.planned} />
              <div><strong>{limit.name}: höchstens {limit.maximumCredits} C</strong><p>{limit.plannedCredits} C geplant · {limit.passedCredits} C bestanden</p></div>
            </li>
          ))}
          {area.coverageRules.map((rule, index) => (
            <li key={`${area.areaId}-coverage-${index}`}>
              <RuleState passed={rule.passed} planned={rule.planned} />
              <div><strong>{rule.minimumGroups} von {rule.totalGroups} Schwerpunkten abdecken</strong><p>Mindestens {rule.minimumCredits} C · aktuell {rule.plannedCredits} C aus {rule.plannedGroups} Schwerpunkten eingeplant</p></div>
            </li>
          ))}
        </ul>
      ) : <p className="progress-rule-empty"><CheckIcon /> Keine zusätzliche Pflichtauswahl hinterlegt.</p>}
    </section>
  );
}

function RuleState({ passed, planned }: { passed: boolean; planned: boolean }) {
  return passed
    ? <StatusBadge icon={<CheckIcon />} tone="success">Bestanden</StatusBadge>
    : planned
      ? <StatusBadge icon={<InfoIcon />} tone="info">Eingeplant</StatusBadge>
      : <StatusBadge icon={<ModulesIcon />} tone="neutral">Offen</StatusBadge>;
}

function ModuleOptions({ codes, references }: { codes: readonly string[]; references: readonly ModuleReference[] }) {
  return (
    <details className="progress-rule-options">
      <summary>Zulässige Module anzeigen</summary>
      <ul>{codes.map((code) => <li key={code}><span>{moduleName(code, references)}</span><small>{code}</small></li>)}</ul>
    </details>
  );
}

function PlannedAreaModules({
  credits,
  modules,
  onOpenModule,
}: {
  credits: Readonly<Record<string, number>>;
  modules: readonly PlannedModule[];
  onOpenModule?: (plannedModuleId: string) => void;
}) {
  return (
    <section className="progress-detail-section" aria-labelledby="progress-planned-modules-title">
      <header><div><h3 id="progress-planned-modules-title">Deine Module in diesem Bereich</h3><p>Öffne ein Modul für Details, Prüfungsergebnisse oder Korrekturen.</p></div><StatusBadge>{modules.length}</StatusBadge></header>
      {modules.length ? (
        <ul className="progress-module-list">
          {modules.map((planned) => {
            const passed = isModulePassed(planned);
            const content = <><span className="progress-module-list__copy"><strong>{planned.module.name}</strong><small>{planned.module.code} · {credits[planned.id] ?? planned.module.credits} C</small></span><StatusBadge icon={passed ? <CheckIcon /> : <InfoIcon />} tone={passed ? "success" : "info"}>{passed ? "Bestanden" : "Geplant"}</StatusBadge>{onOpenModule ? <ChevronRightIcon /> : null}</>;
            return <li key={planned.id}>{onOpenModule ? <button onClick={() => onOpenModule(planned.id)} type="button">{content}</button> : <div>{content}</div>}</li>;
          })}
        </ul>
      ) : <div className="progress-compact-empty"><ModulesIcon /><div><strong>Noch kein Modul zugeordnet</strong><p>Wähle unten ein passendes Modul oder öffne den Katalog.</p></div></div>}
    </section>
  );
}

function CatalogSuggestions({
  areaId,
  modules,
  onAddModule,
  onBrowseArea,
  totalCount,
}: {
  areaId: string;
  modules: readonly CourseModule[];
  onAddModule?: (module: CourseModule, areaId: string) => void;
  onBrowseArea?: (areaId: string) => void;
  totalCount: number;
}) {
  const visible = modules.slice(0, 6);
  return (
    <section className="progress-detail-section progress-catalog-suggestions" aria-labelledby="progress-catalog-title">
      <header><div><h3 id="progress-catalog-title">Passende Module einplanen</h3><p>Aktuelle und geprüfte Einträge stehen zuerst. Die endgültige Anrechenbarkeit richtet sich nach der Ordnung.</p></div>{onBrowseArea ? <Button onClick={() => onBrowseArea(areaId)} size="small" variant="ghost">Im Katalog öffnen</Button> : null}</header>
      {visible.length ? (
        <ul>
          {visible.map((module) => (
            <li key={module.id}>
              <div><strong>{module.name}</strong><span>{module.code} · {module.credits} C · {module.offered}{module.requiresRecognition ? " · Anrechnung prüfen" : ""}</span></div>
              {onAddModule ? <Button onClick={() => onAddModule(module, areaId)} size="small" startIcon={<PlusIcon />} variant="secondary">Einplanen</Button> : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="progress-compact-empty"><BookIcon /><div><strong>{totalCount ? "Keine weiteren Vorschläge" : "Katalog für diesen Bereich öffnen"}</strong><p>Nutze den Katalog, um alle zulässigen Module und Details zu sehen.</p></div></div>
      )}
      {totalCount > visible.length ? <p className="progress-catalog-more">{totalCount - visible.length} weitere passende Module sind im Katalog verfügbar.</p> : null}
    </section>
  );
}
