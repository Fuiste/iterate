import { mkdir, readFile } from "node:fs/promises";

import { Effect } from "effect";

import {
  claimWorkItem,
  closeWorkItem,
  createInitiativeFromPrompt,
  initializeWorkspace,
  listBoard,
  listReadyWork,
  updateWorkItem,
} from "./application/service";
import { makeSqliteRepositoryLayer } from "./backend/sqlite";
import { type ArtifactKind, ArtifactRef, makeWorkItemId, type Status } from "./domain/model";
import { installAgentInstructions } from "./docs/agents";
import { workspacePaths } from "./docs/workspace";
import { parseArgs, readBooleanFlag, readStringFlag } from "./commands/parser";
import { renderBoardsText, renderHelp, renderReadyText } from "./commands/render";
import { startUiServer } from "./ui/server";

export interface CliRunResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly server?: Bun.Server<unknown>;
}

const defaultActor = process.env.ITERATE_ACTOR ?? "cursor-agent";

const getLayer = (cwd: string) => makeSqliteRepositoryLayer({ cwd });

const runEffect = <A>(cwd: string, effect: Effect.Effect<A, unknown, any>) =>
  Effect.runPromise(Effect.provide(effect as Effect.Effect<A, unknown, never>, getLayer(cwd)));

const ensureInitializedForCommand = async (cwd: string): Promise<void> => {
  const paths = workspacePaths(cwd);
  await mkdir(paths.iterateDir, { recursive: true });
  await runEffect(cwd, initializeWorkspace);
};

const requireString = (value: string | undefined, message: string): string => {
  if (!value) {
    throw new Error(message);
  }

  return value;
};

const asJson = (value: unknown): string => JSON.stringify(value, null, 2);

const parseStatus = (value: string | undefined): Status | undefined => {
  if (!value) {
    return undefined;
  }

  const allowed: ReadonlyArray<Status> = [
    "planned",
    "ready",
    "in_progress",
    "blocked",
    "done",
    "verified",
  ];

  if (!allowed.includes(value as Status)) {
    throw new Error(`Invalid status: ${value}`);
  }

  return value as Status;
};

const parseArtifact = (
  args: ReturnType<typeof parseArgs>,
): ArtifactRef | undefined => {
  const kind = readStringFlag(args, "artifact-kind") as ArtifactKind | undefined;
  const value = readStringFlag(args, "artifact-value");
  const label = readStringFlag(args, "artifact-label");

  if (!kind && !value && !label) {
    return undefined;
  }

  if (!kind || !value) {
    throw new Error("Artifacts require both --artifact-kind and --artifact-value.");
  }

  return new ArtifactRef({
    kind,
    value,
    ...(label ? { label } : {}),
  });
};

export const runCli = async (
  argv: ReadonlyArray<string>,
  cwd = process.cwd(),
): Promise<CliRunResult> => {
  const args = parseArgs(argv);
  const asMachineJson = readBooleanFlag(args, "json");
  const actor = readStringFlag(args, "actor") ?? defaultActor;

  try {
    switch (args.command) {
      case undefined:
      case "help":
      case "--help":
        return { exitCode: 0, stdout: renderHelp(), stderr: "" };
      case "init": {
        const paths = workspacePaths(cwd);
        await mkdir(paths.iterateDir, { recursive: true });
        await runEffect(cwd, initializeWorkspace);
        const instructions = await Effect.runPromise(installAgentInstructions(paths.agentsFile));
        const result = {
          iterateDir: paths.iterateDir,
          databaseFile: paths.databaseFile,
          agentsFile: instructions.path,
          initialized: true,
        };

        return {
          exitCode: 0,
          stdout: asMachineJson
            ? asJson(result)
            : `Initialized iterate workspace at ${paths.iterateDir}`,
          stderr: "",
        };
      }
      case "install-agent-instructions": {
        const paths = workspacePaths(cwd);
        const result = await Effect.runPromise(installAgentInstructions(paths.agentsFile));
        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(result) : `Updated ${result.path}`,
          stderr: "",
        };
      }
      case "plan": {
        await ensureInitializedForCommand(cwd);
        const title = requireString(readStringFlag(args, "title"), "Missing --title.");
        const inlinePrompt = readStringFlag(args, "prompt");
        const promptFile = readStringFlag(args, "file");
        const prompt = inlinePrompt ?? (promptFile ? await readFile(`${cwd}/${promptFile}`, "utf8") : undefined);
        const board = await runEffect(
          cwd,
          createInitiativeFromPrompt({
            title,
            prompt: requireString(prompt, "Provide --prompt or --file."),
            actor,
          }),
        );

        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(board) : renderBoardsText([board]),
          stderr: "",
        };
      }
      case "ready": {
        await ensureInitializedForCommand(cwd);
        const workItems = await runEffect(cwd, listReadyWork);
        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(workItems) : renderReadyText(workItems),
          stderr: "",
        };
      }
      case "claim": {
        await ensureInitializedForCommand(cwd);
        const workItemId = requireString(args.positionals[0], "Missing task id.");
        const result = await runEffect(
          cwd,
          claimWorkItem({
            workItemId: makeWorkItemId(workItemId),
            actor,
          }),
        );

        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(result) : `Claimed ${result.id}`,
          stderr: "",
        };
      }
      case "update": {
        await ensureInitializedForCommand(cwd);
        const workItemId = requireString(args.positionals[0], "Missing task id.");
        const status = parseStatus(readStringFlag(args, "status"));
        const note = readStringFlag(args, "note");
        const artifact = parseArtifact(args);
        const result = await runEffect(
          cwd,
          updateWorkItem({
            workItemId: makeWorkItemId(workItemId),
            actor,
            ...(status ? { status } : {}),
            ...(note ? { note } : {}),
            ...(artifact ? { artifact } : {}),
          }),
        );

        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(result) : `Updated ${result.id}`,
          stderr: "",
        };
      }
      case "close": {
        await ensureInitializedForCommand(cwd);
        const workItemId = requireString(args.positionals[0], "Missing task id.");
        const note = readStringFlag(args, "note");
        const result = await runEffect(
          cwd,
          closeWorkItem({
            workItemId: makeWorkItemId(workItemId),
            actor,
            verified: readBooleanFlag(args, "verified"),
            ...(note ? { note } : {}),
          }),
        );

        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(result) : `Closed ${result.id} as ${result.status}`,
          stderr: "",
        };
      }
      case "board": {
        await ensureInitializedForCommand(cwd);
        const boards = await runEffect(cwd, listBoard());
        return {
          exitCode: 0,
          stdout: asMachineJson ? asJson(boards) : renderBoardsText(boards),
          stderr: "",
        };
      }
      case "ui": {
        await ensureInitializedForCommand(cwd);
        const portFlag = readStringFlag(args, "port");
        const port = portFlag ? Number.parseInt(portFlag, 10) : 3000;
        const server = await Effect.runPromise(
          startUiServer({
            port,
            loadBoards: () => runEffect(cwd, listBoard()),
          }),
        );

        return {
          exitCode: 0,
          stdout: `Iterate UI running at http://localhost:${server.port}`,
          stderr: "",
          server,
        };
      }
      default:
        return {
          exitCode: 1,
          stdout: "",
          stderr: `Unknown command: ${args.command}\n\n${renderHelp()}`,
        };
    }
  } catch (error) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error),
    };
  }
};
