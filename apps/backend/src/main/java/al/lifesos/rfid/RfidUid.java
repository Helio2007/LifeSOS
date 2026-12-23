package al.lifesos.rfid;

final class RfidUid {

	private RfidUid() {
	}

	/**
	 * Readers often type hex with spaces, colons, or a newline. The Databaza
	 * check is {@code ^[0-9A-F]{4,64}$}.
	 */
	static String normalize(String raw) {
		if (raw == null) {
			return "";
		}
		return raw.strip().toUpperCase().replaceAll("[^0-9A-F]", "");
	}

	static boolean valid(String uid) {
		return uid.matches("^[0-9A-F]{4,64}$");
	}

}
