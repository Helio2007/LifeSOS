export const STAFF_ROLES = [
  "PHYSICIAN",
  "NURSE",
  "PARAMEDIC",
  "ADMIN",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const API_CLIENTS = ["DESKTOP", "WEB", "MOBILE"] as const;
export type ApiClient = (typeof API_CLIENTS)[number];

/** POST /api/rfid/verify request body */
export interface RfidVerifyRequest {
  uid: string;
  /** Which app is scanning. Backend enforces role vs app. Optional for older clients. */
  client?: ApiClient;
}

/** POST /api/rfid/verify response body */
export interface RfidVerifyResponse {
  staffId: string;
  name: string;
  role: StaffRole;
  token: string;
  initials?: string;
  zoneCode?: string | null;
  zoneName?: string | null;
  displayRole?: string;
  specialty?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  photoUrl?: string | null;
  /** Rooms this staff can see now. HEAD_DOCTOR gets every zone. */
  myRooms?: string[];
}
