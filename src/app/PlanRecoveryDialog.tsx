import { useEffect, useState } from "react";
import { listRecoverySnapshots, type PlanSummary, type RecoverySnapshotSummary } from "../services/storage";
import { Button, Modal } from "../ui";

interface PlanRecoveryDialogProps {
  readonly busy: boolean;
  readonly plans: readonly PlanSummary[];
  readonly onClose: () => void;
  readonly onRestore: (planId: string, snapshotId: string) => void;
}

const snapshotDate = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" });

export function PlanRecoveryDialog({ busy, plans, onClose, onRestore }: PlanRecoveryDialogProps) {
  const [selectedId, setSelectedId] = useState(plans[0]?.id ?? "");
  const [result, setResult] = useState<{
    planId: string;
    snapshots: readonly RecoverySnapshotSummary[];
    error?: string;
  } | null>(null);
  const selectedPlan = plans.find((plan) => plan.id === selectedId) ?? plans[0];
  const planId = selectedPlan?.id;

  useEffect(() => {
    if (!planId) return;
    let active = true;
    listRecoverySnapshots(planId).then(
      (snapshots) => { if (active) setResult({ planId, snapshots }); },
      (error: unknown) => {
        if (active) setResult({ planId, snapshots: [], error: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => { active = false; };
  }, [planId]);

  const current = result?.planId === planId ? result : null;
  const close = () => { if (!busy) onClose(); };

  return (
    <Modal
      description="Wähle einen gelöschten oder beschädigten Studienplan und einen gespeicherten Stand."
      footer={<Button disabled={busy} onClick={close} variant="ghost">Schließen</Button>}
      onClose={close}
      open
      title="Pläne wiederherstellen"
    >
      <div className="form-field">
        <label htmlFor="recovery-plan">Studienplan</label>
        <select disabled={busy} id="recovery-plan" value={planId ?? ""} onChange={(event) => setSelectedId(event.currentTarget.value)}>
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.isDeleted ? `${plan.name} (gelöscht)` : `Beschädigter Studienplan (${plan.id.slice(-8)})`}
            </option>
          ))}
        </select>
      </div>
      {planId && !current ? <p role="status">Wiederherstellungspunkte werden geladen …</p> : null}
      {current?.error ? <p role="alert">{current.error}</p> : null}
      {current && !current.error && !current.snapshots.length ? <p role="status">Für diesen Plan ist kein Wiederherstellungspunkt verfügbar.</p> : null}
      {planId && current?.snapshots.length ? (
        <div className="recovery-list">
          {current.snapshots.map((snapshot) => (
            <div key={snapshot.id}>
              <strong>{snapshotDate.format(new Date(snapshot.createdAt))}</strong>
              <Button disabled={busy} onClick={() => onRestore(planId, snapshot.id)} size="small" variant="secondary">Wiederherstellen</Button>
            </div>
          ))}
        </div>
      ) : null}
    </Modal>
  );
}
