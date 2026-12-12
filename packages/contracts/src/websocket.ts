import type { Emergency } from "./emergency";

export const WS_EVENTS = {
  EMERGENCY_CREATED: "emergency.created",
  EMERGENCY_UPDATED: "emergency.updated",
  BED_UPDATED: "bed.updated",
  AMBULANCE_LOCATION: "ambulance.location",
  INCOMING_ASSIGNED: "incoming.assigned",
  ANNOUNCEMENT: "announcement",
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

export interface AmbulanceLocationEvent {
  type: "ambulance.location";
  occurredAt: string;
  payload: {
    ambulanceId: string;
    code?: string;
    status?: string;
    lat?: number;
    lng?: number;
    etaMinutes?: number | null;
    metersToHospital?: number | null;
    emergencyId?: string | null;
  };
}

export interface IncomingAssignedEvent {
  type: "incoming.assigned";
  occurredAt: string;
  payload: {
    message: string;
    bedNumber?: string;
    zoneCode?: string;
    priority?: string;
    eta?: string | null;
    emergencyId?: string;
    patientName?: string | null;
    movedBy?: string;
  };
}

export interface AnnouncementEvent {
  type: "announcement";
  occurredAt: string;
  payload: {
    id: string;
    severity: "INFO" | "WARNING" | "CRITICAL" | string;
    target: string;
    body: string;
    createdBy?: string;
  };
}

export type LifeSosWsEvent =
  | EmergencyCreatedEvent
  | EmergencyUpdatedEvent
  | BedUpdatedEvent
  | AmbulanceLocationEvent
  | IncomingAssignedEvent
  | AnnouncementEvent;
