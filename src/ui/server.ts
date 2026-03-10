import { Effect } from "effect";

import type { InitiativeBoard } from "../domain/model";

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const renderBoard = (board: InitiativeBoard): string => {
  const columns = ["ready", "in_progress", "blocked", "done", "verified"] as const;
  const groups = new Map(columns.map((column) => [column, board.items.filter((item) => item.effectiveStatus === column)]));

  const columnMarkup = columns
    .map((column) => {
      const items = groups.get(column) ?? [];
      const cards = items
        .map(
          ({ workItem }) => `
            <article class="card">
              <header>
                <strong>${escapeHtml(workItem.title)}</strong>
                <span>${escapeHtml(workItem.kind)}</span>
              </header>
              <p>${escapeHtml(workItem.description)}</p>
              <footer>
                <code>${escapeHtml(workItem.id)}</code>
                <span>${escapeHtml(workItem.claim?.actor ?? "unclaimed")}</span>
              </footer>
            </article>
          `,
        )
        .join("");

      return `
        <section class="column">
          <h3>${escapeHtml(column)} (${items.length})</h3>
          ${cards || `<p class="empty">No items.</p>`}
        </section>
      `;
    })
    .join("");

  return `
    <section class="board">
      <h2>${escapeHtml(board.initiative.title)}</h2>
      <p>${escapeHtml(board.initiative.prompt)}</p>
      <div class="columns">${columnMarkup}</div>
    </section>
  `;
};

export const renderApp = (boards: ReadonlyArray<InitiativeBoard>): string => `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Iterate Board</title>
    <style>
      body { font-family: Inter, ui-sans-serif, system-ui, sans-serif; margin: 0; background: #111827; color: #f3f4f6; }
      main { padding: 24px; display: grid; gap: 24px; }
      h1, h2, h3, p { margin-top: 0; }
      .columns { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
      .column { background: #1f2937; border: 1px solid #374151; border-radius: 12px; padding: 16px; }
      .card { background: #0f172a; border: 1px solid #334155; border-radius: 10px; padding: 12px; margin-bottom: 12px; }
      .card header, .card footer { display: flex; justify-content: space-between; gap: 8px; }
      .card footer, code, span { color: #cbd5e1; font-size: 12px; }
      .empty { color: #94a3b8; }
      .hero { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
      a { color: #93c5fd; }
    </style>
  </head>
  <body>
    <main>
      <section class="hero">
        <div>
          <h1>Iterate Project Status</h1>
          <p>Lightweight local visualization for initiatives, ready tasks, blockers, and verification state.</p>
        </div>
        <a href="/api/board">JSON</a>
      </section>
      ${boards.map(renderBoard).join("") || "<p>No initiatives yet.</p>"}
    </main>
  </body>
</html>
`;

export interface UiServerOptions {
  readonly port: number;
  readonly loadBoards: () => Promise<ReadonlyArray<InitiativeBoard>>;
}

export const startUiServer = (options: UiServerOptions) =>
  Effect.sync(() =>
    Bun.serve({
      port: options.port,
      routes: {
        "/": async () => new Response(renderApp(await options.loadBoards()), {
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        "/api/board": async () => Response.json(await options.loadBoards()),
      },
    }),
  );
