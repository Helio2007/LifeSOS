export interface StaffRef {
  id: string;
  name: string;
  role: string;
  initials: string;
  displayRole: string;
}

export interface BedView {
  id: string;
  bedNumber: string;
  status: string;
  patientName: string | null;
  caseStatus: string | null;
  priority: string | null;
  emergencyId?: string | null;
  statusChangedAt?: string | null;
}

export interface ErRoomView {
  id: string;
  code: string;
  name: string;
  status?: string;
  headDoctor: StaffRef | null;
  doctors: StaffRef[];
  paramedics: StaffRef[];
  beds: BedView[];
  patients: Array<{
    id: string;
    status: string;
    priority: string;
    patient: { id: string; fullName: string; age: number; sex: string };
    bedNumber?: string | null;
  }>;
}
