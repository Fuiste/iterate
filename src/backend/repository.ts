import { Context, Effect } from "effect";

import type { AuditEvent, Initiative, InitiativeBoard, WorkItem, WorkItemId } from "../domain/model";

export class RepositoryError extends Error {
  readonly _tag = "RepositoryError";
  override readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.cause = cause;
  }
}

export interface IterateRepositoryService {
  readonly ensureInitialized: Effect.Effect<void, RepositoryError>;
  readonly createInitiativePlan: (
    initiative: Initiative,
    workItems: ReadonlyArray<WorkItem>,
    auditEvents: ReadonlyArray<AuditEvent>,
  ) => Effect.Effect<void, RepositoryError>;
  readonly listInitiatives: Effect.Effect<ReadonlyArray<Initiative>, RepositoryError>;
  readonly getInitiative: (initiativeId: string) => Effect.Effect<Initiative | null, RepositoryError>;
  readonly listWorkItems: (initiativeId?: string) => Effect.Effect<ReadonlyArray<WorkItem>, RepositoryError>;
  readonly getWorkItem: (workItemId: WorkItemId) => Effect.Effect<WorkItem | null, RepositoryError>;
  readonly saveWorkItem: (workItem: WorkItem) => Effect.Effect<void, RepositoryError>;
  readonly appendAuditEvents: (
    auditEvents: ReadonlyArray<AuditEvent>,
  ) => Effect.Effect<void, RepositoryError>;
  readonly claimWorkItem: (
    workItemId: WorkItemId,
    expectedUpdatedAt: string,
    claimedWorkItem: WorkItem,
    auditEvents: ReadonlyArray<AuditEvent>,
  ) => Effect.Effect<boolean, RepositoryError>;
  readonly buildBoard: (
    initiativeId?: string,
  ) => Effect.Effect<ReadonlyArray<InitiativeBoard>, RepositoryError>;
}

export class IterateRepository extends Context.Tag("@fuiste/iterate/IterateRepository")<
  IterateRepository,
  IterateRepositoryService
>() {}
