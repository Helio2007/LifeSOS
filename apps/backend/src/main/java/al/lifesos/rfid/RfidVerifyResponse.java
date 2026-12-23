package al.lifesos.rfid;

import java.util.List;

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
		String photoUrl,
		List<String> myRooms) {
}
