package al.lifesos.er;

public record BedView(
		String id,
		String bedNumber,
		String status,
		String patientName,
		String caseStatus,
		String priority,
		String emergencyId,
		String statusChangedAt) {
}
