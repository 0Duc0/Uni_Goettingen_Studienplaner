import { StatusBadge } from "../ui";
import { CheckIcon, SaveIcon, WarningIcon } from "../ui/icons";
import type { SaveStatus } from "./usePlanEditor";

export function SaveIndicator({ status, error }: { status: SaveStatus; error: string | null }) {
  if (status === "error") return <StatusBadge aria-atomic="true" aria-live="polite" role="status" title={error ?? undefined} tone="danger"><WarningIcon /> Speicherfehler</StatusBadge>;
  if (status === "saving") return <StatusBadge aria-atomic="true" aria-live="polite" role="status" tone="info"><SaveIcon /> Wird gespeichert …</StatusBadge>;
  if (status === "dirty") return <StatusBadge aria-atomic="true" aria-live="polite" role="status" tone="warning">Nicht gespeichert</StatusBadge>;
  return <StatusBadge aria-atomic="true" aria-live="polite" role="status" tone="success"><CheckIcon /> Lokal gespeichert</StatusBadge>;
}
