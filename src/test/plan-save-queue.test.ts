import { describe, expect, it } from "vitest";
import { createStudyPlan } from "../domain/factories";
import { PlanSaveQueue } from "../services/plan-save-queue";

describe("serialisierte sichere Plan-Speicherung", () => {
  it("führt einen gleichzeitigen Autosave und Export-Flush nur einmal aus", async () => {
    const queue = new PlanSaveQueue();
    const plan = createStudyPlan({ name: "Aktuell" });
    let writes = 0;
    const write = async () => { writes += 1; };
    await Promise.all([queue.save(plan, write), queue.save(plan, write)]);
    expect(writes).toBe(1);
  });

  it("lässt einen älteren langsamen Save keinen neueren Stand überschreiben", async () => {
    const queue = new PlanSaveQueue();
    const first = createStudyPlan({ name: "Alt" });
    const second = { ...first, name: "Neu" };
    let release: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    const stored: string[] = [];
    const a = queue.save(first, async (plan) => { await waiting; stored.push(plan.name); });
    const b = queue.save(second, async (plan) => { stored.push(plan.name); });
    await Promise.resolve();
    expect(stored).toEqual([]);
    release();
    await Promise.all([a, b]);
    expect(stored).toEqual(["Alt", "Neu"]);
  });

  it("kann nach einem fehlgeschlagenen Schreibvorgang erneut speichern", async () => {
    const queue = new PlanSaveQueue();
    const plan = createStudyPlan();
    await expect(queue.save(plan, async () => { throw new Error("Datenträger voll"); })).rejects.toThrow("Datenträger voll");
    let saved = false;
    await queue.save(plan, async () => { saved = true; });
    expect(saved).toBe(true);
  });
});
