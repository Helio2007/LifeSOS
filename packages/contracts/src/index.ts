export {
  EMERGENCY_STATUSES,
  STATUS_SEQUENCE,
  isEmergencyStatus,
  type EmergencyStatus,
  type Patient,
  type Vitals,
  type TreatmentNote,
  type Emergency,
} from "./emergency";

export {
  WS_EVENTS,
  isErCasePayload,
  type WsEventName,
  type EmergencyCreatedEvent,
  type EmergencyUpdatedEvent,
  type BedUpdatedEvent,
  type AmbulanceLocationEvent,
  type IncomingAssignedEvent,
  type AnnouncementEvent,
  type LifeSosWsEvent,
  type ErCasePayload,
  type BedPatchPayload,
} from "./websocket";

export {
  STAFF_ROLES,
  API_CLIENTS,
  type StaffRole,
  type ApiClient,
  type RfidVerifyRequest,
  type RfidVerifyResponse,
} from "./rfid";
