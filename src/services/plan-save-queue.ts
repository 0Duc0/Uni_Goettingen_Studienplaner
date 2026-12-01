import type { StudyPlan } from "../domain/models";

/** Serializes writes and coalesces simultaneous requests for the same snapshot. */
export class PlanSaveQueue {
  private tail: Promise<void> = Promise.resolve();
  private readonly pending = new Map<StudyPlan, Promise<void>>();

  save(plan: StudyPlan, write: (plan: StudyPlan) => Promise<void>): Promise<void> {
    const existing = this.pending.get(plan);
    if (existing) return existing;
    const operation = this.tail.catch(() => undefined).then(() => write(plan));
    this.tail = operation;
    this.pending.set(plan, operation);
    void operation.then(
      () => this.pending.delete(plan),
      () => this.pending.delete(plan),
    );
    return operation;
  }
}
