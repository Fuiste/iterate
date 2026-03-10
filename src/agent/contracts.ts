import { Schema } from "effect";

import { InitiativeBoard, WorkItem } from "../domain/model";

export const AgentReadyResponseSchema = Schema.Array(WorkItem);
export type AgentReadyResponse = Schema.Schema.Type<typeof AgentReadyResponseSchema>;

export const AgentBoardResponseSchema = Schema.Array(InitiativeBoard);
export type AgentBoardResponse = Schema.Schema.Type<typeof AgentBoardResponseSchema>;

export interface AgentCommandEnvelope<TPayload> {
  readonly ok: boolean;
  readonly payload: TPayload;
}
