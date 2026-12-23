package al.lifesos.er;

public record VitalsView(
		int heartRateBpm,
		int systolicMmhg,
		int diastolicMmhg,
		int spo2Percent,
		int respiratoryRate,
		double temperatureC,
		String recordedAt,
		String consciousness) {
}
