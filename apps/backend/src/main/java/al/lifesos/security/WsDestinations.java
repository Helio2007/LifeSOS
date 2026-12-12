package al.lifesos.security;

public final class WsDestinations {

	public static final String ER_ALERTS = "/topic/er";
	public static final String COMMAND_CENTER = "/topic/command";

	private WsDestinations() {
	}

	public static boolean allowed(String dbRole, String destination) {
		if (destination == null || dbRole == null) {
			return false;
		}
		if (ER_ALERTS.equals(destination)) {
			return "HEAD_DOCTOR".equals(dbRole);
		}
		if (destination.startsWith(ER_ALERTS + "/")) {
			return "DOCTOR".equals(dbRole) || "HEAD_DOCTOR".equals(dbRole);
		}
		if (destination.startsWith(COMMAND_CENTER)) {
			return "ADMIN".equals(dbRole);
		}
		return false;
	}

}
