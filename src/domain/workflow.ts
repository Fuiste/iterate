import {
  type ArtifactRef,
  AuditEvent,
  Claim,
  type AuditEventType,
  type ClaimOptions,
  Initiative,
  type InitiativeBoard,
  InitiativeBoardItem,
  type InitiativeId,
  makeAuditEventId,
  makeInitiativeId,
  makeWorkItemId,
  type PlanOptions,
  type Status,
  type UpdateOptions,
  WorkItem,
  type WorkItemId,
} from "./model";

const statusTransitions: Readonly<Record<Status, ReadonlyArray<Status>>> = {
  planned: ["ready", "blocked", "in_progress", "done", "verified"],
  ready: ["blocked", "in_progress", "done", "verified"],
  in_progress: ["ready", "blocked", "done", "verified"],
  blocked: ["ready", "in_progress", "done", "verified"],
  done: ["ready", "in_progress", "verified"],
  verified: ["ready", "in_progress"],
};

export const isResolvedStatus = (status: Status): boolean =>
  status === "done" || status === "verified";

export const canTransitionStatus = (from: Status, to: Status): boolean =>
  from === to || statusTransitions[from].includes(to);

export const deriveEffectiveStatus = (
  workItem: WorkItem,
  allItems: ReadonlyArray<WorkItem>,
): Status => {
  if (
    workItem.status === "in_progress" ||
    workItem.status === "blocked" ||
    isResolvedStatus(workItem.status)
  ) {
    return workItem.status;
  }

  const itemsById = Object.fromEntries(allItems.map((item) => [item.id, item] as const)) as Record<
    string,
    WorkItem
  >;

  const hasUnresolvedBlocker = workItem.blockedBy.some((blockerId) => {
    const blocker = itemsById[blockerId];
    return blocker ? !isResolvedStatus(blocker.status) : true;
  });

  return hasUnresolvedBlocker ? "blocked" : "ready";
};

export const readyItems = (workItems: ReadonlyArray<WorkItem>): ReadonlyArray<WorkItem> =>
  workItems.filter((workItem) => deriveEffectiveStatus(workItem, workItems) === "ready");

const createId = (prefix: string, now: string, salt: string): string =>
  `${prefix}_${now.replace(/[-:.TZ]/g, "")}_${salt}`;

const createAuditEvent = (params: {
  readonly initiativeId: InitiativeId;
  readonly workItemId?: WorkItemId;
  readonly actor: string;
  readonly type: AuditEventType;
  readonly payload: Record<string, unknown>;
  readonly createdAt: string;
  readonly suffix: string;
}): AuditEvent =>
  new AuditEvent({
    id: makeAuditEventId(createId("evt", params.createdAt, params.suffix)),
    initiativeId: params.initiativeId,
    workItemId: params.workItemId,
    actor: params.actor,
    type: params.type,
    payload: params.payload,
    createdAt: params.createdAt,
  });

export const createInitiativePlan = (options: PlanOptions) => {
  const initiativeId = makeInitiativeId(createId("init", options.now, "root"));
  const docRequirementsId = makeWorkItemId(createId("task", options.now, "doc-req"));
  const docDesignId = makeWorkItemId(createId("task", options.now, "doc-design"));
  const implementationId = makeWorkItemId(createId("task", options.now, "impl"));
  const unitTestsId = makeWorkItemId(createId("task", options.now, "test-unit"));
  const integrationTestsId = makeWorkItemId(createId("task", options.now, "test-integration"));
  const verificationId = makeWorkItemId(createId("task", options.now, "verify"));

  const initiative = new Initiative({
    id: initiativeId,
    title: options.title.trim(),
    prompt: options.prompt.trim(),
    status: "active",
    createdAt: options.now,
    updatedAt: options.now,
  });

  const workItems = [
    new WorkItem({
      id: docRequirementsId,
      initiativeId,
      title: "Document requirements and success criteria",
      description:
        "Capture the initiative intent, scope boundaries, user experience expectations, and measurable success criteria.",
      kind: "doc",
      status: "ready",
      priority: 0,
      blockedBy: [],
      claim: null,
      notes: [],
      artifacts: [],
      createdAt: options.now,
      updatedAt: options.now,
    }),
    new WorkItem({
      id: docDesignId,
      initiativeId,
      parentId: docRequirementsId,
      title: "Draft implementation design",
      description:
        "Translate the approved initiative into architecture notes, domain boundaries, and operational decisions before implementation starts.",
      kind: "doc",
      status: "planned",
      priority: 1,
      blockedBy: [docRequirementsId],
      claim: null,
      notes: [],
      artifacts: [],
      createdAt: options.now,
      updatedAt: options.now,
    }),
    new WorkItem({
      id: implementationId,
      initiativeId,
      parentId: docDesignId,
      title: "Implement the initiative",
      description:
        "Deliver the functionality described by the approved design, including required refactors and state transitions.",
      kind: "implementation",
      status: "planned",
      priority: 2,
      blockedBy: [docDesignId],
      claim: null,
      notes: [],
      artifacts: [],
      createdAt: options.now,
      updatedAt: options.now,
    }),
    new WorkItem({
      id: unitTestsId,
      initiativeId,
      parentId: implementationId,
      title: "Build unit test coverage",
      description:
        "Create fast, deterministic tests that validate the core domain and application behavior introduced by this initiative.",
      kind: "test",
      status: "planned",
      priority: 3,
      blockedBy: [implementationId],
      claim: null,
      notes: [],
      artifacts: [],
      createdAt: options.now,
      updatedAt: options.now,
    }),
    new WorkItem({
      id: integrationTestsId,
      initiativeId,
      parentId: implementationId,
      title: "Build integration or workflow tests",
      description:
        "Exercise the long-running workflow end to end, covering coordination behavior and user-visible delivery guarantees.",
      kind: "test",
      status: "planned",
      priority: 4,
      blockedBy: [implementationId],
      claim: null,
      notes: [],
      artifacts: [],
      createdAt: options.now,
      updatedAt: options.now,
    }),
    new WorkItem({
      id: verificationId,
      initiativeId,
      parentId: implementationId,
      title: "Verify delivery against the initiative",
      description:
        "Check documentation, implementation, and tests against the original initiative prompt before declaring the work verified.",
      kind: "verification",
      status: "planned",
      priority: 5,
      blockedBy: [unitTestsId, integrationTestsId],
      claim: null,
      notes: [],
      artifacts: [],
      createdAt: options.now,
      updatedAt: options.now,
    }),
  ] as const;

  const auditEvents = [
    createAuditEvent({
      initiativeId,
      actor: options.actor,
      type: "initiative_created",
      payload: { title: initiative.title },
      createdAt: options.now,
      suffix: "initiative",
    }),
    ...workItems.map((workItem, index) =>
      createAuditEvent({
        initiativeId,
        workItemId: workItem.id,
        actor: options.actor,
        type: "work_item_created",
        payload: { title: workItem.title, kind: workItem.kind, priority: workItem.priority },
        createdAt: options.now,
        suffix: `task-${index}`,
      }),
    ),
  ];

  return {
    initiative,
    workItems,
    auditEvents,
  };
};

export const claimWorkItemState = (
  workItem: WorkItem,
  workItems: ReadonlyArray<WorkItem>,
  options: ClaimOptions,
): WorkItem => {
  if (deriveEffectiveStatus(workItem, workItems) !== "ready") {
    throw new Error(`Work item ${workItem.id} is not ready to be claimed.`);
  }

  if (workItem.claim) {
    throw new Error(`Work item ${workItem.id} is already claimed.`);
  }

  return new WorkItem({
    ...workItem,
    status: "in_progress",
    claim: new Claim({
      actor: options.actor,
      claimedAt: options.claimedAt,
      ...(options.leaseExpiresAt ? { leaseExpiresAt: options.leaseExpiresAt } : {}),
    }),
    updatedAt: options.claimedAt,
  });
};

const appendNote = (
  currentNotes: ReadonlyArray<string>,
  note: string | undefined,
): ReadonlyArray<string> => (note ? [...currentNotes, note] : currentNotes);

const appendArtifact = (
  currentArtifacts: ReadonlyArray<ArtifactRef>,
  artifact: ArtifactRef | undefined,
): ReadonlyArray<ArtifactRef> => (artifact ? [...currentArtifacts, artifact] : currentArtifacts);

export const updateWorkItemState = (
  workItem: WorkItem,
  options: UpdateOptions,
): WorkItem => {
  const nextStatus = options.status ?? workItem.status;

  if (!canTransitionStatus(workItem.status, nextStatus)) {
    throw new Error(`Cannot transition work item from ${workItem.status} to ${nextStatus}.`);
  }

  return new WorkItem({
    ...workItem,
    status: nextStatus,
    notes: appendNote(workItem.notes, options.note),
    artifacts: appendArtifact(workItem.artifacts, options.artifact),
    updatedAt: options.now,
  });
};

export const closeWorkItemState = (
  workItem: WorkItem,
  actor: string,
  now: string,
  verified: boolean,
  note?: string,
): WorkItem =>
  updateWorkItemState(workItem, {
    ...(note ? { note } : {}),
    status: verified ? "verified" : "done",
    actor,
    now,
  });

export const sortWorkItems = (
  workItems: ReadonlyArray<WorkItem>,
): ReadonlyArray<WorkItem> =>
  [...workItems].sort((left, right) => {
    const priorityOrder = left.priority - right.priority;
    return priorityOrder !== 0 ? priorityOrder : left.title.localeCompare(right.title);
  });

export const buildBoard = (
  initiative: Initiative,
  workItems: ReadonlyArray<WorkItem>,
): InitiativeBoard => ({
  initiative,
  items: sortWorkItems(workItems).map(
    (workItem) =>
      new InitiativeBoardItem({
        workItem,
        effectiveStatus: deriveEffectiveStatus(workItem, workItems),
      }),
  ),
});
