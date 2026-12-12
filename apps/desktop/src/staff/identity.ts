import type { RfidVerifyResponse } from "@lifesos/contracts";

export function staffHeadline(staff: RfidVerifyResponse): string {
  const doctor = staff.role === "PHYSICIAN" ? "Dr. " : "";
  const role = staff.displayRole ?? staff.role;
  const room = staff.zoneCode ? `, ${staff.zoneCode}` : "";
  return `${doctor}${staff.name}, ${role}${room}`;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
