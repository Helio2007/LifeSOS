import { describe, expect, it } from "vitest";
import { FLOOR_H, FLOOR_W, lockedFloorSpec } from "./layout";
import { canAssignPatients } from "./types";

describe("locked floor geometry", () => {
  it("keeps a stable SVG viewBox independent of beds", () => {
    expect(FLOOR_W).toBe(1280);
    expect(FLOOR_H).toBe(720);
  });

  it("locks four rooms and 36 bed slots", () => {
    const spec = lockedFloorSpec();
    expect(spec.codes).toEqual(["TRAUMA", "ER-A", "ER-B", "ICU"]);
    expect(spec.bedCount).toBe(36);
    expect(spec.rooms.map((room) => room.beds)).toEqual([6, 12, 12, 6]);
  });

  it("lets admin assign in the demo UI role set", () => {
    expect(canAssignPatients("HEAD_DOCTOR")).toBe(true);
    expect(canAssignPatients("ADMIN")).toBe(true);
    expect(canAssignPatients("DOCTOR")).toBe(false);
  });
});
