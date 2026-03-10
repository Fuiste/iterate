import { readFile, writeFile } from "node:fs/promises";

import { Effect } from "effect";

const beginMarker = "<!-- iterate:begin -->";
const endMarker = "<!-- iterate:end -->";

const instructionBlock = () => `${beginMarker}
# Iterate Agent Workflow

Use \`@fuiste/iterate\` to coordinate long-running work in this repository.

## Startup

1. Run \`iterate init --json\` if the workspace has not been initialized yet.
2. Run \`iterate ready --json\` to discover work that is ready to start.
3. Claim exactly one task before editing code: \`iterate claim <task-id> --actor <agent-name> --json\`.

## During Work

- Record notable decisions with \`iterate update <task-id> --note "..." --actor <agent-name> --json\`.
- Move task state explicitly when necessary with \`iterate update <task-id> --status blocked|ready|in_progress --actor <agent-name> --json\`.
- Attach evidence with \`iterate update <task-id> --artifact-kind file --artifact-value path/to/file --artifact-label "evidence" --actor <agent-name> --json\`.

## Completion

- Mark work complete with \`iterate close <task-id> --actor <agent-name> --json\`.
- Use \`--verified\` when the task has been verified against initiative expectations.
- Review the board at any time with \`iterate board --json\` or \`iterate ui\`.

## Planning

- Create new initiatives from a prompt with \`iterate plan --title "..." --prompt "..." --actor <planner> --json\`.
- The planner should include required documentation deliverables, implementation work, tests, and verification gates.
${endMarker}
`;

export const installAgentInstructions = (agentsPath: string) =>
  Effect.tryPromise({
    try: async () => {
      const existing = await readFile(agentsPath, "utf8").catch(() => "");
      const block = instructionBlock();

      const next = existing.includes(beginMarker) && existing.includes(endMarker)
        ? existing.replace(new RegExp(`${beginMarker}[\\s\\S]*?${endMarker}`, "m"), block.trimEnd())
        : `${existing.trimEnd()}${existing.length > 0 ? "\n\n" : ""}${block}`;

      await writeFile(agentsPath, `${next.trimEnd()}\n`, "utf8");
      return {
        path: agentsPath,
        updated: true,
      };
    },
    catch: (cause) => new Error(`Unable to install AGENTS.md instructions: ${String(cause)}`),
  });
