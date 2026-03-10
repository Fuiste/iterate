import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const createTempWorkspace = async (): Promise<string> =>
  mkdtemp(join(tmpdir(), "iterate-test-"));

export const removeTempWorkspace = async (workspace: string): Promise<void> => {
  await rm(workspace, { recursive: true, force: true });
};
