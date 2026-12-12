import type { Emergency } from "./emergency";

export const WS_EVENTS = {
  EMERGENCY_CREATED: "emergency.created",
  EMERGENCY_UPDATED: "emergency.updated",
  BED_UPDATED: "bed.updated",
} as const;

export type WsEventName = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];

export interface EmergencyCreatedEvent {
  type: "emergency.created";
  occurredAt: string;
  payload: Emergency;
}

export interface EmergencyUpdatedEvent {
  type: "emergency.updated";
  occurredAt: string;
  payload: Emergency;
}

export interface BedUpdatedEvent {
  type: "bed.updated";
  occurredAt: string;
  payload: {
    id: string;
    bedNumber: string;
    status: string;
    patientName?: string | null;
    priority?: string | null;
  };
}

export type LifeSosWsEvent = EmergencyCreatedEvent | EmergencyUpdatedEvent | BedUpdatedEvent;
