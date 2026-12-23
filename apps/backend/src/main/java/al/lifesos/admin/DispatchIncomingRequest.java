package al.lifesos.admin;

public record DispatchIncomingRequest(
		String firstName,
		String lastName,
		Integer age,
		String sex,
		String incidentType,
		String priority,
		String ambulanceId,
		Integer etaMinutes,
		Integer heartRateBpm,
		Integer systolicMmhg,
		Integer diastolicMmhg,
		Integer spo2Percent,
		Integer respiratoryRate,
		Double temperatureC,
		String consciousness,
		String symptoms,
		String paramedicNotes) {
}
