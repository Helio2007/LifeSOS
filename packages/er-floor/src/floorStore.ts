import type { FloorBed, FloorCase } from "./types";
import { patientNameOf } from "./names";

export interface FloorSnapshot {
  beds: Record<string, FloorBed>;
  cases: Record<string, FloorCase>;
  selectedEmergencyId: string | null;
  selectedBedId: string | null;
  dragEmergencyId: string | null;
  notice: string | null;
}

export type BedEventPayload = {
  id?: string;
  bedNumber?: string | null;
  status?: string;
  bedStatus?: string | null;
  patientName?: string | null;
  priority?: string | null;
  zoneCode?: string | null;
  assigned_bed_id?: string | null;
  assignedBedId?: string | null;
  emergencyId?: string | null;
  patient?: { fullName?: string | null } | null;
  movedBy?: string;
  caseNumber?: string;
  createdAt?: string;
};

export function emptySnapshot(): FloorSnapshot {
  return {
    beds: {},
    cases: {},
    selectedEmergencyId: null,
    selectedBedId: null,
    dragEmergencyId: null,
    notice: null,
  };
}

export function indexBeds(rooms: Array<{ beds: FloorBed[] }>): Record<string, FloorBed> {
  const beds: Record<string, FloorBed> = {};
  for (const room of rooms) {
    for (const bed of room.beds) {
      beds[bed.id] = bed;
    }
  }
  return beds;
}

export function indexCases(rows: FloorCase[]): Record<string, FloorCase> {
  const cases: Record<string, FloorCase> = {};
  for (const item of rows) {
    cases[item.id] = item;
  }
  return cases;
}

export function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  const map = new Map<string, T>();
  for (const list of lists) {
    for (const item of list) {
      map.set(item.id, item);
    }
  }
  return [...map.values()];
}

function bedForEmergency(state: FloorSnapshot, emergencyId: string, bedNumber?: string | null): FloorBed | null {
  const beds = Object.values(state.beds);
  return (
    beds.find((bed) => bed.emergencyId === emergencyId) ??
    beds.find((bed) => Boolean(bedNumber) && bed.bedNumber === bedNumber) ??
    null
  );
}

export function followSelection(
  state: FloorSnapshot,
  visibleZones?: Set<string> | null,
): FloorSnapshot {
  const emergencyId = state.selectedEmergencyId;
  if (!emergencyId) {
    if (state.selectedBedId && !state.beds[state.selectedBedId]) {
      return { ...state, selectedBedId: null, notice: state.notice };
    }
    return state;
  }
  const floorCase = state.cases[emergencyId];
  if (!floorCase) {
    return {
      ...state,
      selectedEmergencyId: null,
      selectedBedId: null,
      notice: "Patient no longer on the floor",
    };
  }
  const zone = floorCase.zoneCode ?? null;
  if (zone && visibleZones && visibleZones.size > 0 && !visibleZones.has(zone)) {
    return {
      ...state,
      selectedEmergencyId: null,
      selectedBedId: null,
      notice: `Moved to ${zone}`,
    };
  }
  const bed = bedForEmergency(state, emergencyId, floorCase.bedNumber);
  if (!bed) {
    const held = state.selectedBedId ? state.beds[state.selectedBedId] : null;
    if (held && (held.status === "AVAILABLE" || held.status === "RESERVED")) {
      return { ...state, notice: null };
    }
    return { ...state, selectedBedId: null, notice: null };
  }
  return {
    ...state,
    selectedBedId: bed.id,
    notice: null,
  };
}

export function selectEmergency(state: FloorSnapshot, emergencyId: string | null): FloorSnapshot {
  if (!emergencyId) {
    return { ...state, selectedEmergencyId: null, selectedBedId: null, notice: null };
  }
  return followSelection({ ...state, selectedEmergencyId: emergencyId, notice: null });
}

export function selectBed(state: FloorSnapshot, bedId: string | null): FloorSnapshot {
  if (!bedId) {
    return { ...state, selectedBedId: null, selectedEmergencyId: null, notice: null };
  }
  const bed = state.beds[bedId];
  if (!bed) {
    return { ...state, selectedBedId: null, notice: null };
  }
  const emergencyId = bed.emergencyId ?? null;
  return followSelection({
    ...state,
    selectedBedId: bed.id,
    selectedEmergencyId: emergencyId,
    notice: null,
  });
}

export function beginDrag(state: FloorSnapshot, emergencyId: string): FloorSnapshot {
  return { ...state, dragEmergencyId: emergencyId, notice: null };
}

export function endDrag(state: FloorSnapshot): FloorSnapshot {
  return { ...state, dragEmergencyId: null };
}

export function rejectMove(state: FloorSnapshot, message: string): FloorSnapshot {
  return { ...state, dragEmergencyId: null, notice: message };
}

function clearEmergencyFromBeds(beds: Record<string, FloorBed>, emergencyId: string, keepId?: string): Record<string, FloorBed> {
  const next = { ...beds };
  for (const bed of Object.values(next)) {
    if (bed.emergencyId === emergencyId && bed.id !== keepId) {
      next[bed.id] = {
        ...bed,
        status: bed.status === "RESERVED" ? "AVAILABLE" : "NEEDS_CLEANING",
        patientName: null,
        priority: null,
        emergencyId: null,
        caseStatus: null,
      };
    }
  }
  return next;
}

export function commitMove(state: FloorSnapshot, emergencyId: string, toBedId: string): FloorSnapshot {
  const floorCase = state.cases[emergencyId];
  const target = state.beds[toBedId];
  if (!floorCase || !target) {
    return rejectMove(state, "That bed is not on this floor");
  }
  if (target.status === "OCCUPIED" && target.emergencyId && target.emergencyId !== emergencyId) {
    return rejectMove(state, "That bed is occupied");
  }
  if (target.status === "RESERVED" && target.emergencyId && target.emergencyId !== emergencyId) {
    return rejectMove(state, "That bed is already reserved");
  }
  const inbound = floorCase.status === "CREATED" || floorCase.status === "EN_ROUTE";
  const nextStatus = inbound ? "RESERVED" : "OCCUPIED";
  let beds = clearEmergencyFromBeds(state.beds, emergencyId, toBedId);
  beds = {
    ...beds,
    [toBedId]: {
      ...target,
      status: nextStatus,
      patientName: patientNameOf(floorCase) || target.patientName,
      priority: floorCase.priority,
      emergencyId,
      caseStatus: inbound ? floorCase.status : "IN_TREATMENT",
    },
  };
  const cases = {
    ...state.cases,
    [emergencyId]: {
      ...floorCase,
      bedNumber: target.bedNumber,
      zoneCode: target.roomCode,
      bedStatus: nextStatus,
      noBedAssigned: false,
      status: inbound ? floorCase.status : "IN_TREATMENT",
    },
  };
  return followSelection({
    ...state,
    beds,
    cases,
    selectedEmergencyId: emergencyId,
    dragEmergencyId: null,
    notice: null,
  });
}

export function applyArrival(state: FloorSnapshot, emergencyId: string): FloorSnapshot {
  const floorCase = state.cases[emergencyId];
  if (!floorCase) {
    return state;
  }
  const bed = bedForEmergency(state, emergencyId, floorCase.bedNumber);
  const beds = bed
    ? {
        ...state.beds,
        [bed.id]: {
          ...bed,
          status: bed.status === "RESERVED" || bed.status === "AVAILABLE" ? "OCCUPIED" : bed.status,
          emergencyId,
          patientName: patientNameOf(floorCase) || bed.patientName,
          caseStatus: "ARRIVED",
        },
      }
    : state.beds;
  const cases = {
    ...state.cases,
    [emergencyId]: {
      ...floorCase,
      status: "ARRIVED",
      bedStatus: bed ? "OCCUPIED" : floorCase.bedStatus,
      noBedAssigned: !bed,
    },
  };
  return followSelection({ ...state, beds, cases });
}

function isCasePayload(payload: BedEventPayload): boolean {
  return Boolean(payload.patient || payload.caseNumber || payload.createdAt || payload.assignedBedId || payload.assigned_bed_id);
}

export function applyBedEvent(state: FloorSnapshot, payload: BedEventPayload): FloorSnapshot {
  const assigned =
    payload.assignedBedId ?? payload.assigned_bed_id ?? (isCasePayload(payload) ? null : payload.id) ?? null;
  const bedFromId = assigned && state.beds[assigned] ? state.beds[assigned] : null;
  const bedFromNumber = payload.bedNumber
    ? Object.values(state.beds).find((bed) => bed.bedNumber === payload.bedNumber) ?? null
    : null;
  const bed = bedFromId ?? bedFromNumber ?? null;

  if (!bed) {
    if (isCasePayload(payload) && payload.id && state.cases[payload.id]) {
      const current = state.cases[payload.id];
      return followSelection({
        ...state,
        cases: {
          ...state.cases,
          [payload.id]: {
            ...current,
            status: payload.status ?? current.status,
            bedNumber: payload.bedNumber ?? current.bedNumber,
            zoneCode: payload.zoneCode ?? current.zoneCode,
            bedStatus: payload.bedStatus ?? payload.status ?? current.bedStatus,
            noBedAssigned: payload.bedNumber == null ? current.noBedAssigned : false,
          },
        },
      });
    }
    return state;
  }

  const emergencyId = payload.emergencyId ?? (isCasePayload(payload) ? payload.id : bed.emergencyId) ?? null;
  const status = payload.bedStatus ?? (isCasePayload(payload) ? undefined : payload.status) ?? bed.status;
  let beds = state.beds;
  if (emergencyId) {
    beds = clearEmergencyFromBeds(beds, emergencyId, bed.id);
  }
  beds = {
    ...beds,
    [bed.id]: {
      ...bed,
      status: status ?? bed.status,
      patientName: payload.patientName ?? patientNameOf(payload) ?? (status === "AVAILABLE" ? null : bed.patientName),
      priority: payload.priority ?? bed.priority,
      emergencyId: status === "AVAILABLE" ? null : emergencyId,
      caseStatus: isCasePayload(payload) ? payload.status ?? bed.caseStatus : bed.caseStatus,
    },
  };

  let cases = state.cases;
  if (emergencyId && cases[emergencyId]) {
    const current = cases[emergencyId];
    cases = {
      ...cases,
      [emergencyId]: {
        ...current,
        bedNumber: payload.bedNumber ?? bed.bedNumber,
        zoneCode: payload.zoneCode ?? bed.roomCode,
        bedStatus: payload.bedStatus ?? (isCasePayload(payload) ? undefined : payload.status) ?? current.bedStatus,
        status: isCasePayload(payload) && payload.status ? payload.status : current.status,
        noBedAssigned: false,
      },
    };
  }

  return followSelection({ ...state, beds, cases });
}

export function panelCase(state: FloorSnapshot): FloorCase | null {
  if (state.selectedEmergencyId && state.cases[state.selectedEmergencyId]) {
    return state.cases[state.selectedEmergencyId];
  }
  const bed = state.selectedBedId ? state.beds[state.selectedBedId] : null;
  if (!bed) return null;
  if (bed.emergencyId && state.cases[bed.emergencyId]) return state.cases[bed.emergencyId];
  if (!bed.patientName) return null;
  return {
    id: bed.emergencyId ?? bed.id,
    status: bed.caseStatus ?? "IN_TREATMENT",
    priority: bed.priority ?? "MODERATE",
    patient: { fullName: bed.patientName },
  };
}
