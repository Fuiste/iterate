import type { InitiativeBoard, WorkItem } from "../domain/model";

const renderWorkItemLine = (workItem: WorkItem): string =>
  `- [${workItem.status}] ${workItem.title} (${workItem.kind}) ${workItem.id}`;

export const renderBoardsText = (boards: ReadonlyArray<InitiativeBoard>): string =>
  boards
    .map((board) => {
      const lines = [
        `Initiative: ${board.initiative.title}`,
        `Prompt: ${board.initiative.prompt}`,
        ...board.items.map(
          (item) =>
            `- [${item.effectiveStatus}] ${item.workItem.title} (${item.workItem.kind}) ${item.workItem.id}`,
        ),
      ];
      return lines.join("\n");
    })
    .join("\n\n");

export const renderReadyText = (workItems: ReadonlyArray<WorkItem>): string =>
  workItems.map(renderWorkItemLine).join("\n");

export const renderHelp = (): string => `
iterate commands

  iterate init [--json]
  iterate plan --title "..." --prompt "..." [--actor planner] [--json]
  iterate plan --title "..." --file prompt.md [--actor planner] [--json]
  iterate ready [--json]
  iterate claim <task-id> [--actor cursor-agent] [--json]
  iterate update <task-id> [--status ready|blocked|in_progress|done|verified] [--note "..."]
                 [--artifact-kind file|doc|test|link --artifact-value value --artifact-label label]
                 [--actor cursor-agent] [--json]
  iterate close <task-id> [--verified] [--note "..."] [--actor cursor-agent] [--json]
  iterate board [--json]
  iterate ui [--port 3000]
  iterate install-agent-instructions [--json]
`.trim();
