package al.lifesos.rfid;

import java.time.Instant;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import al.lifesos.er.ErAccess;
import al.lifesos.security.JwtService;

@Service
public class RfidService {

	private final JdbcTemplate jdbc;
	private final JwtService jwt;
	private final ErAccess access;

	public RfidService(JdbcTemplate jdbc, JwtService jwt, ErAccess access) {
		this.jdbc = jdbc;
		this.jwt = jwt;
		this.access = access;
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
						  AND role IN ('HEAD_DOCTOR', 'DOCTOR')
						ORDER BY
						  CASE role WHEN 'HEAD_DOCTOR' THEN 0 ELSE 1 END,
						  last_name
						""",
				(rs, rowNum) -> new RfidBindTarget(
						rs.getString("username"),
						rs.getString("first_name") + " " + rs.getString("last_name"),
						rs.getString("role")));
	}

	@Transactional
	public RfidVerifyResponse verify(String rawUid) {
		return verify(rawUid, null);
	}

	@Transactional
	public RfidVerifyResponse verify(String rawUid, String client) {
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
					"Unknown RFID card. This card is not linked to anyone.");
		}

		Map<String, Object> row = rows.get(0);
		String cardStatus = String.valueOf(row.get("card_status"));
		String userStatus = String.valueOf(row.get("user_status"));
		Object expiresAt = row.get("expires_at");
		UUID userId = asUuid(row.get("user_id"));
		String dbRole = String.valueOf(row.get("role"));

		if (!"ACTIVE".equals(cardStatus)) {
			auditDenied(userId, uid, "Card " + cardStatus);
			throw new RfidException(HttpStatus.UNAUTHORIZED, "CARD_" + cardStatus, uid,
					"RFID card is " + cardStatus.toLowerCase(Locale.ROOT) + ". Nobody was signed in.");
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

		String app = client == null ? "" : client.strip().toUpperCase(Locale.ROOT);
		if (!app.isEmpty()) {
			enforceClient(app, dbRole, userId, uid);
		}

		jdbc.update("UPDATE rfid_cards SET last_used_at = now() WHERE uid = ?", uid);
		auditScan(userId, uid, app);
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

		return verify(uid, null);
	}

	private void enforceClient(String app, String dbRole, UUID userId, String uid) {
		switch (app) {
			case "DESKTOP" -> {
				if ("ADMIN".equals(dbRole)) {
					auditDenied(userId, uid, "Admin card on ER terminal");
					throw new RfidException(HttpStatus.FORBIDDEN, "WRONG_APP", uid,
							"This card has no access to the ER terminal");
				}
				if ("PARAMEDIC".equals(dbRole)) {
					auditDenied(userId, uid, "Paramedic card on ER terminal");
					throw new RfidException(HttpStatus.FORBIDDEN, "WRONG_APP", uid,
							"This card has no access to the ER terminal");
				}
				if (!"DOCTOR".equals(dbRole) && !"HEAD_DOCTOR".equals(dbRole)) {
					auditDenied(userId, uid, "Role " + dbRole + " on ER terminal");
					throw new RfidException(HttpStatus.FORBIDDEN, "WRONG_APP", uid,
							"This card has no access to the ER terminal");
				}
			}
			case "WEB" -> {
				if (!"ADMIN".equals(dbRole)) {
					auditDenied(userId, uid, dbRole + " card on Command Center");
					throw new RfidException(HttpStatus.FORBIDDEN, "WRONG_APP", uid,
							"This card has no access to the Command Center");
				}
			}
			case "MOBILE" -> {
				if (!"PARAMEDIC".equals(dbRole)) {
					auditDenied(userId, uid, dbRole + " card on mobile");
					throw new RfidException(HttpStatus.FORBIDDEN, "WRONG_APP", uid,
							"This card has no access to the paramedic app");
				}
				Integer onShift = jdbc.queryForObject(
						"""
								SELECT count(*) FROM work_schedules
								WHERE user_id = ? AND status = 'SCHEDULED'
								  AND start_time <= now() AND now() < end_time
								""",
						Integer.class, userId);
				if (onShift == null || onShift == 0) {
					auditDenied(userId, uid, "Paramedic outside shift");
					throw new RfidException(HttpStatus.FORBIDDEN, "OUTSIDE_SHIFT", uid,
							"Login allowed only during a scheduled shift");
				}
			}
			default -> {
				auditDenied(userId, uid, "Unknown client " + app);
				throw new RfidException(HttpStatus.BAD_REQUEST, "INVALID_CLIENT", uid,
						"Unknown client. Use DESKTOP, WEB or MOBILE.");
			}
		}
	}

	public RfidVerifyResponse sessionFor(UUID userId) {
		List<Map<String, Object>> rows = jdbc.queryForList(
				"""
						SELECT id AS user_id, first_name, last_name, role
						FROM users
						WHERE id = ? AND status = 'ACTIVE'
						""",
				userId);
		if (rows.isEmpty()) {
			throw new RfidException(HttpStatus.UNAUTHORIZED, "INACTIVE", null, "This account is no longer active");
		}
		return session(rows.get(0));
	}

	private RfidVerifyResponse session(Map<String, Object> row) {
		UUID userId = asUuid(row.get("user_id"));
		String first = String.valueOf(row.get("first_name"));
		String last = String.valueOf(row.get("last_name"));
		String name = first + " " + last;
		String dbRole = String.valueOf(row.get("role"));
		List<String> myRooms = access.myZoneCodes(userId, dbRole);
		Map<String, Object> zone = lookupZone(userId, dbRole, myRooms);
		String zoneCode = zone == null ? null : String.valueOf(zone.get("code"));
		String zoneName = zone == null ? null : String.valueOf(zone.get("name"));
		ZonedDateTime[] shift = shiftWindow(userId);
		return new RfidVerifyResponse(
				userId.toString(),
				name,
				contractRole(dbRole),
				jwt.issue(userId, dbRole, name),
				initials(first, last),
				zoneCode,
				zoneName,
				displayRole(dbRole),
				specialty(name, dbRole),
				shift[0].toInstant().toString(),
				shift[1].toInstant().toString(),
				null,
				myRooms);
	}

	private static String specialty(String name, String dbRole) {
		return switch (name) {
			case "Elira Hoxha" -> "Emergency medicine";
			case "Genti Marku" -> "Internal medicine";
			case "Sonila Leka" -> "Trauma surgery";
			case "Ilir Basha" -> "Emergency medicine";
			default -> "HEAD_DOCTOR".equals(dbRole) ? "Emergency medicine" : "General medicine";
		};
	}

	/** Prefer the active zone_shift window; fall back to the fictional day/night desk hours. */
	private ZonedDateTime[] shiftWindow(UUID userId) {
		List<Map<String, Object>> shifts = jdbc.queryForList(
				"""
						SELECT start_time, end_time
						FROM zone_shifts
						WHERE user_id = ? AND status = 'SCHEDULED'
						  AND start_time <= now() AND now() < end_time
						ORDER BY start_time
						LIMIT 1
						""",
				userId);
		if (!shifts.isEmpty()) {
			return new ZonedDateTime[] {
					zoned(shifts.get(0).get("start_time")),
					zoned(shifts.get(0).get("end_time"))
			};
		}
		return demoShift();
	}

	/** Fictional ER day/night windows when no zone_shift is active. */
	private static ZonedDateTime[] demoShift() {
		ZonedDateTime now = ZonedDateTime.now(ZoneId.of("Europe/Tirane"));
		int hour = now.getHour();
		if (hour < 7) {
			return new ZonedDateTime[] {
					now.minusDays(1).with(LocalTime.of(19, 0)),
					now.with(LocalTime.of(7, 0))
			};
		}
		if (hour < 19) {
			return new ZonedDateTime[] {
					now.with(LocalTime.of(7, 0)),
					now.with(LocalTime.of(19, 0))
			};
		}
		return new ZonedDateTime[] {
				now.with(LocalTime.of(19, 0)),
				now.plusDays(1).with(LocalTime.of(7, 0))
		};
	}

	private Map<String, Object> lookupZone(UUID userId, String dbRole, List<String> myRooms) {
		if ("HEAD_DOCTOR".equals(dbRole)) {
			List<Map<String, Object>> zones = jdbc.queryForList(
					"SELECT code, name FROM hospital_zones WHERE head_doctor_id = ? ORDER BY code", userId);
			if (!zones.isEmpty()) {
				return zones.get(0);
			}
		}
		List<Map<String, Object>> onShift = jdbc.queryForList(
				"""
						SELECT z.code, z.name
						FROM zone_shifts s
						JOIN hospital_zones z ON z.id = s.zone_id
						WHERE s.user_id = ? AND s.status = 'SCHEDULED'
						  AND s.start_time <= now() AND now() < s.end_time
						ORDER BY z.code
						""",
				userId);
		if (!onShift.isEmpty()) {
			return onShift.get(0);
		}
		List<Map<String, Object>> assigned = jdbc.queryForList(
				"""
						SELECT z.code, z.name
						FROM zone_staff s
						JOIN hospital_zones z ON z.id = s.zone_id
						WHERE s.user_id = ?
						ORDER BY z.code
						""",
				userId);
		if (!assigned.isEmpty()) {
			return assigned.get(0);
		}
		if (myRooms != null && !myRooms.isEmpty()) {
			List<Map<String, Object>> fallback = jdbc.queryForList(
					"SELECT code, name FROM hospital_zones WHERE code = ?", myRooms.get(0));
			return fallback.isEmpty() ? null : fallback.get(0);
		}
		return null;
	}

	private static ZonedDateTime zoned(Object value) {
		ZoneId zone = ZoneId.of("Europe/Tirane");
		return switch (value) {
			case java.sql.Timestamp ts -> ts.toInstant().atZone(zone);
			case OffsetDateTime odt -> odt.atZoneSameInstant(zone);
			case Instant instant -> instant.atZone(zone);
			default -> ZonedDateTime.now(zone);
		};
	}

	private static String initials(String first, String last) {
		String a = first == null || first.isBlank() ? "" : first.substring(0, 1);
		String b = last == null || last.isBlank() ? "" : last.substring(0, 1);
		return (a + b).toUpperCase(Locale.ROOT);
	}

	private static String displayRole(String dbRole) {
		return switch (dbRole) {
			case "HEAD_DOCTOR" -> "Head doctor";
			case "DOCTOR" -> "Doctor";
			case "ADMIN" -> "Admin";
			case "PARAMEDIC" -> "Paramedic";
			default -> dbRole;
		};
	}

	private static String contractRole(String dbRole) {
		return switch (dbRole) {
			case "DOCTOR", "HEAD_DOCTOR" -> "PHYSICIAN";
			case "PARAMEDIC" -> "PARAMEDIC";
			case "ADMIN" -> "ADMIN";
			default -> dbRole;
		};
	}

	private void auditScan(UUID userId, String uid, String client) {
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'RFID_SCAN', 'user', ?, ?::jsonb, true, ?, 'RFID unlock')
						""",
				userId, userId, uidJson(uid), client.isBlank() ? "er-desktop" : client.toLowerCase(Locale.ROOT));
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
