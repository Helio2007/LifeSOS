package al.lifesos.er;

import java.util.List;

public record ErCaseView(
		String id,
		String caseNumber,
		String status,
		String priority,
		String createdAt,
		String updatedAt,
		String eta,
		String zoneCode,
		String bedNumber,
		String ambulanceId,
		String assignedDoctor,
		String assignedDoctorId,
		boolean critical,
		PatientView patient,
		List<String> symptoms,
		VitalsView vitals,
		List<NoteView> notes,
		String bedStatus,
		Double latitude,
		Double longitude,
		boolean noBedAssigned,
		String origin,
		String incidentType) {
}
