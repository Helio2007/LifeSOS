package al.lifesos.fleet;

import java.time.Instant;
import java.util.UUID;

public record LocationFix(
		UUID ambulanceId,
		String code,
		String status,
		double latitude,
		double longitude,
		Double speedKmh,
		Double headingDeg,
		Instant recordedAt,
		int etaMinutes,
		double metersToHospital) {
}
