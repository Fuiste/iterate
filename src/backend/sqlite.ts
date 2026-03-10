import { mkdir } from "node:fs/promises";

import { Database } from "bun:sqlite";
import { Effect, Layer } from "effect";

import { buildBoard } from "../domain/workflow";
import {
  AuditEvent,
  ArtifactRef,
  Claim,
  Initiative,
  type InitiativeBoard,
  makeWorkItemId,
  WorkItem,
  type WorkItemId,
} from "../domain/model";
import { workspacePaths } from "../docs/workspace";
import {
  IterateRepository,
  type IterateRepositoryService,
  RepositoryError,
} from "./repository";

interface SqliteRepositoryOptions {
  readonly cwd: string;
}

interface WorkItemRow {
  readonly id: string;
  readonly initiative_id: string;
  readonly parent_id: string | null;
  readonly title: string;
  readonly description: string;
  readonly kind: WorkItem["kind"];
  readonly status: WorkItem["status"];
  readonly priority: number;
  readonly blocked_by_json: string;
  readonly claim_json: string | null;
  readonly notes_json: string;
  readonly artifacts_json: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface InitiativeRow {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly status: Initiative["status"];
  readonly created_at: string;
  readonly updated_at: string;
}

const createRepositoryError = (message: string, cause?: unknown) =>
  new RepositoryError(message, cause);

const parseJson = <T>(value: string | null, fallback: T): T => {
  if (!value) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const toWorkItem = (row: WorkItemRow): WorkItem =>
  new WorkItem({
    id: makeWorkItemId(row.id),
    initiativeId: row.initiative_id,
    parentId: row.parent_id ? makeWorkItemId(row.parent_id) : undefined,
    title: row.title,
    description: row.description,
    kind: row.kind,
    status: row.status,
    priority: row.priority,
    blockedBy: parseJson<Array<WorkItemId>>(row.blocked_by_json, []).map(makeWorkItemId),
    claim: (() => {
      const claim = parseJson<Claim | null>(row.claim_json, null);
      return claim
        ? new Claim({
            actor: claim.actor,
            claimedAt: claim.claimedAt,
            ...(claim.leaseExpiresAt ? { leaseExpiresAt: claim.leaseExpiresAt } : {}),
          })
        : null;
    })(),
    notes: parseJson<Array<string>>(row.notes_json, []),
    artifacts: parseJson<Array<ArtifactRef>>(row.artifacts_json, []).map(
      (artifact) =>
        new ArtifactRef({
          kind: artifact.kind,
          value: artifact.value,
          ...(artifact.label ? { label: artifact.label } : {}),
        }),
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

const toInitiative = (row: InitiativeRow): Initiative =>
  new Initiative({
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

const createDatabase = async (cwd: string) => {
  const paths = workspacePaths(cwd);
  await mkdir(paths.iterateDir, { recursive: true });
  return new Database(paths.databaseFile, { create: true, strict: true });
};

const initializeSchema = (database: Database) => {
  database.exec(`
    CREATE TABLE IF NOT EXISTS initiatives (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS work_items (
      id TEXT PRIMARY KEY,
      initiative_id TEXT NOT NULL REFERENCES initiatives(id),
      parent_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      priority INTEGER NOT NULL,
      blocked_by_json TEXT NOT NULL,
      claim_json TEXT,
      notes_json TEXT NOT NULL,
      artifacts_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS work_items_initiative_id_idx
    ON work_items (initiative_id, priority);

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      initiative_id TEXT NOT NULL REFERENCES initiatives(id),
      work_item_id TEXT,
      actor TEXT NOT NULL,
      type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
};

const serialize = (value: unknown): string => JSON.stringify(value);

const createService = (database: Database): IterateRepositoryService => {
  const insertInitiative = database.prepare(`
    INSERT INTO initiatives (id, title, prompt, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertWorkItem = database.prepare(`
    INSERT INTO work_items (
      id, initiative_id, parent_id, title, description, kind, status, priority,
      blocked_by_json, claim_json, notes_json, artifacts_json, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAuditEvent = database.prepare(`
    INSERT INTO audit_events (
      id, initiative_id, work_item_id, actor, type, payload_json, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const selectInitiatives = database.prepare(`
    SELECT id, title, prompt, status, created_at, updated_at
    FROM initiatives
    ORDER BY created_at ASC
  `);

  const selectInitiative = database.prepare(`
    SELECT id, title, prompt, status, created_at, updated_at
    FROM initiatives
    WHERE id = ?
  `);

  const selectWorkItems = database.prepare(`
    SELECT id, initiative_id, parent_id, title, description, kind, status, priority,
           blocked_by_json, claim_json, notes_json, artifacts_json, created_at, updated_at
    FROM work_items
    WHERE (?1 IS NULL OR initiative_id = ?1)
    ORDER BY initiative_id ASC, priority ASC, created_at ASC
  `);

  const selectWorkItem = database.prepare(`
    SELECT id, initiative_id, parent_id, title, description, kind, status, priority,
           blocked_by_json, claim_json, notes_json, artifacts_json, created_at, updated_at
    FROM work_items
    WHERE id = ?
  `);

  const updateWorkItem = database.prepare(`
    UPDATE work_items
    SET parent_id = ?, title = ?, description = ?, kind = ?, status = ?, priority = ?,
        blocked_by_json = ?, claim_json = ?, notes_json = ?, artifacts_json = ?, updated_at = ?
    WHERE id = ?
  `);

  const claimWorkItem = database.prepare(`
    UPDATE work_items
    SET status = ?, claim_json = ?, notes_json = ?, artifacts_json = ?, updated_at = ?
    WHERE id = ? AND updated_at = ? AND claim_json IS NULL
  `);

  return {
    ensureInitialized: Effect.try({
      try: () => initializeSchema(database),
      catch: (cause) => createRepositoryError("Failed to initialize sqlite schema.", cause),
    }),
    createInitiativePlan: (initiative, workItems, auditEvents) =>
      Effect.try({
        try: () => {
          database.transaction(() => {
            insertInitiative.run(
              initiative.id,
              initiative.title,
              initiative.prompt,
              initiative.status,
              initiative.createdAt,
              initiative.updatedAt,
            );

            for (const workItem of workItems) {
              insertWorkItem.run(
                workItem.id,
                workItem.initiativeId,
                workItem.parentId ?? null,
                workItem.title,
                workItem.description,
                workItem.kind,
                workItem.status,
                workItem.priority,
                serialize(workItem.blockedBy),
                workItem.claim ? serialize(workItem.claim) : null,
                serialize(workItem.notes),
                serialize(workItem.artifacts),
                workItem.createdAt,
                workItem.updatedAt,
              );
            }

            for (const auditEvent of auditEvents) {
              insertAuditEvent.run(
                auditEvent.id,
                auditEvent.initiativeId,
                auditEvent.workItemId ?? null,
                auditEvent.actor,
                auditEvent.type,
                serialize(auditEvent.payload),
                auditEvent.createdAt,
              );
            }
          })();
        },
        catch: (cause) => createRepositoryError("Failed to create initiative plan.", cause),
      }),
    listInitiatives: Effect.try({
      try: () => (selectInitiatives.all() as Array<InitiativeRow>).map(toInitiative),
      catch: (cause) => createRepositoryError("Failed to list initiatives.", cause),
    }),
    getInitiative: (initiativeId) =>
      Effect.try({
        try: () => {
          const row = selectInitiative.get(initiativeId) as InitiativeRow | null;
          return row ? toInitiative(row) : null;
        },
        catch: (cause) => createRepositoryError(`Failed to get initiative ${initiativeId}.`, cause),
      }),
    listWorkItems: (initiativeId) =>
      Effect.try({
        try: () => (selectWorkItems.all(initiativeId ?? null) as Array<WorkItemRow>).map(toWorkItem),
        catch: (cause) => createRepositoryError("Failed to list work items.", cause),
      }),
    getWorkItem: (workItemId) =>
      Effect.try({
        try: () => {
          const row = selectWorkItem.get(workItemId) as WorkItemRow | null;
          return row ? toWorkItem(row) : null;
        },
        catch: (cause) => createRepositoryError(`Failed to get work item ${workItemId}.`, cause),
      }),
    saveWorkItem: (workItem) =>
      Effect.try({
        try: () => {
          updateWorkItem.run(
            workItem.parentId ?? null,
            workItem.title,
            workItem.description,
            workItem.kind,
            workItem.status,
            workItem.priority,
            serialize(workItem.blockedBy),
            workItem.claim ? serialize(workItem.claim) : null,
            serialize(workItem.notes),
            serialize(workItem.artifacts),
            workItem.updatedAt,
            workItem.id,
          );
        },
        catch: (cause) => createRepositoryError(`Failed to save work item ${workItem.id}.`, cause),
      }),
    appendAuditEvents: (auditEvents) =>
      Effect.try({
        try: () => {
          database.transaction(() => {
            for (const auditEvent of auditEvents) {
              insertAuditEvent.run(
                auditEvent.id,
                auditEvent.initiativeId,
                auditEvent.workItemId ?? null,
                auditEvent.actor,
                auditEvent.type,
                serialize(auditEvent.payload),
                auditEvent.createdAt,
              );
            }
          })();
        },
        catch: (cause) => createRepositoryError("Failed to append audit events.", cause),
      }),
    claimWorkItem: (workItemId, expectedUpdatedAt, claimedWorkItem, auditEvents) =>
      Effect.try({
        try: () =>
          database.transaction(() => {
            const result = claimWorkItem.run(
              claimedWorkItem.status,
              claimedWorkItem.claim ? serialize(claimedWorkItem.claim) : null,
              serialize(claimedWorkItem.notes),
              serialize(claimedWorkItem.artifacts),
              claimedWorkItem.updatedAt,
              workItemId,
              expectedUpdatedAt,
            );

            if (result.changes !== 1) {
              return false;
            }

            for (const auditEvent of auditEvents) {
              insertAuditEvent.run(
                auditEvent.id,
                auditEvent.initiativeId,
                auditEvent.workItemId ?? null,
                auditEvent.actor,
                auditEvent.type,
                serialize(auditEvent.payload),
                auditEvent.createdAt,
              );
            }

            return true;
          })(),
        catch: (cause) => createRepositoryError(`Failed to claim work item ${workItemId}.`, cause),
      }),
    buildBoard: (initiativeId) =>
      Effect.try({
        try: () => {
          const initiatives = initiativeId
            ? ([selectInitiative.get(initiativeId)].filter(Boolean) as Array<InitiativeRow>)
            : (selectInitiatives.all() as Array<InitiativeRow>);

          return initiatives.map((row) => {
            const initiative = toInitiative(row);
            const workItems = (selectWorkItems.all(row.id) as Array<WorkItemRow>).map(toWorkItem);
            return buildBoard(initiative, workItems);
          }) satisfies ReadonlyArray<InitiativeBoard>;
        },
        catch: (cause) => createRepositoryError("Failed to build board.", cause),
      }),
  };
};

export const makeSqliteRepositoryLayer = (options: SqliteRepositoryOptions) =>
  Layer.scoped(
    IterateRepository,
    Effect.map(
      Effect.acquireRelease(
        Effect.tryPromise({
          try: async () => {
            const database = await createDatabase(options.cwd);
            initializeSchema(database);
            return {
              database,
              service: createService(database),
            };
          },
          catch: (cause) => createRepositoryError("Failed to create sqlite repository.", cause),
        }),
        ({ database }) =>
          Effect.sync(() => {
            database.close();
          }),
      ),
      ({ service }) => service,
    ),
  );
