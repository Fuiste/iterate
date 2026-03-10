import { Effect } from "effect";

import { IterateRepository, type RepositoryError } from "../backend/repository";
import {
  type ArtifactRef,
  AuditEvent,
  type Initiative,
  type InitiativeBoard,
  makeAuditEventId,
  type Status,
  type WorkItem,
  type WorkItemId,
} from "../domain/model";
import {
  buildBoard as buildInitiativeBoard,
  claimWorkItemState,
  closeWorkItemState,
  createInitiativePlan,
  deriveEffectiveStatus,
  readyItems,
  updateWorkItemState,
} from "../domain/workflow";

export class ApplicationError extends Error {
  readonly _tag = "ApplicationError";
  override readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.cause = cause;
  }
}

const mapRepositoryError = (error: RepositoryError): ApplicationError =>
  new ApplicationError(error.message, error.cause);

const nowIso = () => new Date().toISOString();

const createEventId = (workItemId: string, now: string, label: string) =>
  makeAuditEventId(`evt_${workItemId}_${label}_${now.replace(/[-:.TZ]/g, "")}`);

const createWorkItemAuditEvents = (params: {
  readonly initiativeId: string;
  readonly workItemId: WorkItemId;
  readonly actor: string;
  readonly now: string;
  readonly status: Status | undefined;
  readonly note: string | undefined;
  readonly artifact: ArtifactRef | undefined;
  readonly closed: boolean | undefined;
}) => {
  const events = [] as AuditEvent[];

  if (params.status) {
    events.push(
      new AuditEvent({
        id: createEventId(params.workItemId, params.now, "status"),
          initiativeId: params.initiativeId,
        workItemId: params.workItemId,
        actor: params.actor,
        type: params.closed ? "closed" : "status_updated",
        payload: { status: params.status },
        createdAt: params.now,
      }),
    );
  }

  if (params.note) {
    events.push(
      new AuditEvent({
        id: createEventId(params.workItemId, params.now, "note"),
          initiativeId: params.initiativeId,
        workItemId: params.workItemId,
        actor: params.actor,
        type: "note_added",
        payload: { note: params.note },
        createdAt: params.now,
      }),
    );
  }

  if (params.artifact) {
    events.push(
      new AuditEvent({
        id: createEventId(params.workItemId, params.now, "artifact"),
          initiativeId: params.initiativeId,
        workItemId: params.workItemId,
        actor: params.actor,
        type: "artifact_added",
        payload: params.artifact,
        createdAt: params.now,
      }),
    );
  }

  return events;
};

export const initializeWorkspace = Effect.gen(function* () {
  const repository = yield* IterateRepository;
  yield* Effect.mapError(repository.ensureInitialized, mapRepositoryError);
});

export const createInitiativeFromPrompt = (options: {
  readonly title: string;
  readonly prompt: string;
  readonly actor: string;
}) =>
  Effect.gen(function* () {
    const repository = yield* IterateRepository;
    const now = nowIso();
    const plan = createInitiativePlan({
      title: options.title,
      prompt: options.prompt,
      actor: options.actor,
      now,
    });

    yield* Effect.mapError(
      repository.createInitiativePlan(plan.initiative, plan.workItems, plan.auditEvents),
      mapRepositoryError,
    );

    return buildInitiativeBoard(plan.initiative, plan.workItems);
  });

export const listReadyWork = Effect.gen(function* () {
  const repository = yield* IterateRepository;
  const workItems = yield* Effect.mapError(repository.listWorkItems(), mapRepositoryError);
  return readyItems(workItems);
});

const getExistingWorkItem = (
  workItemId: WorkItemId,
): Effect.Effect<WorkItem, ApplicationError, IterateRepository> =>
  Effect.gen(function* () {
    const repository = yield* IterateRepository;
    const workItem = yield* Effect.mapError(repository.getWorkItem(workItemId), mapRepositoryError);
    if (!workItem) {
      return yield* Effect.fail(new ApplicationError(`Unknown work item: ${workItemId}`));
    }
    return workItem;
  });

export const claimWorkItem = (options: {
  readonly workItemId: WorkItemId;
  readonly actor: string;
}) =>
  Effect.gen(function* () {
    const repository = yield* IterateRepository;
    const workItems = yield* Effect.mapError(repository.listWorkItems(), mapRepositoryError);
    const current = workItems.find((item) => item.id === options.workItemId);

    if (!current) {
      return yield* Effect.fail(new ApplicationError(`Unknown work item: ${options.workItemId}`));
    }

    const now = nowIso();
    const claimed = claimWorkItemState(current, workItems, {
      actor: options.actor,
      claimedAt: now,
    });

    const succeeded = yield* Effect.mapError(
      repository.claimWorkItem(current.id, current.updatedAt, claimed, [
        new AuditEvent({
          id: createEventId(current.id, now, "claim"),
          initiativeId: current.initiativeId,
          workItemId: current.id,
          actor: options.actor,
          type: "claimed",
          payload: { actor: options.actor },
          createdAt: now,
        }),
      ]),
      mapRepositoryError,
    );

    if (!succeeded) {
      return yield* Effect.fail(
        new ApplicationError(`Failed to claim ${options.workItemId}; it changed concurrently.`),
      );
    }

    return claimed;
  });

export const updateWorkItem = (options: {
  readonly workItemId: WorkItemId;
  readonly actor: string;
  readonly status?: Status;
  readonly note?: string;
  readonly artifact?: ArtifactRef;
}) =>
  Effect.gen(function* () {
    const repository = yield* IterateRepository;
    const current = yield* getExistingWorkItem(options.workItemId);
    const now = nowIso();
    const updated = updateWorkItemState(current, {
      ...(options.status ? { status: options.status } : {}),
      ...(options.note ? { note: options.note } : {}),
      ...(options.artifact ? { artifact: options.artifact } : {}),
      actor: options.actor,
      now,
    });

    yield* Effect.mapError(repository.saveWorkItem(updated), mapRepositoryError);
    yield* Effect.mapError(
      repository.appendAuditEvents(
        createWorkItemAuditEvents({
          initiativeId: current.initiativeId,
          workItemId: current.id,
          actor: options.actor,
          now,
          status: options.status,
          note: options.note,
          artifact: options.artifact,
          closed: undefined,
        }),
      ),
      mapRepositoryError,
    );

    return updated;
  });

export const closeWorkItem = (options: {
  readonly workItemId: WorkItemId;
  readonly actor: string;
  readonly verified: boolean;
  readonly note?: string;
}) =>
  Effect.gen(function* () {
    const repository = yield* IterateRepository;
    const current = yield* getExistingWorkItem(options.workItemId);
    const now = nowIso();
    const updated = closeWorkItemState(
      current,
      options.actor,
      now,
      options.verified,
      options.note,
    );

    yield* Effect.mapError(repository.saveWorkItem(updated), mapRepositoryError);
    yield* Effect.mapError(
      repository.appendAuditEvents(
        createWorkItemAuditEvents({
          initiativeId: current.initiativeId,
          workItemId: current.id,
          actor: options.actor,
          now,
          status: updated.status,
          note: options.note,
          artifact: undefined,
          closed: true,
        }),
      ),
      mapRepositoryError,
    );

    return updated;
  });

export const listBoard = (initiativeId?: string) =>
  Effect.gen(function* () {
    const repository = yield* IterateRepository;
    return yield* Effect.mapError(repository.buildBoard(initiativeId), mapRepositoryError);
  });

export const summarizeBoard = (
  board: InitiativeBoard,
): {
  readonly initiative: Initiative;
  readonly counts: Readonly<Record<string, number>>;
} => {
  const counts = board.items.reduce<Record<string, number>>((accumulator, item) => {
    accumulator[item.effectiveStatus] = (accumulator[item.effectiveStatus] ?? 0) + 1;
    return accumulator;
  }, {});

  return {
    initiative: board.initiative,
    counts,
  };
};

export const listBlockedItems = (
  workItems: ReadonlyArray<WorkItem>,
): ReadonlyArray<WorkItem> =>
  workItems.filter((workItem) => deriveEffectiveStatus(workItem, workItems) === "blocked");
