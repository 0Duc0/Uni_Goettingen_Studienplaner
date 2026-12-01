import { useEffect, useMemo, useRef, useState } from "react";
import { professionalisationOptions } from "../domain/programme-composition";
import type { ProgrammeSelection, StudyPeriod } from "../domain/models";
import { toDomainProgramme, type ProgramDefinition } from "../services/catalog";
import { selectStudyPath } from "../services/official-study-paths";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { OfficialSourceLink } from "../ui/OfficialSourceLink";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "../ui/icons";

type CreationMode = "SINGLE" | "TWO_SUBJECT";

export interface NewPlanRequest {
  readonly name: string;
  readonly mode: CreationMode;
  readonly programme: ProgramDefinition | null;
  readonly supportingProgrammes: readonly ProgramDefinition[];
  readonly selection: ProgrammeSelection | null;
  readonly studyStart: StudyPeriod;
  readonly useRecommendedPlan: boolean;
}

export interface CreatePlanDialogProps {
  readonly open: boolean;
  readonly busy?: boolean;
  readonly programmes: readonly ProgramDefinition[];
  readonly existingNames: readonly string[];
  readonly onClose: () => void;
  readonly onCreate: (request: NewPlanRequest) => void;
}

const currentYear = new Date().getFullYear();
const MAX_PLAN_NAME_LENGTH = 120;

function uniqueName(requested: string, existing: readonly string[]): string {
  const trimmed = requested.trim() || "Mein Studienplan";
  const normalized = new Set(existing.map((name) => name.toLocaleLowerCase("de")));
  if (!normalized.has(trimmed.toLocaleLowerCase("de"))) return trimmed;
  const characters = [...trimmed];
  const withSuffix = (index: number) => {
    const suffix = ` (${index})`;
    return characters.slice(0, MAX_PLAN_NAME_LENGTH - suffix.length).join("").trimEnd() + suffix;
  };
  let index = 2;
  while (normalized.has(withSuffix(index).toLocaleLowerCase("de"))) index += 1;
  return withSuffix(index);
}

export function CreatePlanDialog({
  open,
  busy = false,
  programmes,
  existingNames,
  onClose,
  onCreate,
}: CreatePlanDialogProps) {
  const monoProgrammes = useMemo(
    () => programmes.filter((programme) => programme.kind === "MONO_PROGRAM"),
    [programmes],
  );
  const subjects = useMemo(
    () => programmes.filter((programme) => programme.kind === "SUBJECT"),
    [programmes],
  );
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<CreationMode>("SINGLE");
  const [name, setName] = useState("Mein Studienplan");
  const nameInput = useRef<HTMLInputElement>(null);
  const [programmeId, setProgrammeId] = useState("");
  const [subjectAId, setSubjectAId] = useState("");
  const [subjectBId, setSubjectBId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [monoFocusId, setMonoFocusId] = useState("");
  const [focusAId, setFocusAId] = useState("");
  const [focusBId, setFocusBId] = useState("");
  const [professionalProfileId, setProfessionalProfileId] = useState("");
  const [thesisSubjectId, setThesisSubjectId] = useState("");
  const [season, setSeason] = useState<StudyPeriod["season"]>("WINTER");
  const [year, setYear] = useState(currentYear);
  const [recommended, setRecommended] = useState(true);
  const programmeMap = useMemo(() => new Map(programmes.map((entry) => [entry.id, toDomainProgramme(entry, new Map())])), [programmes]);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setName("Mein Studienplan");
    setMode("SINGLE");
    setProgrammeId(monoProgrammes[0]?.id ?? "");
    setSubjectAId(subjects[0]?.id ?? "");
    setSubjectBId(subjects[1]?.id ?? "");
    const firstProgramme = monoProgrammes[0];
    const firstA = subjects[0];
    const firstB = subjects[1];
    setVariantId(firstProgramme?.variants?.find((entry) => entry.id === "OPTION_B_NEU")?.id ?? firstProgramme?.variants?.[0]?.id ?? "");
    setMonoFocusId(firstProgramme?.focuses?.[0]?.id ?? "");
    setFocusAId(firstA?.focuses?.[0]?.id ?? "");
    setFocusBId(firstB?.focuses?.[0]?.id ?? "");
    const options = firstA && firstB ? professionalisationOptions(programmeMap.get(firstA.id)!, programmeMap.get(firstB.id)!, programmeMap) : [];
    setProfessionalProfileId(options[0]?.id ?? "");
    setThesisSubjectId(firstA?.thesisEligible ? firstA.id : firstB?.thesisEligible ? firstB.id : "");
    setSeason("WINTER");
    setYear(currentYear);
    setRecommended(true);
  }, [open, monoProgrammes, subjects, programmeMap]);

  const programme = monoProgrammes.find((entry) => entry.id === programmeId) ?? null;
  const subjectA = subjects.find((entry) => entry.id === subjectAId) ?? null;
  const subjectB = subjects.find((entry) => entry.id === subjectBId) ?? null;
  const professionalOptions = subjectA && subjectB
    ? professionalisationOptions(programmeMap.get(subjectA.id)!, programmeMap.get(subjectB.id)!, programmeMap)
    : [];
  const selectedProfessional = professionalOptions.find((entry) => entry.id === professionalProfileId);
  const incompatible = Boolean(
    subjectA &&
      subjectB &&
      (subjectA.id === subjectB.id ||
        subjectA.incompatibleWith?.includes(subjectB.id) ||
        subjectB.incompatibleWith?.includes(subjectA.id)),
  );
  const selectedFocusA = subjectA?.focuses?.find((focus) => focus.id === focusAId);
  const selectedFocusB = subjectB?.focuses?.find((focus) => focus.id === focusBId);
  const focusIncompatible = Boolean(
    (selectedFocusA?.incompatibleSubjects ?? []).includes(subjectBId) ||
      (selectedFocusB?.incompatibleSubjects ?? []).includes(subjectAId) ||
      [selectedFocusA, selectedFocusB].some((focus) => (focus?.requiredProfessionalisationMode && focus.requiredProfessionalisationMode !== selectedProfessional?.mode) || (selectedProfessional && focus?.excludedProfessionalisationModes?.includes(selectedProfessional.mode))),
  );

  useEffect(() => {
    setVariantId(programme?.variants?.find((entry) => entry.id === "OPTION_B_NEU")?.id ?? programme?.variants?.[0]?.id ?? "");
    setMonoFocusId(programme?.focuses?.[0]?.id ?? "");
  }, [programme?.id]);
  useEffect(() => {
    setFocusAId(subjectA?.focuses?.[0]?.id ?? "");
  }, [subjectA?.id]);
  useEffect(() => {
    setFocusBId(subjectB?.focuses?.[0]?.id ?? "");
  }, [subjectB?.id]);
  useEffect(() => {
    const a = subjectA ? programmeMap.get(subjectA.id) : null;
    const b = subjectB ? programmeMap.get(subjectB.id) : null;
    const options = a && b ? professionalisationOptions(a, b, programmeMap) : [];
    setProfessionalProfileId(options[0]?.id ?? "");
    setThesisSubjectId(subjectA?.thesisEligible ? subjectA.id : subjectB?.thesisEligible ? subjectB.id : "");
  }, [programmeMap, subjectA?.id, subjectB?.id, subjectA?.thesisEligible, subjectB?.thesisEligible]);

  const stepOneValid = mode === "SINGLE" ? Boolean(programme && (!programme.focuses?.length || programme.focuses.some((focus) => focus.id === monoFocusId))) : Boolean(subjectA && subjectB && (!subjectA.focuses?.length || selectedFocusA) && (!subjectB.focuses?.length || selectedFocusB) && !incompatible && !focusIncompatible && selectedProfessional && thesisSubjectId);
  const startAllowed =
    (mode === "TWO_SUBJECT" ? [subjectA, subjectB] : [programme]).every((entry) => !entry?.startOptions?.length || entry.startOptions.includes(season));
  const isNewCohort = year > 2026 || (year === 2026 && season === "WINTER");
  const variantAllowed = mode !== "SINGLE" || variantId !== "OPTION_A_UEBERGANG" || !isNewCohort;
  const studyStart: StudyPeriod = { season, year };
  const studyPath = mode === "SINGLE" ? selectStudyPath(programme?.recommendedPlans, studyStart, variantId) : undefined;

  const submit = () => {
    if (busy || !stepOneValid || !startAllowed || !variantAllowed) return;
    const finalName = uniqueName(name, existingNames);
    if (mode === "SINGLE" && programme) {
      onCreate({
        name: finalName,
        mode,
        programme,
        supportingProgrammes: [],
        studyStart,
        useRecommendedPlan: recommended && Boolean(studyPath),
        selection: {
          mode: "SINGLE",
          programmeId: programme.id,
          revision: programme.revision,
          variantId: variantId || undefined,
          focusId: monoFocusId || undefined,
        },
      });
      return;
    }
    if (mode === "TWO_SUBJECT" && subjectA && subjectB && selectedProfessional && !incompatible && !focusIncompatible) {
      onCreate({
        name: finalName,
        mode,
        programme: null,
        supportingProgrammes: [subjectA, subjectB],
        studyStart,
        useRecommendedPlan: false,
        selection: {
          mode: "TWO_SUBJECT",
          baseProgrammeId: "goe-2fba",
          subjectAId: subjectA.id,
          subjectBId: subjectB.id,
          subjectAFocusId: focusAId || undefined,
          subjectBFocusId: focusBId || undefined,
          professionalisationMode: selectedProfessional.mode,
          professionalProfileId: selectedProfessional.id,
          thesisSubjectId,
          displayName: `${subjectA.name} + ${subjectB.name}`,
        },
      });
    }
  };

  return (
    <Modal
      closeOnBackdrop={false}
      description="Studiengang, geltende Ordnung und Profil passend zu deiner Immatrikulation festlegen. Änderungen am Plan ersetzen keinen offiziellen Ordnungswechsel."
      footer={
        <div className="wizard-footer">
          <Button
            disabled={step === 1 || busy}
            onClick={() => setStep((value) => Math.max(1, value - 1))}
            startIcon={<ChevronLeftIcon />}
            variant="ghost"
          >
            Zurück
          </Button>
          <span className="wizard-footer__step">Schritt {step} von 3</span>
          {step < 3 ? (
            <Button
              disabled={busy || (step === 1 && !stepOneValid) || (step === 2 && (!startAllowed || !variantAllowed))}
              endIcon={<ChevronRightIcon />}
              onClick={() => setStep((value) => Math.min(3, value + 1))}
              variant="primary"
            >
              Weiter
            </Button>
          ) : (
            <Button disabled={!stepOneValid || !startAllowed || !variantAllowed} loading={busy} onClick={submit} startIcon={<CheckIcon />} variant="primary">
              Studienplan anlegen
            </Button>
          )}
        </div>
      }
      onClose={() => { if (!busy) onClose(); }}
      initialFocusRef={nameInput}
      open={open}
      size="large"
      title="Neuer Studienplan"
    >
      <div className="wizard" aria-live="polite">
        {step === 1 ? (
          <section className="wizard-step">
            <div className="form-field">
              <label htmlFor="new-plan-name">Name des Studienplans</label>
              <input
                id="new-plan-name"
                maxLength={MAX_PLAN_NAME_LENGTH}
                onChange={(event) => setName(event.currentTarget.value)}
                ref={nameInput}
                value={name}
              />
            </div>
            <fieldset className="choice-cards">
              <legend>Studienmodell</legend>
              <label className={`choice-card ${mode === "SINGLE" ? "is-selected" : ""}`}>
                <input checked={mode === "SINGLE"} name="creation-mode" onChange={() => setMode("SINGLE")} type="radio" />
                <span><strong>Ein Studiengang</strong><small>Bachelor, Master oder ein anderer vollständiger Studiengang</small></span>
              </label>
              <label className={`choice-card ${mode === "TWO_SUBJECT" ? "is-selected" : ""}`}>
                <input checked={mode === "TWO_SUBJECT"} name="creation-mode" onChange={() => setMode("TWO_SUBJECT")} type="radio" />
                <span><strong>Zwei-Fächer-Bachelor</strong><small>Zwei Fächer mit Vertiefungen und Professionalisierungsbereich kombinieren</small></span>
              </label>
            </fieldset>

            {mode === "SINGLE" ? (
              <div className="form-grid">
                <div className="form-field form-field--wide">
                  <label htmlFor="programme">Studiengang</label>
                  <select id="programme" onChange={(event) => setProgrammeId(event.currentTarget.value)} value={programmeId}>
                    {monoProgrammes.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  </select>
                  {programme?.description ? <p className="field-help">{programme.description}</p> : null}
                </div>
                {programme?.variants?.length ? (
                  <div className="form-field form-field--wide">
                    <label htmlFor="variant">Studienordnung</label>
                    <select id="variant" onChange={(event) => setVariantId(event.currentTarget.value)} value={variantId}>
                      {programme.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
                    </select>
                    <p className="field-help">{programme.variants.find((variant) => variant.id === variantId)?.description}</p>
                  </div>
                ) : null}
                {programme?.focuses?.length ? <FocusSelect id="mono-focus" label="Fachliche Vertiefung" value={monoFocusId} onChange={setMonoFocusId} focuses={programme.focuses} /> : null}
              </div>
            ) : (
              <div className="form-grid">
                <SubjectSelect label="Fach A" id="subject-a" value={subjectAId} onChange={setSubjectAId} subjects={subjects} />
                <SubjectSelect label="Fach B" id="subject-b" value={subjectBId} onChange={setSubjectBId} subjects={subjects} />
                {subjectA?.focuses?.length ? <FocusSelect id="focus-a" label={`Vertiefung · ${subjectA.name}`} value={focusAId} onChange={setFocusAId} focuses={subjectA.focuses} /> : null}
                {subjectB?.focuses?.length ? <FocusSelect id="focus-b" label={`Vertiefung · ${subjectB.name}`} value={focusBId} onChange={setFocusBId} focuses={subjectB.focuses} /> : null}
                <div className="form-field form-field--wide"><label htmlFor="professional-profile">Professionalisierungsprofil</label><select id="professional-profile" onChange={(event) => setProfessionalProfileId(event.currentTarget.value)} value={professionalProfileId}>{professionalOptions.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select><p className="field-help">Das Profil legt zusätzliche Pflicht- und Wahlbereiche fest. Lehramt setzt eine passende Immatrikulation und eine zulässige Kombination voraus.</p></div>
                <div className="form-field form-field--wide"><label htmlFor="thesis-subject">Geplantes Fach der Bachelorarbeit</label><select id="thesis-subject" onChange={(event) => setThesisSubjectId(event.currentTarget.value)} value={thesisSubjectId}>{[subjectA, subjectB].filter((entry) => entry?.thesisEligible).map((entry) => <option key={entry!.id} value={entry!.id}>{entry!.name}</option>)}</select></div>
                {!professionalOptions.length ? <p className="form-error form-field--wide" role="alert">Für diese Fächer ist kein gemeinsam zulässiges Profil hinterlegt.</p> : null}
                {incompatible || focusIncompatible ? <p className="form-error form-field--wide" role="alert">Diese Kombination ist laut den hinterlegten Fachregeln nicht zulässig.</p> : null}
              </div>
            )}
          </section>
        ) : null}

        {step === 2 ? (
          <section className="wizard-step">
            <h3>Wann beginnt dein Studium?</h3>
            <p className="section-intro">Daraus berechnet der Planer die richtigen Kalendersemester und prüft Modulangebote.</p>
            <div className="form-grid form-grid--compact">
              <div className="form-field">
                <label htmlFor="start-season">Startsemester</label>
                <select id="start-season" onChange={(event) => setSeason(event.currentTarget.value as StudyPeriod["season"])} value={season}>
                  <option value="WINTER">Wintersemester</option>
                  <option value="SUMMER">Sommersemester</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="start-year">Startjahr</label>
                <select id="start-year" onChange={(event) => setYear(Number(event.currentTarget.value))} value={year}>
                  {Array.from({ length: 12 }, (_, index) => currentYear - 6 + index).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
            </div>
            {!startAllowed ? <p className="form-error" role="alert">Dieser Studiengang ist laut Datenbestand nicht zum gewählten Semester startbar.</p> : null}
            {!variantAllowed ? <p className="form-error" role="alert">Bei Studienbeginn ab WiSe 2026/27 gilt die neue Ordnung (Option B). Option A ist nur für bereits vorher eingeschriebene Studierende vorgesehen.</p> : null}
            {mode === "SINGLE" && !isNewCohort && variantId === "OPTION_B_NEU" ? <p className="field-help">Bei Studienbeginn vor dem WiSe 2026/27 gilt Option B nach dem beantragten Wechsel beim Prüfungsamt. Die Übernahme bisheriger Leistungen richtet sich nach den Wechselbestimmungen.</p> : null}
          </section>
        ) : null}

        {step === 3 ? (
          <section className="wizard-step">
            <h3>Wie soll der Plan starten?</h3>
            {studyPath ? (
              <fieldset className="choice-cards choice-cards--horizontal">
                <legend>Vorbelegung</legend>
                <label className={`choice-card ${recommended ? "is-selected" : ""}`}>
                  <input checked={recommended} name="template" onChange={() => setRecommended(true)} type="radio" />
                  <span><strong>{studyPath.name} eintragen</strong><small>Die Anlage der Prüfungsordnung bestimmt die Semester. Wahlmodule, individuelle Optionen und die Bachelorarbeit ergänzt du selbst.</small></span>
                </label>
                <label className={`choice-card ${!recommended ? "is-selected" : ""}`}>
                  <input checked={!recommended} name="template" onChange={() => setRecommended(false)} type="radio" />
                  <span><strong>Mit leerem Plan beginnen</strong><small>Du fügst jedes Modul selbst hinzu.</small></span>
                </label>
              </fieldset>
            ) : (
              <div className="summary-card"><CheckIcon /><div><strong>Leerer, flexibler Semesterplan</strong><p>Du kannst Module aus dem Katalog hinzufügen und jederzeit verschieben.</p></div></div>
            )}
            {studyPath?.sourceUrl ? <p className="field-help"><OfficialSourceLink url={studyPath.sourcePage ? `${studyPath.sourceUrl}#page=${studyPath.sourcePage}` : studyPath.sourceUrl} /></p> : null}
            <dl className="creation-summary">
              <div><dt>Name</dt><dd>{uniqueName(name, existingNames)}</dd></div>
              <div><dt>Studium</dt><dd>{mode === "SINGLE" ? programme?.name : `${subjectA?.name} + ${subjectB?.name}`}</dd></div>
              {mode === "TWO_SUBJECT" ? <div><dt>Profil</dt><dd>{selectedProfessional?.name}</dd></div> : null}
              <div><dt>Beginn</dt><dd>{season === "WINTER" ? `WiSe ${year}/${String(year + 1).slice(-2)}` : `SoSe ${year}`}</dd></div>
            </dl>
          </section>
        ) : null}
      </div>
    </Modal>
  );
}

function SubjectSelect({ label, id, value, onChange, subjects }: { label: string; id: string; value: string; onChange: (value: string) => void; subjects: readonly ProgramDefinition[] }) {
  return <div className="form-field"><label htmlFor={id}>{label}</label><select id={id} onChange={(event) => onChange(event.currentTarget.value)} value={value}>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></div>;
}

function FocusSelect({ label, id, value, onChange, focuses }: { label: string; id: string; value: string; onChange: (value: string) => void; focuses: NonNullable<ProgramDefinition["focuses"]> }) {
  return <div className="form-field"><label htmlFor={id}>{label}</label><select id={id} onChange={(event) => onChange(event.currentTarget.value)} value={value}>{focuses.map((focus) => <option key={focus.id} value={focus.id}>{focus.name}</option>)}</select></div>;
}
