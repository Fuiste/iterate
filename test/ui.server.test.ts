import { afterEach, describe, expect, test } from "bun:test";
import { Effect } from "effect";

import { createInitiativePlan } from "../src/domain/workflow";
import { renderApp, startUiServer } from "../src/ui/server";

describe("ui server", () => {
  const servers: Array<Bun.Server<unknown>> = [];

  afterEach(() => {
    for (const server of servers.splice(0)) {
      server.stop(true);
    }
  });

  test("renders board content into HTML", () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    const html = renderApp([
      {
        initiative: plan.initiative,
        items: plan.workItems.map((workItem) => ({
          workItem,
          effectiveStatus: workItem.status,
        })),
      },
    ]);

    expect(html).toContain("Iterate Project Status");
    expect(html).toContain("Build iterate");
  });

  test("serves both html and json routes", async () => {
    const plan = createInitiativePlan({
      title: "Build iterate",
      prompt: "Create a local-first issue tracker for async agents.",
      actor: "planner",
      now: "2026-03-10T10:00:00.000Z",
    });

    const server = await Effect.runPromise(
      startUiServer({
        port: 0,
        loadBoards: async () => [
          {
            initiative: plan.initiative,
            items: plan.workItems.map((workItem) => ({
              workItem,
              effectiveStatus: workItem.status,
            })),
          },
        ],
      }),
    );

    servers.push(server);

    const htmlResponse = await fetch(`http://127.0.0.1:${server.port}/`);
    const jsonResponse = await fetch(`http://127.0.0.1:${server.port}/api/board`);
    const boards = (await jsonResponse.json()) as Array<{ initiative: { title: string } }>;

    expect(htmlResponse.status).toBe(200);
    expect(await htmlResponse.text()).toContain("Build iterate");
    expect(jsonResponse.status).toBe(200);
    expect(boards[0]?.initiative.title).toBe("Build iterate");
  });
});
