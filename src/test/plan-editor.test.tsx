// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePlanEditor } from "../app/usePlanEditor";
import { createStudyPlan } from "../domain/factories";

describe("Speichern im Planeditor", () => {
  it("schreibt Änderungen auch dann, wenn der Flush vor dem nächsten Render startet", async () => {
    const save = vi.fn(async () => {});
    const plan = createStudyPlan({ name: "Vorher" });
    const { result } = renderHook(() => usePlanEditor({ onSave: save }));
    act(() => result.current.loadPlan(plan));

    await act(async () => {
      result.current.updateMetadata({ name: "Nachher" });
      await result.current.flush();
    });

    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: "Nachher" }));
    expect(result.current.saveStatus).toBe("saved");
  });

  it("verarbeitet eine neuere Änderung, auch wenn der vorangehende Schreibvorgang scheitert", async () => {
    let failFirst!: (error: Error) => void;
    const firstWrite = new Promise<void>((_, reject) => { failFirst = reject; });
    const save = vi.fn().mockReturnValueOnce(firstWrite).mockResolvedValue(undefined);
    const { result } = renderHook(() => usePlanEditor({ onSave: save }));
    act(() => result.current.loadPlan(createStudyPlan()));

    await act(async () => {
      result.current.updateMetadata({ name: "Zwischenstand" });
      const flush = result.current.flush();
      result.current.updateMetadata({ name: "Endstand" });
      failFirst(new Error("Schreibvorgang fehlgeschlagen"));
      await flush;
    });

    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Endstand" }));
    expect(result.current.saveStatus).toBe("saved");
  });
});
