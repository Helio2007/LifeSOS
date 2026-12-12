package al.lifesos.rfid;

public record RfidVerifyResponse(
		String staffId,
		String name,
		String role,
		String token,
		String initials,
		String zoneCode,
		String zoneName,
		String displayRole,
		String specialty,
		String shiftStart,
		String shiftEnd,
		String photoUrl) {
}
