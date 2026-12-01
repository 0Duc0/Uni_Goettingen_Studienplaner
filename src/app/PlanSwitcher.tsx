import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { PlanSummary } from "../services/storage";
import { CheckIcon, ChevronDownIcon, EditIcon, FileTextIcon, GraduationCapIcon, PlusIcon, UploadIcon } from "../ui/icons";
import "./plan-management.css";

interface PlanSwitcherProps {
  planId: string; name: string; plans: readonly PlanSummary[]; busy?: boolean;
  onSwitch: (id: string) => void; onRename: () => void; onEdit: () => void;
  onDuplicate: () => void; onRules: () => void; onCreate: () => void; onImport: () => void;
}

function enabledMenuItems(menu: HTMLDivElement | null): HTMLButtonElement[] {
  return Array.from(menu?.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]:not(:disabled)') ?? []);
}

export function PlanSwitcher({ planId, name, plans, busy, onSwitch, onRename, onEdit, onDuplicate, onRules, onCreate, onImport }: PlanSwitcherProps) {
  const [open, setOpen] = useState<"selected" | "first" | "last" | false>(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const items = enabledMenuItems(menu.current);
    const firstItem = open === "last"
      ? items[items.length - 1]
      : open === "selected"
        ? items.find((item) => item.getAttribute("aria-checked") === "true") ?? items[0]
        : items[0];
    firstItem?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => setOpen(false), [busy, planId]);
  const closeAndFocusTrigger = () => { setOpen(false); trigger.current?.focus(); };
  const run = (action: () => void) => { closeAndFocusTrigger(); action(); };
  const keyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeAndFocusTrigger(); return; }
    if (event.key === "Tab") { closeAndFocusTrigger(); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = enabledMenuItems(menu.current);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
    items[next]?.focus();
  };
  return <div className="plan-switcher" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} ref={root}>
    <button aria-controls={open ? id : undefined} aria-expanded={Boolean(open)} aria-haspopup="menu" aria-label={`Studienplan verwalten: ${name}`} className="plan-switcher__trigger" disabled={busy} onClick={() => setOpen((value) => value ? false : "selected")} onKeyDown={(event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const position = event.key === "ArrowUp" ? "last" : "first";
      if (open) {
        const items = enabledMenuItems(menu.current);
        items[position === "last" ? items.length - 1 : 0]?.focus();
      } else {
        setOpen(position);
      }
    }} ref={trigger} type="button"><strong>{name}</strong><ChevronDownIcon /></button>
    {open ? <div aria-label="Studienpläne" className="plan-switcher__menu" id={id} onKeyDown={keyboard} ref={menu} role="menu">
      <p className="plan-switcher__caption">Studienplan wechseln</p>
      <div className="plan-switcher__plans">{plans.map((plan) => <button aria-checked={plan.id === planId} disabled={!plan.isValid} key={plan.id} onClick={() => run(() => onSwitch(plan.id))} role="menuitemradio" tabIndex={-1} type="button"><span className="plan-switcher__check">{plan.id === planId ? <CheckIcon /> : null}</span><span><strong>{plan.name}</strong><small>{plan.isValid ? `${plan.semesterCount} Semester · ${plan.totalCredits} C geplant` : "Kann nicht geladen werden"}</small></span></button>)}</div>
      <div className="plan-switcher__separator" role="separator" />
      <button onClick={() => run(onRename)} role="menuitem" tabIndex={-1} type="button"><EditIcon /><span>Umbenennen …</span></button>
      <button onClick={() => run(onDuplicate)} role="menuitem" tabIndex={-1} type="button"><FileTextIcon /><span>Kopie erstellen</span></button>
      <button onClick={() => run(onEdit)} role="menuitem" tabIndex={-1} type="button"><EditIcon /><span>Plan bearbeiten …</span></button>
      <button onClick={() => run(onRules)} role="menuitem" tabIndex={-1} type="button"><GraduationCapIcon /><span>Studienordnung und Profil …</span></button>
      <div className="plan-switcher__separator" role="separator" />
      <button onClick={() => run(onCreate)} role="menuitem" tabIndex={-1} type="button"><PlusIcon /><span>Neuer Studienplan …</span></button>
      <button onClick={() => run(onImport)} role="menuitem" tabIndex={-1} type="button"><UploadIcon /><span>Plan importieren …</span></button>
    </div> : null}
  </div>;
}
