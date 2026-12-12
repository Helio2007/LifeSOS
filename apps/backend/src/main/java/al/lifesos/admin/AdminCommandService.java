package al.lifesos.admin;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import al.lifesos.api.ApiException;
import al.lifesos.er.ErEventPublisher;
import al.lifesos.security.StaffPrincipal;

@Service
public class AdminCommandService {

	private static final Set<String> AMBULANCE_STATUS = Set.of("AVAILABLE", "BUSY", "OFFLINE");

	private final JdbcTemplate jdbc;
	private final ErEventPublisher events;

	public AdminCommandService(JdbcTemplate jdbc, ErEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	@Transactional
	public Map<String, Object> broadcast(StaffPrincipal actor, AnnouncementBody body) {
		if (body == null || body.body() == null || body.body().isBlank()) {
			throw ApiException.badRequest("Announcement text is required");
		}
		String severity = body.severity() == null ? "INFO" : body.severity().strip().toUpperCase();
		if (!Set.of("INFO", "WARNING", "CRITICAL").contains(severity)) {
			throw ApiException.badRequest("severity must be INFO, WARNING or CRITICAL");
		}
		String target = body.target() == null || body.target().isBlank() ? "ALL" : body.target().strip();
		UUID id = UUID.randomUUID();
		jdbc.update(
				"""
						INSERT INTO announcements (id, severity, target, body, created_by)
						VALUES (?, ?, ?, ?, ?)
						""",
				id, severity, target, body.body().strip(), actor.userId());
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'CREATE', 'announcement', ?, ?::jsonb, true, 'command-center', ?)
						""",
				actor.userId(), id, "{\"severity\":\"" + severity + "\"}", body.body().strip());
		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("id", id.toString());
		payload.put("severity", severity);
		payload.put("target", target);
		payload.put("body", body.body().strip());
		payload.put("createdBy", actor.name());
		String zone = "ALL".equalsIgnoreCase(target) ? null : target;
		events.publish("announcement", zone, payload);
		return payload;
	}

	public List<Map<String, Object>> recent() {
		return jdbc.queryForList(
				"""
						SELECT a.id, a.severity, a.target, a.body, a.created_at,
						       u.first_name || ' ' || u.last_name AS created_by
						FROM announcements a JOIN users u ON u.id = a.created_by
						ORDER BY a.created_at DESC LIMIT 20
						""");
	}

	@Transactional
	public void markBedAvailable(StaffPrincipal actor, UUID bedId) {
		List<Map<String, Object>> rows = jdbc.queryForList(
				"""
						SELECT b.id, b.status, b.bed_number, z.code AS zone_code
						FROM beds b JOIN hospital_zones z ON z.id = b.zone_id
						WHERE b.id = ?
						FOR UPDATE OF b
						""",
				bedId);
		if (rows.isEmpty()) {
			throw ApiException.notFound("Unknown bed");
		}
		String current = String.valueOf(rows.get(0).get("status"));
		if (!"NEEDS_CLEANING".equals(current)) {
			throw ApiException.conflict("BED_NOT_DIRTY", "Admin can only mark NEEDS_CLEANING beds as AVAILABLE");
		}
		jdbc.update(
				"""
						UPDATE beds
						SET status = 'AVAILABLE', status_changed_at = now(), updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				bedId);
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, old_value, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'UPDATE', 'bed', ?, '{"bed_status":"NEEDS_CLEANING"}'::jsonb,
						        '{"bed_status":"AVAILABLE"}'::jsonb, true, 'command-center', 'Housekeeping')
						""",
				actor.userId(), bedId);
		events.publish("bed.updated", String.valueOf(rows.get(0).get("zone_code")), Map.of(
				"id", bedId.toString(),
				"bedNumber", rows.get(0).get("bed_number"),
				"status", "AVAILABLE"));
	}

	@Transactional
	public void setAmbulanceStatus(StaffPrincipal actor, UUID ambulanceId, String raw) {
		if (raw == null || !AMBULANCE_STATUS.contains(raw)) {
			throw ApiException.badRequest("Ambulance status must be AVAILABLE, BUSY or OFFLINE");
		}
		int updated = jdbc.update(
				"UPDATE ambulances SET status = ?, updated_at = now() WHERE id = ?", raw, ambulanceId);
		if (updated == 0) {
			throw ApiException.notFound("Unknown ambulance");
		}
		events.publish("ambulance.location", null, Map.of(
				"ambulanceId", ambulanceId.toString(),
				"status", raw,
				"updatedBy", actor.name()));
	}

}
