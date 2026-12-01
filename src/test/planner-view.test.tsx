// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PlanView } from "../app/PlanView";
import { createStudyPlan } from "../domain/factories";

afterEach(cleanup);

it("lässt bei einem importierten Plan ohne Semester das erste Semester anlegen", () => {
  const plan = { ...createStudyPlan(), semesters: [] };
  const onAddSemester = vi.fn();
  const onCatalogOpenChange = vi.fn();
  render(<PlanView
    catalogModules={[]}
    catalogOpen
    layout="LIST"
    onLayoutChange={vi.fn()}
    boardDensity="standard"
    onBoardDensityChange={vi.fn()}
    onAddModule={vi.fn()}
    onAddSemester={onAddSemester}
    onCatalogOpenChange={onCatalogOpenChange}
    onDeleteSemester={vi.fn()}
    onEditSemester={vi.fn()}
    onMoveModule={vi.fn()}
    onMoveSemester={vi.fn()}
    onNotice={vi.fn()}
    onOpenAssessment={vi.fn()}
    onRemoveModule={vi.fn()}
    onUpdateModule={vi.fn()}
    plan={plan}
    programme={null}
  />);

  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Erstes Semester anlegen" }));
  expect(onAddSemester).toHaveBeenCalledExactlyOnceWith(null);
  expect(onCatalogOpenChange).toHaveBeenCalledExactlyOnceWith(false);
});
