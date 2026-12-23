package al.lifesos.er;

import java.util.List;

public record IntakeRequest(
		String origin,
		String ambulanceId,
		String priority,
		String chiefComplaint,
		PatientIntake patient,
		List<String> symptoms,
		VitalsIntake vitals,
		Integer etaMinutes) {

	public record PatientIntake(
			String firstName,
			String lastName,
			Integer age,
			String sex,
			Boolean unidentified) {
	}

	public record VitalsIntake(
			Integer heartRateBpm,
			Integer systolicMmhg,
			Integer diastolicMmhg,
			Integer spo2Percent,
			Integer respiratoryRate,
			Double temperatureC) {
	}
}
