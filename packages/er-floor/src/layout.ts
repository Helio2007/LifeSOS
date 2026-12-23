import type { FloorBed, FloorRoom, FloorRoomInput } from "./types";

export const FLOOR_W = 1280;
export const FLOOR_H = 720;

interface Slot {
  bedNumber: string;
  x: number;
  y: number;
}

function grid(prefix: string, cols: number, rows: number, x0: number, y0: number, dx: number, dy: number): Slot[] {
  const slots: Slot[] = [];
  let n = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        bedNumber: `${prefix}-${String(n).padStart(2, "0")}`,
        x: x0 + c * dx,
        y: y0 + r * dy,
      });
      n += 1;
    }
  }
  return slots;
}

const ROOMS = [
  {
    code: "TRAUMA",
    name: "Trauma bay",
    x: 28,
    y: 36,
    w: 280,
    h: 648,
    slots: grid("T", 2, 3, 86, 140, 128, 170),
  },
  {
    code: "ER-A",
    name: "Salla e Urgjencës A",
    x: 332,
    y: 36,
    w: 460,
    h: 312,
    slots: grid("A", 4, 3, 378, 110, 105, 82),
  },
  {
    code: "ER-B",
    name: "Salla e Urgjencës B",
    x: 332,
    y: 372,
    w: 460,
    h: 312,
    slots: grid("B", 4, 3, 378, 446, 105, 82),
  },
  {
    code: "ICU",
    name: "Intensive care",
    x: 816,
    y: 36,
    w: 428,
    h: 648,
    slots: grid("I", 2, 3, 900, 140, 150, 170),
  },
];

export function lockedFloorSpec() {
  return {
    viewBox: { w: FLOOR_W, h: FLOOR_H },
    rooms: ROOMS.map((room) => ({
      code: room.code,
      beds: room.slots.length,
      x: room.x,
      y: room.y,
      w: room.w,
      h: room.h,
    })),
    bedCount: ROOMS.reduce((n, room) => n + room.slots.length, 0),
    codes: ROOMS.map((room) => room.code),
  };
}

export function isPersistedBed(bed: { id: string }): boolean {
  return Boolean(bed.id) && !bed.id.startsWith("layout:");
}

export function mergeFloor(
  apiRooms: FloorRoomInput[],
  options?: { onlyApiRooms?: boolean },
): FloorRoom[] {
  const byNumber = new Map<string, FloorRoomInput["beds"][number] & { roomCode: string; roomName: string; roomId: string }>();
  for (const room of apiRooms) {
    for (const bed of room.beds) {
      byNumber.set(bed.bedNumber, { ...bed, roomCode: room.code, roomName: room.name, roomId: room.id });
    }
  }

  const specs = options?.onlyApiRooms
    ? ROOMS.filter((spec) => apiRooms.some((room) => room.code === spec.code))
    : ROOMS;

  return specs.map((spec) => {
    const api = apiRooms.find((room) => room.code === spec.code);
    const beds: FloorBed[] = spec.slots.map((slot) => {
      const hit = byNumber.get(slot.bedNumber);
      return {
        id: hit?.id ?? `layout:${slot.bedNumber}`,
        bedNumber: slot.bedNumber,
        roomCode: spec.code,
        roomName: spec.name,
        status: hit?.status ?? "AVAILABLE",
        patientName: hit?.patientName ?? null,
        caseStatus: hit?.caseStatus ?? null,
        priority: hit?.priority ?? null,
        emergencyId: hit?.emergencyId ?? null,
        statusChangedAt: hit?.statusChangedAt ?? null,
        x: slot.x,
        y: slot.y,
      };
    });
    return {
      id: api?.id ?? spec.code,
      code: spec.code,
      name: api?.name ?? spec.name,
      headDoctor: api?.headDoctor ?? null,
      x: spec.x,
      y: spec.y,
      w: spec.w,
      h: spec.h,
      beds,
    };
  });
}
