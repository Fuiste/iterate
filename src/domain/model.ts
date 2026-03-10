import { Schema } from "effect";

export type InitiativeId = string;
export type WorkItemId = string;
export type AuditEventId = string;

const InitiativeIdSchema = Schema.String;
const WorkItemIdSchema = Schema.String;
const AuditEventIdSchema = Schema.String;

export const StatusSchema = Schema.Literal(
  "planned",
  "ready",
  "in_progress",
  "blocked",
  "done",
  "verified",
);

export type Status = Schema.Schema.Type<typeof StatusSchema>;

export const InitiativeStatusSchema = Schema.Literal("active", "completed");
export type InitiativeStatus = Schema.Schema.Type<typeof InitiativeStatusSchema>;

export const WorkItemKindSchema = Schema.Literal(
  "doc",
  "implementation",
  "test",
  "verification",
);

export type WorkItemKind = Schema.Schema.Type<typeof WorkItemKindSchema>;

export const ArtifactKindSchema = Schema.Literal("file", "doc", "test", "link");
export type ArtifactKind = Schema.Schema.Type<typeof ArtifactKindSchema>;

export class Claim extends Schema.Class<Claim>("Claim")({
  actor: Schema.NonEmptyString,
  claimedAt: Schema.NonEmptyString,
  leaseExpiresAt: Schema.optional(Schema.NonEmptyString),
}) {}

export class ArtifactRef extends Schema.Class<ArtifactRef>("ArtifactRef")({
  kind: ArtifactKindSchema,
  value: Schema.NonEmptyString,
  label: Schema.optional(Schema.NonEmptyString),
}) {}

export class Initiative extends Schema.Class<Initiative>("Initiative")({
  id: InitiativeIdSchema,
  title: Schema.NonEmptyString,
  prompt: Schema.NonEmptyString,
  status: InitiativeStatusSchema,
  createdAt: Schema.NonEmptyString,
  updatedAt: Schema.NonEmptyString,
}) {}

export class WorkItem extends Schema.Class<WorkItem>("WorkItem")({
  id: WorkItemIdSchema,
  initiativeId: InitiativeIdSchema,
  parentId: Schema.optional(WorkItemIdSchema),
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  kind: WorkItemKindSchema,
  status: StatusSchema,
  priority: Schema.Int,
  blockedBy: Schema.Array(WorkItemIdSchema),
  claim: Schema.optional(Schema.NullOr(Claim)),
  notes: Schema.Array(Schema.NonEmptyString),
  artifacts: Schema.Array(ArtifactRef),
  createdAt: Schema.NonEmptyString,
  updatedAt: Schema.NonEmptyString,
}) {}

export const AuditEventTypeSchema = Schema.Literal(
  "initiative_created",
  "work_item_created",
  "status_updated",
  "claimed",
  "closed",
  "note_added",
  "artifact_added",
  "instructions_installed",
);

export type AuditEventType = Schema.Schema.Type<typeof AuditEventTypeSchema>;

export class AuditEvent extends Schema.Class<AuditEvent>("AuditEvent")({
  id: AuditEventIdSchema,
  initiativeId: InitiativeIdSchema,
  workItemId: Schema.optional(WorkItemIdSchema),
  actor: Schema.NonEmptyString,
  type: AuditEventTypeSchema,
  payload: Schema.Unknown,
  createdAt: Schema.NonEmptyString,
}) {}

export class InitiativeBoardItem extends Schema.Class<InitiativeBoardItem>(
  "InitiativeBoardItem",
)({
  workItem: WorkItem,
  effectiveStatus: StatusSchema,
}) {}

export class InitiativeBoard extends Schema.Class<InitiativeBoard>("InitiativeBoard")({
  initiative: Initiative,
  items: Schema.Array(InitiativeBoardItem),
}) {}

export interface InitiativePlanBlueprint {
  readonly initiative: Initiative;
  readonly workItems: ReadonlyArray<WorkItem>;
  readonly auditEvents: ReadonlyArray<AuditEvent>;
}

export interface PlanOptions {
  readonly title: string;
  readonly prompt: string;
  readonly actor: string;
  readonly now: string;
}

export interface ClaimOptions {
  readonly actor: string;
  readonly claimedAt: string;
  readonly leaseExpiresAt?: string;
}

export interface UpdateOptions {
  readonly status?: Status;
  readonly note?: string;
  readonly artifact?: ArtifactRef;
  readonly actor: string;
  readonly now: string;
}

export const makeInitiativeId = (value: string): InitiativeId => value;

export const makeWorkItemId = (value: string): WorkItemId => value;

export const makeAuditEventId = (value: string): AuditEventId => value;
