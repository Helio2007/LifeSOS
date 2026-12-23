export type BedStatus = "AVAILABLE" | "RESERVED" | "OCCUPIED" | "NEEDS_CLEANING" | "OUT_OF_SERVICE";
export type CaseStatus = "CREATED" | "EN_ROUTE" | "ARRIVED" | "IN_TREATMENT" | "COMPLETED";
export type Priority = "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "URGENT" | "STABLE";
export type FloorRole = "ADMIN" | "DOCTOR" | "HEAD_DOCTOR";

export interface FloorVitals {
  heartRateBpm: number;
  systolicMmhg: number;
  diastolicMmhg: number;
  spo2Percent: number;
  respiratoryRate: number;
  temperatureC: number;
  consciousness?: string | null;
}

export interface FloorCase {
  id: string;
  caseNumber?: string;
  status: CaseStatus | string;
  priority: Priority | string;
  eta?: string | null;
  ambulanceId?: string | null;
  assignedDoctor?: string | null;
  assignedDoctorId?: string | null;
  zoneCode?: string | null;
  bedNumber?: string | null;
  bedStatus?: string | null;
  etaMinutes?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  noBedAssigned?: boolean;
  origin?: string | null;
  incidentType?: string | null;
  patient?: { id?: string; fullName?: string | null; age?: number; sex?: string } | null;
  symptoms?: string[];
  vitals?: FloorVitals | null;
  notes?: Array<{
    id: string;
    text: string;
    authorStaffId?: string;
    authorName?: string;
    createdAt?: string;
    category?: string;
  }>;
}

export type IntakePayload = {
  origin: "WALK_IN" | "AMBULANCE";
  ambulanceId?: string;
  priority: "CRITICAL" | "URGENT" | "STABLE" | string;
  chiefComplaint?: string;
  patient: {
    firstName?: string;
    lastName?: string;
    age?: number;
    sex?: string;
    unidentified?: boolean;
  };
  symptoms?: string[];
  vitals?: Partial<FloorVitals> | null;
  etaMinutes?: number;
};

export interface FloorBed {
  id: string;
  bedNumber: string;
  roomCode: string;
  roomName: string;
  status: BedStatus | string;
  patientName?: string | null;
  caseStatus?: string | null;
  priority?: string | null;
  emergencyId?: string | null;
  statusChangedAt?: string | null;
  x: number;
  y: number;
}

export interface FloorRoom {
  id: string;
  code: string;
  name: string;
  headDoctor?: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  beds: FloorBed[];
}

export interface LiveErFloorProps {
  rooms: FloorRoomInput[];
  incoming: FloorCase[];
  cases?: FloorCase[];
  role: FloorRole;
  zoneCode?: string | null;
  onAssign?: (emergencyId: string, bed: FloorBed) => void;
  onArrived?: (emergencyId: string) => void;
  onClean?: (bed: FloorBed) => void;
  onStatus?: (emergencyId: string, status: CaseStatus) => void;
  onMove?: (emergencyId: string, toBed: FloorBed) => void | Promise<void>;
  onBedStatus?: (bed: FloorBed, status: BedStatus) => void;
  onNote?: (emergencyId: string, text: string) => void;
  onIntake?: (payload: IntakePayload) => void | Promise<void>;
  onIntakeEdit?: (emergencyId: string, payload: IntakePayload) => void | Promise<void>;
  canIntake?: boolean;
  selectedBedId?: string | null;
  onSelectBedId?: (id: string | null) => void;
  selectedEmergencyId?: string | null;
  onSelectEmergencyId?: (id: string | null) => void;
  roomFilter?: string;
  onRoomFilter?: (code: string) => void;
  mineBedIds?: string[];
  showIncoming?: boolean;
  showLiveMap?: boolean;
  ambulances?: import("./LiveMap").AmbulanceMarker[];
  hospitalLat?: number;
  hospitalLng?: number;
  toast?: string | null;
  reconnecting?: boolean;
}

export interface FloorRoomInput {
  id: string;
  code: string;
  name: string;
  headDoctor?: string | null;
  beds: Array<{
    id: string;
    bedNumber: string;
    status: string;
    patientName?: string | null;
    caseStatus?: string | null;
    priority?: string | null;
    emergencyId?: string | null;
    statusChangedAt?: string | null;
  }>;
}

export function initialsOf(name: string | null | undefined): string {
  if (!name) return "";
  const parts = name.replace(/^UNK-.*/, "U").split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function priorityTone(priority: string | null | undefined): "critical" | "urgent" | "stable" {
  if (priority === "CRITICAL") return "critical";
  if (priority === "HIGH" || priority === "MODERATE" || priority === "URGENT") return "urgent";
  return "stable";
}

export function floorRoleOf(staff: {
  role: string;
  displayRole?: string | null;
}): FloorRole {
  if (staff.role === "ADMIN") return "ADMIN";
  if ((staff.displayRole ?? "").toLowerCase().includes("head")) return "HEAD_DOCTOR";
  return "DOCTOR";
}

export function canAssignPatients(role: FloorRole): boolean {
  return role === "HEAD_DOCTOR" || role === "ADMIN";
}
