import { describe, expect, test } from "bun:test";

import { ArtifactRef } from "../src/domain/model";
import { createInitiativePlan, deriveEffectiveStatus, updateWorkItemState, closeWorkItemState } from "../src/domain/workflow";

describe("domain workflow", () => {
  test("creates a deterministic initiative plan structure", () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    expect(plan.initiative.title).toBe("Build iterate");
    expect(plan.workItems).toHaveLength(6);
    expect(plan.auditEvents).toHaveLength(7);
    expect(plan.workItems[0]?.status).toBe("ready");
    expect(plan.workItems[5]?.kind).toBe("verification");
  });

  test("derives blocked and ready states from dependencies", () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    const requirementTask = plan.workItems[0]!;
    const designTask = plan.workItems[1]!;

    expect(deriveEffectiveStatus(requirementTask, plan.workItems)).toBe("ready");
    expect(deriveEffectiveStatus(designTask, plan.workItems)).toBe("blocked");

    const completedRequirement = closeWorkItemState(
      requirementTask,
      "planner",
      "2026-03-10T11:00:00.000Z",
      false,
    );

    const updatedItems = [completedRequirement, ...plan.workItems.slice(1)];
    expect(deriveEffectiveStatus(designTask, updatedItems)).toBe("ready");
  });

  test("appends notes and artifacts while preserving transition safety", () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    const updated = updateWorkItemState(plan.workItems[0]!, {
      status: "in_progress",
      note: "Started capturing requirements.",
      artifact: new ArtifactRef({
        kind: "doc",
        value: "docs/requirements.md",
        label: "Requirements draft",
      }),
      actor: "planner",
      now: "2026-03-10T10:05:00.000Z",
    });

    expect(updated.status).toBe("in_progress");
    expect(updated.notes).toEqual(["Started capturing requirements."]);
    expect(updated.artifacts[0]?.value).toBe("docs/requirements.md");
  });
});
