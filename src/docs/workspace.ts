import { mkdir } from "node:fs/promises";

import { Effect } from "effect";

export const iterateDirectoryName = ".iterate";
export const databaseFileName = "iterate.sqlite";

export const workspacePaths = (cwd: string) => ({
  root: cwd,
  iterateDir: `${cwd}/${iterateDirectoryName}`,
  databaseFile: `${cwd}/${iterateDirectoryName}/${databaseFileName}`,
  agentsFile: `${cwd}/AGENTS.md`,
});

export const ensureDirectory = (path: string) =>
  Effect.tryPromise({
    try: () => mkdir(path, { recursive: true }).then(() => undefined),
    catch: (cause) => new Error(`Unable to create directory ${path}: ${String(cause)}`),
  });
