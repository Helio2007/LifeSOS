export function patientNameOf(
  item?: {
    patient?: { fullName?: string | null } | null;
    patientName?: string | null;
  } | null,
): string {
  return item?.patient?.fullName ?? item?.patientName ?? "";
}
