import type { Emergency } from "./emergency";

export const WS_EVENTS = {
  EMERGENCY_CREATED: "emergency.created",
  EMERGENCY_UPDATED: "emergency.updated",
  BED_UPDATED: "bed.updated",
  AMBULANCE_LOCATION: "ambulance.location",
  INCOMING_ASSIGNED: "incoming.assigned",
  ANNOUNCEMENT: "announcement",
  CHAT_MESSAGE: "chat.message",
} as const;

export type WsEventName = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];

/** ErCaseView JSON from ErCommandService. */
export type ErCasePayload = Emergency & {
  caseNumber?: string | null;
  bedStatus?: string | null;
  noBedAssigned?: boolean;
  assigned_bed_id?: string | null;
  assignedBedId?: string | null;
};

/** Housekeeping map from AdminCommandService.markBedAvailable. */
export type BedPatchPayload = {
  id: string;
  bedNumber?: string | null;
  status: string;
  patientName?: string | null;
  priority?: string | null;
  zoneCode?: string | null;
};

export interface EmergencyCreatedEvent {
  type: "emergency.created";
  occurredAt: string;
  payload: ErCasePayload;
}

export interface EmergencyUpdatedEvent {
  type: "emergency.updated";
  occurredAt: string;
  payload: ErCasePayload;
}

export interface BedUpdatedEvent {
  type: "bed.updated";
  occurredAt: string;
  payload: ErCasePayload | BedPatchPayload;
}

export interface AmbulanceLocationEvent {
  type: "ambulance.location";
  occurredAt: string;
  payload: {
    ambulanceId: string;
    code?: string;
    status?: string;
    lat?: number | null;
    lng?: number | null;
    latitude?: number | null;
    longitude?: number | null;
    etaMinutes?: number | null;
    metersToHospital?: number | null;
    emergencyId?: string | null;
    hospitalLat?: number | null;
    hospitalLng?: number | null;
    speed?: number | null;
    heading?: number | null;
    recordedAt?: string | null;
    updatedBy?: string;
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

export interface ChatMessageEvent {
  type: "chat.message";
  occurredAt: string;
  payload: {
    id: string;
    body: string;
    target: string;
    authorId?: string;
    author?: string;
    authorRole?: string;
    createdAt?: string;
    channelId?: string;
    kind?: string;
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
  | AnnouncementEvent
  | ChatMessageEvent;

export function isErCasePayload(
  payload: ErCasePayload | BedPatchPayload | Record<string, unknown>,
): payload is ErCasePayload {
  return "patient" in payload || "caseNumber" in payload || "createdAt" in payload;
}
