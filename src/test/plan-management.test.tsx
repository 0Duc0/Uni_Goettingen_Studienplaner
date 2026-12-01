// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { PlanSwitcher } from "../app/PlanSwitcher";
import { PlanDetailsDialog, copyPlanName } from "../app/PlanDetailsDialog";
import { createStudyPlan } from "../domain/factories";
import { Modal } from "../ui";

afterEach(cleanup);
const plans = [{ id: "a", name: "Mein Plan", semesterCount: 6, totalCredits: 30, isValid: true, updatedAt: "2026-11-07" }, { id: "b", name: "Alternative", semesterCount: 6, totalCredits: 60, isValid: true, updatedAt: "2026-11-07" }];
const actions = () => ({ onSwitch: vi.fn(), onRename: vi.fn(), onEdit: vi.fn(), onDuplicate: vi.fn(), onRules: vi.fn(), onCreate: vi.fn(), onImport: vi.fn() });

describe("Direkte Planverwaltung", () => {
  it("wechselt Pläne und schließt das Menü nach einer Auswahl", () => {
    const callbacks = actions();
    render(<PlanSwitcher name="Mein Plan" planId="a" plans={plans} {...callbacks} />);
    fireEvent.click(screen.getByRole("button", { name: "Studienplan verwalten: Mein Plan" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Alternative/ }));
    expect(callbacks.onSwitch).toHaveBeenCalledWith("b");
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it("erreicht Kopieren und Umbenennen direkt am Plannamen", () => {
    const callbacks = actions();
    render(<PlanSwitcher name="Mein Plan" planId="a" plans={plans} {...callbacks} />);
    const trigger = screen.getByRole("button", { name: "Studienplan verwalten: Mein Plan" });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Kopie erstellen" }));
    expect(callbacks.onDuplicate).toHaveBeenCalledOnce();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Umbenennen …" }));
    expect(callbacks.onRename).toHaveBeenCalledOnce();
  });
  it("bedient das Planmenü mit der Tastatur und kehrt mit Escape zurück", () => {
    render(<PlanSwitcher name="Mein Plan" planId="a" plans={plans} {...actions()} />);
    const trigger = screen.getByRole("button", { name: "Studienplan verwalten: Mein Plan" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it("öffnet das Ende per Pfeil nach oben und bleibt ohne gespeicherte Pläne bedienbar", () => {
    render(<PlanSwitcher name="Mein Plan" planId="a" plans={[]} {...actions()} />);
    const trigger = screen.getByRole("button", { name: "Studienplan verwalten: Mein Plan" });
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    const importItem = screen.getByRole("menuitem", { name: "Plan importieren …" });
    expect(document.activeElement).toBe(importItem);
    fireEvent.keyDown(importItem, { key: "Home" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Umbenennen …" }));
  });
  it("speichert eine Umbenennung ohne Studienbeginn oder Modulwerte zu ändern", () => {
    const original = createStudyPlan({ name: "Original" });
    const save = vi.fn();
    render(<PlanDetailsDialog plan={original} mode="rename" onClose={vi.fn()} onSave={save} />);
    fireEvent.change(screen.getByLabelText("Name des Studienplans"), { target: { value: "  Mein neuer Plan  " } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(save).toHaveBeenCalledWith({ name: "Mein neuer Plan" });
    expect(original.name).toBe("Original");
  });
  it("verhindert leere Namen und erzeugt eindeutige Kopienamen", () => {
    render(<PlanDetailsDialog plan={createStudyPlan({ name: "Original" })} mode="rename" onClose={vi.fn()} onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Name des Studienplans"), { target: { value: "   " } });
    expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
    expect(copyPlanName("Plan", ["Plan (Kopie)", "Plan (Kopie 2)"])).toBe("Plan (Kopie 3)");
    const base = "🌿".repeat(120);
    const first = copyPlanName(base, []);
    const second = copyPlanName(base, [first]);
    expect([...first]).toHaveLength(120);
    expect([...second]).toHaveLength(120);
    expect(second.endsWith(" (Kopie 2)")).toBe(true);
    fireEvent.change(screen.getByLabelText("Name des Studienplans"), { target: { value: "X".repeat(121) } });
    expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("schließt gestapelte Dialoge einzeln und gibt den Fokus an den Auslöser zurück", async () => {
    function Dialogs() {
      const [outer, setOuter] = useState(false);
      const [inner, setInner] = useState(false);
      return <>
        <button onClick={() => setOuter(true)} type="button">Öffnen</button>
        <Modal onClose={() => setOuter(false)} open={outer} title="Erster Dialog">
          <button onClick={() => setInner(true)} type="button">Zweiter Dialog öffnen</button>
        </Modal>
        <Modal onClose={() => setInner(false)} open={inner} title="Zweiter Dialog">Inhalt</Modal>
      </>;
    }

    render(<Dialogs />);
    const outerTrigger = screen.getByRole("button", { name: "Öffnen" });
    outerTrigger.focus();
    fireEvent.click(outerTrigger);
    const innerTrigger = screen.getByRole("button", { name: "Zweiter Dialog öffnen" });
    innerTrigger.focus();
    fireEvent.click(innerTrigger);
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Zweiter Dialog" }).contains(document.activeElement)).toBe(true);
    });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Zweiter Dialog" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Erster Dialog" })).toBeTruthy();
    expect(document.activeElement).toBe(innerTrigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(outerTrigger);
  });
});
