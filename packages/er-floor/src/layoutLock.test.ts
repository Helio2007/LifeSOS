import { describe, expect, it } from "vitest";
import { FLOOR_H, FLOOR_W } from "./layout";
import { canAssignPatients } from "./types";

describe("locked floor geometry", () => {
  it("keeps a stable SVG viewBox independent of beds", () => {
    expect(FLOOR_W).toBe(1280);
    expect(FLOOR_H).toBe(720);
  });

  it("lets admin assign in the demo UI role set", () => {
    expect(canAssignPatients("HEAD_DOCTOR")).toBe(true);
    expect(canAssignPatients("ADMIN")).toBe(true);
    expect(canAssignPatients("DOCTOR")).toBe(false);
  });
});
