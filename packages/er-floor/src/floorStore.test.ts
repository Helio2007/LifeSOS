import { describe, expect, it } from "vitest";
import type { FloorBed, FloorCase } from "./types";
import {
  applyArrival,
  applyBedEvent,
  beginDrag,
  commitMove,
  endDrag,
  followSelection,
  indexBeds,
  indexCases,
  rejectMove,
  selectBed,
  selectEmergency,
  type FloorSnapshot,
} from "./floorStore";

function bed(partial: Partial<FloorBed> & Pick<FloorBed, "id" | "bedNumber">): FloorBed {
  return {
    roomCode: "ER-A",
    roomName: "Salla e Urgjencës A",
    status: "AVAILABLE",
    x: 0,
    y: 0,
    ...partial,
  };
}

function floorCase(partial: Partial<FloorCase> & Pick<FloorCase, "id">): FloorCase {
  return {
    status: "IN_TREATMENT",
    priority: "HIGH",
    patient: { fullName: "Anila Gjoka", age: 41, sex: "F" },
    ...partial,
  };
}

function snapshot(beds: FloorBed[], cases: FloorCase[], extra?: Partial<FloorSnapshot>): FloorSnapshot {
  return {
    beds: indexBeds([{ beds }]),
    cases: indexCases(cases),
    selectedEmergencyId: null,
    selectedBedId: null,
    dragEmergencyId: null,
    notice: null,
    ...extra,
  };
}

const anila = floorCase({
  id: "em-anila",
  bedNumber: "A-01",
  zoneCode: "ER-A",
  bedStatus: "OCCUPIED",
});
const besnik = floorCase({
  id: "em-besnik",
  bedNumber: "B-02",
  zoneCode: "ER-B",
  patient: { fullName: "Besnik Lleshi", age: 58, sex: "M" },
  bedStatus: "OCCUPIED",
});
const inbound = floorCase({
  id: "em-unk",
  status: "EN_ROUTE",
  priority: "CRITICAL",
  patient: { fullName: "UNK-1" },
  noBedAssigned: true,
  ambulanceId: "AMB-02",
});

const a01 = bed({
  id: "bed-a01",
  bedNumber: "A-01",
  status: "OCCUPIED",
  patientName: "Anila Gjoka",
  emergencyId: "em-anila",
  caseStatus: "IN_TREATMENT",
});
const a02 = bed({ id: "bed-a02", bedNumber: "A-02" });
const b02 = bed({
  id: "bed-b02",
  bedNumber: "B-02",
  roomCode: "ER-B",
  roomName: "Salla e Urgjencës B",
  status: "OCCUPIED",
  patientName: "Besnik Lleshi",
  emergencyId: "em-besnik",
});

describe("selecting patients one after another", () => {
  it("keeps only the emergency id and derives the latest bed", () => {
    let state = snapshot([a01, a02, b02], [anila, besnik]);
    state = selectEmergency(state, "em-anila");
    expect(state.selectedEmergencyId).toBe("em-anila");
    expect(state.selectedBedId).toBe("bed-a01");
    expect(state.cases[state.selectedEmergencyId!].patient?.fullName).toBe("Anila Gjoka");

    state = selectEmergency(state, "em-besnik");
    expect(state.selectedEmergencyId).toBe("em-besnik");
    expect(state.selectedBedId).toBe("bed-b02");
    expect(state.beds[state.selectedBedId!].patientName).toBe("Besnik Lleshi");
  });
});

describe("moving a patient while their panel is open", () => {
  it("follows the patient to the new bed instead of keeping a stale object", () => {
    let state = snapshot([a01, a02, b02], [anila, besnik], {
      selectedEmergencyId: "em-anila",
      selectedBedId: "bed-a01",
    });
    state = commitMove(state, "em-anila", "bed-a02");
    expect(state.selectedEmergencyId).toBe("em-anila");
    expect(state.selectedBedId).toBe("bed-a02");
    expect(state.beds["bed-a02"].status).toBe("OCCUPIED");
    expect(state.beds["bed-a02"].emergencyId).toBe("em-anila");
    expect(state.beds["bed-a01"].status).toBe("NEEDS_CLEANING");
    expect(state.beds["bed-a01"].emergencyId).toBeNull();
    expect(state.cases["em-anila"].bedNumber).toBe("A-02");
  });

  it("closes the panel when the patient leaves the visible rooms", () => {
    let state = snapshot([a01, a02], [anila], {
      selectedEmergencyId: "em-anila",
      selectedBedId: "bed-a01",
    });
    state = {
      ...state,
      cases: {
        ...state.cases,
        "em-anila": { ...anila, zoneCode: "ER-B", bedNumber: "B-02" },
      },
    };
    state = followSelection(state, new Set(["ER-A"]));
    expect(state.selectedEmergencyId).toBeNull();
    expect(state.selectedBedId).toBeNull();
    expect(state.notice).toBe("Moved to ER-B");
  });
});

describe("rejected move", () => {
  it("resets drag state and keeps the original selection", () => {
    let state = snapshot([a01, a02, b02], [anila, besnik], {
      selectedEmergencyId: "em-anila",
      selectedBedId: "bed-a01",
    });
    state = beginDrag(state, "em-anila");
    state = rejectMove(state, "That bed is occupied");
    expect(state.dragEmergencyId).toBeNull();
    expect(state.notice).toBe("That bed is occupied");
    expect(state.selectedEmergencyId).toBe("em-anila");
    expect(state.selectedBedId).toBe("bed-a01");
    expect(state.beds["bed-a01"].emergencyId).toBe("em-anila");
    expect(state.beds["bed-a02"].status).toBe("AVAILABLE");
  });

  it("does not occupy a bed that is already taken", () => {
    let state = snapshot([a01, a02, b02], [anila, besnik], {
      selectedEmergencyId: "em-anila",
      dragEmergencyId: "em-anila",
    });
    state = commitMove(state, "em-anila", "bed-b02");
    expect(state.dragEmergencyId).toBeNull();
    expect(state.notice).toBe("That bed is occupied");
    expect(state.beds["bed-a01"].emergencyId).toBe("em-anila");
  });

  it("endDrag always clears a stuck ghost", () => {
    let state = snapshot([a01], [anila], { dragEmergencyId: "em-anila" });
    state = endDrag(state);
    expect(state.dragEmergencyId).toBeNull();
  });
});

describe("RESERVED → OCCUPIED on arrival", () => {
  it("turns a reserved bed into occupied when the ambulance arrives", () => {
    const reserved = bed({
      id: "bed-a04",
      bedNumber: "A-04",
      status: "RESERVED",
      patientName: "UNK-1",
      emergencyId: "em-unk",
    });
    const reservedCase = {
      ...inbound,
      bedNumber: "A-04",
      zoneCode: "ER-A",
      bedStatus: "RESERVED",
      noBedAssigned: false,
    };
    let state = snapshot([reserved, a02], [reservedCase], {
      selectedEmergencyId: "em-unk",
    });
    state = commitMove(state, "em-unk", "bed-a04");
    expect(state.beds["bed-a04"].status).toBe("RESERVED");
    state = applyArrival(state, "em-unk");
    expect(state.beds["bed-a04"].status).toBe("OCCUPIED");
    expect(state.cases["em-unk"].status).toBe("ARRIVED");
    expect(state.cases["em-unk"].bedStatus).toBe("OCCUPIED");
    expect(state.selectedEmergencyId).toBe("em-unk");
    expect(state.selectedBedId).toBe("bed-a04");
  });
});

describe("event for a bed that is not in the current view", () => {
  it("ignores unknown bed ids and assigned_bed_id null without throwing", () => {
    const state = snapshot([a01, a02], [anila], { selectedEmergencyId: "em-anila" });
    const next = applyBedEvent(state, {
      id: "bed-from-er-c",
      bedNumber: "C-01",
      status: "OCCUPIED",
      zoneCode: "ER-C",
      assigned_bed_id: null,
    });
    expect(next.beds).toEqual(state.beds);
    expect(next.selectedEmergencyId).toBe("em-anila");
    expect(next.notice).toBeNull();
  });

  it("applies an ErCaseView-shaped bed.updated payload to a known bed", () => {
    let state = snapshot([a01, a02], [anila], { selectedEmergencyId: "em-anila" });
    state = applyBedEvent(state, {
      id: "em-anila",
      bedNumber: "A-02",
      status: "IN_TREATMENT",
      bedStatus: "OCCUPIED",
      zoneCode: "ER-A",
      patient: { fullName: "Anila Gjoka" },
      assigned_bed_id: "bed-a02",
      emergencyId: "em-anila",
    });
    expect(state.beds["bed-a02"].status).toBe("OCCUPIED");
    expect(state.beds["bed-a02"].emergencyId).toBe("em-anila");
    expect(state.beds["bed-a01"].emergencyId).toBeNull();
    expect(state.selectedBedId).toBe("bed-a02");
  });
});

describe("selectBed", () => {
  it("selects an empty bed without keeping a stale patient", () => {
    let state = snapshot([a01, a02], [anila], { selectedEmergencyId: "em-anila" });
    state = selectBed(state, "bed-a02");
    expect(state.selectedEmergencyId).toBeNull();
    expect(state.selectedBedId).toBe("bed-a02");
  });
});
