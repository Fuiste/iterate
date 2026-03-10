import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

import { runCli } from "../src/cli-runner";
import { createTempWorkspace, removeTempWorkspace } from "./helpers";

describe("cli integration", () => {
  let workspace = "";

  beforeEach(async () => {
    workspace = await createTempWorkspace();
  });

  afterEach(async () => {
    await removeTempWorkspace(workspace);
  });

  test("initializes workspace and installs agent instructions", async () => {
    const result = await runCli(["init", "--json"], workspace);
    const agentsFile = await readFile(`${workspace}/AGENTS.md`, "utf8");

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('"initialized": true');
    expect(agentsFile).toContain("Iterate Agent Workflow");
  });

  test("plans, claims, updates, closes, and inspects board state", async () => {
    const plan = await runCli(
      [
        "plan",
        "--title",
        "Build iterate",
        "--prompt",
        "Create a local-first issue tracker for async agents.",
        "--actor",
        "planner",
        "--json",
      ],
      workspace,
    );

    const createdBoard = JSON.parse(plan.stdout) as {
      readonly items: ReadonlyArray<{ readonly workItem: { readonly id: string } }>;
    };
    const firstWorkItemId = createdBoard.items[0]!.workItem.id;

    const ready = await runCli(["ready", "--json"], workspace);
    const claim = await runCli(["claim", firstWorkItemId, "--actor", "agent-one", "--json"], workspace);
    const update = await runCli(
      [
        "update",
        firstWorkItemId,
        "--status",
        "blocked",
        "--note",
        "Waiting on a design review.",
        "--json",
      ],
      workspace,
    );
    const close = await runCli(
      ["close", firstWorkItemId, "--verified", "--note", "Requirements approved.", "--json"],
      workspace,
    );
    const board = await runCli(["board", "--json"], workspace);

    expect(plan.exitCode).toBe(0);
    expect(JSON.parse(ready.stdout)).toHaveLength(1);
    expect(JSON.parse(claim.stdout).status).toBe("in_progress");
    expect(JSON.parse(update.stdout).status).toBe("blocked");
    expect(JSON.parse(close.stdout).status).toBe("verified");
    expect(JSON.parse(board.stdout)[0].items[0].effectiveStatus).toBe("verified");
  });
});
