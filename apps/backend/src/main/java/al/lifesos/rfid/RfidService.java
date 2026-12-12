package al.lifesos.rfid;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RfidService {

	private final JdbcTemplate jdbc;

	public RfidService(JdbcTemplate jdbc) {
		this.jdbc = jdbc;
	}

	public List<RfidDemoCard> demoCards() {
		return jdbc.query(
				"""
						SELECT c.uid, u.username, u.first_name, u.last_name, u.role
						FROM rfid_cards c
						JOIN users u ON u.id = c.user_id
						WHERE c.status = 'ACTIVE'
						ORDER BY u.role, u.last_name
						""",
				(rs, rowNum) -> new RfidDemoCard(
						rs.getString("uid"),
						rs.getString("username"),
						rs.getString("first_name") + " " + rs.getString("last_name"),
						rs.getString("role")));
	}

	public List<RfidBindTarget> bindTargets() {
		return jdbc.query(
				"""
						SELECT username, first_name, last_name, role
						FROM users
						WHERE status = 'ACTIVE'
						  AND role IN ('HEAD_DOCTOR', 'DOCTOR', 'ADMIN')
						ORDER BY
						  CASE role WHEN 'HEAD_DOCTOR' THEN 0 WHEN 'DOCTOR' THEN 1 ELSE 2 END,
						  last_name
						""",
				(rs, rowNum) -> new RfidBindTarget(
						rs.getString("username"),
						rs.getString("first_name") + " " + rs.getString("last_name"),
						rs.getString("role")));
	}

	@Transactional
	public RfidVerifyResponse verify(String rawUid) {
		String uid = RfidUid.normalize(rawUid);
		if (!RfidUid.valid(uid)) {
			auditDenied(null, uid, "UID format invalid");
			throw new RfidException(HttpStatus.BAD_REQUEST, "INVALID_UID", uid,
					"RFID UID must be 4–64 hex characters");
		}

		List<Map<String, Object>> rows = jdbc.queryForList(
				"""
						SELECT c.id AS card_id, c.status AS card_status, c.expires_at,
						       u.id AS user_id, u.username, u.first_name, u.last_name,
						       u.role, u.status AS user_status
						FROM rfid_cards c
						JOIN users u ON u.id = c.user_id
						WHERE c.uid = ?
						""",
				uid);

		if (rows.isEmpty()) {
			auditDenied(null, uid, "Unknown UID");
			throw new RfidException(HttpStatus.UNAUTHORIZED, "UNKNOWN_UID", uid,
					"Unknown RFID card " + uid + ". Bind it to an ER staff member to use this reader.");
		}

		Map<String, Object> row = rows.get(0);
		String cardStatus = String.valueOf(row.get("card_status"));
		String userStatus = String.valueOf(row.get("user_status"));
		Object expiresAt = row.get("expires_at");
		UUID userId = asUuid(row.get("user_id"));

		if (!"ACTIVE".equals(cardStatus)) {
			auditDenied(userId, uid, "Card " + cardStatus);
			throw new RfidException(HttpStatus.UNAUTHORIZED, "CARD_" + cardStatus, uid,
					"RFID card is " + cardStatus.toLowerCase());
		}
		Instant expires = instantOf(expiresAt);
		if (expires != null && expires.isBefore(Instant.now())) {
			auditDenied(userId, uid, "Card expired");
			throw new RfidException(HttpStatus.UNAUTHORIZED, "CARD_EXPIRED", uid, "RFID card is expired");
		}
		if (!"ACTIVE".equals(userStatus)) {
			auditDenied(userId, uid, "User inactive");
			throw new RfidException(HttpStatus.UNAUTHORIZED, "USER_INACTIVE", uid, "Staff account is inactive");
		}

		jdbc.update("UPDATE rfid_cards SET last_used_at = now() WHERE uid = ?", uid);
		auditScan(userId, uid);
		return session(row);
	}

	@Transactional
	public RfidVerifyResponse bind(String rawUid, String username) {
		String uid = RfidUid.normalize(rawUid);
		if (!RfidUid.valid(uid)) {
			throw new RfidException(HttpStatus.BAD_REQUEST, "INVALID_UID", uid,
					"RFID UID must be 4–64 hex characters");
		}
		if (username == null || username.isBlank()) {
			throw new RfidException(HttpStatus.BAD_REQUEST, "INVALID_USER", uid, "username is required");
		}

		List<Map<String, Object>> users = jdbc.queryForList(
				"""
						SELECT id, username, first_name, last_name, role, status
						FROM users
						WHERE username = ?
						""",
				username.trim());
		if (users.isEmpty()) {
			throw new RfidException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", uid, "No staff user " + username);
		}
		Map<String, Object> user = users.get(0);
		if (!"ACTIVE".equals(String.valueOf(user.get("status")))) {
			throw new RfidException(HttpStatus.CONFLICT, "USER_INACTIVE", uid, "Staff account is inactive");
		}
		UUID userId = asUuid(user.get("id"));

		List<Map<String, Object>> existing = jdbc.queryForList(
				"SELECT user_id, status FROM rfid_cards WHERE uid = ?", uid);
		if (!existing.isEmpty()) {
			UUID owner = asUuid(existing.get(0).get("user_id"));
			if (!owner.equals(userId)) {
				throw new RfidException(HttpStatus.CONFLICT, "UID_TAKEN", uid,
						"Card " + uid + " is already assigned to another staff member");
			}
		}
		jdbc.update(
				"UPDATE rfid_cards SET status = 'INACTIVE' WHERE user_id = ? AND status = 'ACTIVE' AND uid <> ?",
				userId, uid);
		if (!existing.isEmpty()) {
			jdbc.update(
					"""
							UPDATE rfid_cards
							SET status = 'ACTIVE', revoked_at = NULL, last_used_at = now()
							WHERE uid = ?
							""",
					uid);
		}
		else {
			jdbc.update(
					"""
							INSERT INTO rfid_cards (uid, user_id, status, issued_at)
							VALUES (?, ?, 'ACTIVE', now())
							""",
					uid, userId);
		}

		return verify(uid);
	}

	private RfidVerifyResponse session(Map<String, Object> row) {
		UUID userId = asUuid(row.get("user_id"));
		String name = row.get("first_name") + " " + row.get("last_name");
		String dbRole = String.valueOf(row.get("role"));
		return new RfidVerifyResponse(
				userId.toString(),
				name,
				contractRole(dbRole),
				"rfid-" + userId + "-" + System.currentTimeMillis());
	}

	private static String contractRole(String dbRole) {
		return switch (dbRole) {
			case "DOCTOR", "HEAD_DOCTOR" -> "PHYSICIAN";
			case "PARAMEDIC" -> "PARAMEDIC";
			case "ADMIN" -> "ADMIN";
			default -> dbRole;
		};
	}

	private void auditScan(UUID userId, String uid) {
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'RFID_SCAN', 'user', ?, ?::jsonb, true, 'er-desktop', 'RFID unlock')
						""",
				userId, userId, uidJson(uid));
	}

	private void auditDenied(UUID userId, String uid, String details) {
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'ACCESS_DENIED', 'rfid_card', ?, ?::jsonb, false, 'er-desktop', ?)
						""",
				userId, userId, uidJson(uid), details);
	}

	private static UUID asUuid(Object value) {
		return switch (value) {
			case UUID uuid -> uuid;
			case String text -> UUID.fromString(text);
			default -> throw new IllegalStateException("Expected UUID, got " + value);
		};
	}

	private static Instant instantOf(Object value) {
		return switch (value) {
			case null -> null;
			case java.sql.Timestamp ts -> ts.toInstant();
			case OffsetDateTime odt -> odt.toInstant();
			case Instant instant -> instant;
			default -> null;
		};
	}

	private static String uidJson(String uid) {
		return "{\"uid\":\"" + uid.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}";
	}

}
