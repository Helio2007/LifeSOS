export const EMERGENCY_STATUSES = [
  "CREATED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_TREATMENT",
  "COMPLETED",
] as const;

export type EmergencyStatus = (typeof EMERGENCY_STATUSES)[number];

export interface Patient {
  id: string;
  fullName: string;
  age: number;
  sex: "M" | "F" | "X";
}

export interface Vitals {
  heartRateBpm: number;
  systolicMmhg: number;
  diastolicMmhg: number;
  spo2Percent: number;
  respiratoryRate: number;
  temperatureC: number;
  recordedAt: string;
  consciousness?: string | null;
}

export interface TreatmentNote {
  id: string;
  text: string;
  authorStaffId: string;
  authorName: string;
  createdAt: string;
  category?: string;
}

export interface Emergency {
  id: string;
  status: EmergencyStatus;
  createdAt: string;
  updatedAt: string;
  patient: Patient;
  symptoms: string[];
  vitals: Vitals;
  notes: TreatmentNote[];
  ambulanceId?: string;
  critical?: boolean;
  priority?: "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "URGENT" | "STABLE";
  origin?: "AMBULANCE" | "WALK_IN" | string | null;
  incidentType?: string | null;
  eta?: string | null;
  zoneCode?: string | null;
  bedNumber?: string | null;
  assignedDoctor?: string | null;
  assignedDoctorId?: string | null;
  bedStatus?: string | null;
  etaMinutes?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  noBedAssigned?: boolean;
}

export function isEmergencyStatus(value: string): value is EmergencyStatus {
  return (EMERGENCY_STATUSES as readonly string[]).includes(value);
}

export const STATUS_SEQUENCE: EmergencyStatus[] = [
  "CREATED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_TREATMENT",
  "COMPLETED",
];
