package al.lifesos.er;

import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import al.lifesos.api.ApiException;
import al.lifesos.demo.DemoProperties;
import al.lifesos.security.StaffPrincipal;
import al.lifesos.security.WsDestinations;

@Service
public class ErAccess {

	private final JdbcTemplate jdbc;
	private final DemoProperties demo;

	public ErAccess(JdbcTemplate jdbc, DemoProperties demo) {
		this.jdbc = jdbc;
		this.demo = demo;
	}

	public boolean isHead(StaffPrincipal principal) {
		return principal != null && "HEAD_DOCTOR".equals(principal.role());
	}

	public boolean isDoctor(StaffPrincipal principal) {
		return principal != null && "DOCTOR".equals(principal.role());
	}

	public boolean isAdmin(StaffPrincipal principal) {
		return principal != null && "ADMIN".equals(principal.role());
	}

	public List<String> chatZoneCodes(StaffPrincipal principal) {
		if (isHead(principal) || isAdmin(principal)) {
			return jdbc.queryForList("SELECT code FROM hospital_zones ORDER BY code", String.class);
		}
		return jdbc.queryForList(
				"""
						SELECT DISTINCT z.code
						FROM hospital_zones z
						WHERE z.id IN (
						  SELECT zone_id FROM zone_staff WHERE user_id = ?
						  UNION
						  SELECT zone_id FROM zone_shifts
						  WHERE user_id = ? AND status = 'SCHEDULED'
						    AND start_time <= now() AND now() < end_time
						)
						ORDER BY z.code
						""",
				String.class,
				principal.userId(),
				principal.userId());
	}

	public boolean canChatZone(StaffPrincipal principal, String code) {
		if (principal == null || code == null || code.isBlank()) {
			return false;
		}
		if ("ALL".equals(code) || "TRIAGE".equals(code)) {
			return true;
		}
		if (isHead(principal) || isAdmin(principal)) {
			return zoneExists(code);
		}
		return chatZoneCodes(principal).contains(code);
	}

	public List<String> myZoneCodes(UUID userId, String role) {
		if ("HEAD_DOCTOR".equals(role)) {
			return jdbc.queryForList("SELECT code FROM hospital_zones ORDER BY code", String.class);
		}
		return jdbc.queryForList(
				"""
						SELECT z.code
						FROM zone_shifts s
						JOIN hospital_zones z ON z.id = s.zone_id
						WHERE s.user_id = ?
						  AND s.status = 'SCHEDULED'
						  AND s.start_time <= now() AND now() < s.end_time
						ORDER BY z.code
						""",
				String.class,
				userId);
	}

	public List<String> myZoneCodes(StaffPrincipal principal) {
		return myZoneCodes(principal.userId(), principal.role());
	}

	public boolean zoneExists(String code) {
		Integer count = jdbc.queryForObject(
				"SELECT count(*) FROM hospital_zones WHERE code = ?", Integer.class, code);
		return count != null && count > 0;
	}

	public boolean canReadZone(StaffPrincipal principal, String code) {
		if (principal == null || code == null || code.isBlank()) {
			return false;
		}
		if (isHead(principal)) {
			return zoneExists(code);
		}
		return myZoneCodes(principal).contains(code);
	}

	public void requireHead(StaffPrincipal principal) {
		if (!isHead(principal)) {
			throw ApiException.forbidden("Only the head doctor can do this");
		}
	}

	public boolean canAssign(StaffPrincipal principal) {
		if (isHead(principal)) {
			return true;
		}
		return demo.isAdminCanAssign() && principal != null && "ADMIN".equals(principal.role());
	}

	public void requireAssign(StaffPrincipal principal) {
		if (!canAssign(principal)) {
			throw ApiException.forbidden("Only the head doctor can do this");
		}
	}

	public void requireZone(StaffPrincipal principal, String code) {
		if (isHead(principal)) {
			if (!zoneExists(code)) {
				throw ApiException.notFound("Unknown room");
			}
			return;
		}
		if (!canReadZone(principal, code)) {
			throw ApiException.forbidden("This room is not assigned to you");
		}
	}

	public String zoneCodeOfEmergency(UUID emergencyId) {
		List<String> rows = jdbc.queryForList(
				"""
						SELECT z.code
						FROM emergencies e
						LEFT JOIN beds b ON b.id = e.assigned_bed_id
						LEFT JOIN hospital_zones z ON z.id = b.zone_id
						WHERE e.id = ?
						""",
				String.class,
				emergencyId);
		if (rows.isEmpty()) {
			return null;
		}
		return rows.get(0);
	}

	public boolean emergencyExists(UUID emergencyId) {
		Integer count = jdbc.queryForObject(
				"SELECT count(*) FROM emergencies WHERE id = ?", Integer.class, emergencyId);
		return count != null && count > 0;
	}

	public void requireEmergency(StaffPrincipal principal, UUID emergencyId) {
		if (!emergencyExists(emergencyId)) {
			if (isHead(principal)) {
				throw ApiException.notFound("Unknown emergency");
			}
			throw ApiException.forbidden("This case is not in your rooms");
		}
		if (isHead(principal) || (principal != null && "ADMIN".equals(principal.role()))) {
			return;
		}
		String zone = zoneCodeOfEmergency(emergencyId);
		if (zone == null && isDoctor(principal)) {
			return;
		}
		if (zone == null || !canReadZone(principal, zone)) {
			throw ApiException.forbidden("This case is not in your rooms");
		}
	}

	public boolean canSubscribe(StaffPrincipal principal, String destination) {
		if (principal == null || destination == null) {
			return false;
		}
		if (!WsDestinations.allowed(principal.role(), destination)) {
			return false;
		}
		if (WsDestinations.ER_ALERTS.equals(destination)) {
			return isHead(principal);
		}
		if (destination.startsWith(WsDestinations.ER_ALERTS + "/")) {
			String code = destination.substring(WsDestinations.ER_ALERTS.length() + 1);
			if (code.isBlank() || code.contains("/")) {
				return false;
			}
			return canReadZone(principal, code);
		}
		return true;
	}

}
