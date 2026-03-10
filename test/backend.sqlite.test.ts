import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Effect } from "effect";

import { IterateRepository } from "../src/backend/repository";
import { makeSqliteRepositoryLayer } from "../src/backend/sqlite";
import { createInitiativePlan, claimWorkItemState } from "../src/domain/workflow";
import { createTempWorkspace, removeTempWorkspace } from "./helpers";

describe("sqlite repository", () => {
  let workspace = "";

  beforeEach(async () => {
    workspace = await createTempWorkspace();
  });

  afterEach(async () => {
    await removeTempWorkspace(workspace);
  });

  test("persists an initiative plan and rebuilds board state", async () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    const program = Effect.gen(function* () {
      const repository = yield* IterateRepository;
      yield* repository.ensureInitialized;
      yield* repository.createInitiativePlan(plan.initiative, plan.workItems, plan.auditEvents);
      const boards = yield* repository.buildBoard();
      return boards;
    });

    const boards = await Effect.runPromise(
      Effect.provide(program, makeSqliteRepositoryLayer({ cwd: workspace })),
    );

    expect(boards).toHaveLength(1);
    expect(boards[0]?.items[0]?.effectiveStatus).toBe("ready");
    expect(boards[0]?.items[1]?.effectiveStatus).toBe("blocked");
  });

  test("rejects a stale concurrent claim", async () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    const program = Effect.gen(function* () {
      const repository = yield* IterateRepository;
      yield* repository.ensureInitialized;
      yield* repository.createInitiativePlan(plan.initiative, plan.workItems, plan.auditEvents);

      const workItems = yield* repository.listWorkItems();
      const current = workItems[0]!;
      const claimed = claimWorkItemState(current, workItems, {
        actor: "agent-one",
        claimedAt: "2026-03-10T10:05:00.000Z",
      });

      const first = yield* repository.claimWorkItem(current.id, current.updatedAt, claimed, []);
      const second = yield* repository.claimWorkItem(current.id, current.updatedAt, claimed, []);

      return { first, second };
    });

    const result = await Effect.runPromise(
      Effect.provide(program, makeSqliteRepositoryLayer({ cwd: workspace })),
    );

    expect(result.first).toBe(true);
    expect(result.second).toBe(false);
  });
});
