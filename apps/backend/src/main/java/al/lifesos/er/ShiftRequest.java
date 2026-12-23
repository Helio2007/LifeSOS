package al.lifesos.er;

public record ShiftRequest(String userId, String zoneCode, String startTime, String endTime) {
}
