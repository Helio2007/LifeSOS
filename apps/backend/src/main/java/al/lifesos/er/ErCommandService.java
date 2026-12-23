package al.lifesos.er;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import al.lifesos.api.ApiException;
import al.lifesos.security.StaffPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;

@Service
public class ErCommandService {

	private static final List<String> FLOW = List.of(
			"CREATED", "EN_ROUTE", "ARRIVED", "IN_TREATMENT", "COMPLETED");
	private static final Set<String> BED_MANAGE = Set.of(
			"AVAILABLE", "NEEDS_CLEANING", "OUT_OF_SERVICE");

	private final JdbcTemplate jdbc;
	private final ErAccess access;
	private final ErQueryService queries;
	private final ErEventPublisher events;

	public ErCommandService(
			JdbcTemplate jdbc, ErAccess access, ErQueryService queries, ErEventPublisher events) {
		this.jdbc = jdbc;
		this.access = access;
		this.queries = queries;
		this.events = events;
	}

	@Transactional
	public ErCaseView reserve(StaffPrincipal actor, UUID emergencyId, UUID toBedId) {
		access.requireAssign(actor);
		if (!access.emergencyExists(emergencyId)) {
			throw ApiException.notFound("Unknown emergency");
		}
		List<Map<String, Object>> caseRows = jdbc.queryForList(
				"SELECT id, status, assigned_bed_id FROM emergencies WHERE id = ? FOR UPDATE OF emergencies",
				emergencyId);
		Map<String, Object> emergency = caseRows.get(0);
		String status = String.valueOf(emergency.get("status"));
		if (!"CREATED".equals(status) && !"EN_ROUTE".equals(status)) {
			throw ApiException.conflict("NOT_INBOUND", "Reserve is only for incoming ambulance cases");
		}
		List<Map<String, Object>> targetRows = jdbc.queryForList(
				"""
						SELECT b.id, b.status, b.bed_number, z.code AS zone_code
						FROM beds b JOIN hospital_zones z ON z.id = b.zone_id
						WHERE b.id = ?
						FOR UPDATE OF b
						""",
				toBedId);
		if (targetRows.isEmpty()) {
			throw ApiException.notFound("Unknown bed");
		}
		Map<String, Object> target = targetRows.get(0);
		String targetStatus = String.valueOf(target.get("status"));
		UUID fromBedId = (UUID) emergency.get("assigned_bed_id");
		if (fromBedId != null && fromBedId.equals(toBedId)) {
			return queries.emergency(emergencyId);
		}
		if ("OCCUPIED".equals(targetStatus)) {
			throw ApiException.conflict("BED_OCCUPIED", "That bed is occupied");
		}
		if ("RESERVED".equals(targetStatus)) {
			throw ApiException.conflict("BED_RESERVED", "That bed is already reserved");
		}
		if (!"AVAILABLE".equals(targetStatus)) {
			throw ApiException.conflict("BED_NOT_FREE", "Target bed is not available");
		}
		String fromZone = releaseReservation(fromBedId, emergencyId, actor);
		jdbc.update(
				"""
						UPDATE beds
						SET status = 'RESERVED', status_changed_at = now(), updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				toBedId);
		jdbc.update(
				"UPDATE emergencies SET assigned_bed_id = ?, updated_at = now(), version = version + 1 WHERE id = ?",
				toBedId, emergencyId);
		jdbc.update(
				"""
						INSERT INTO emergency_status_history (emergency_id, from_status, to_status, changed_by)
						VALUES (?, ?, ?, ?)
						""",
				emergencyId, status, status, actor.userId());
		audit(actor.userId(), "BED_ASSIGNED", "bed", toBedId, emergencyId,
				json("bed_status", "AVAILABLE"),
				"{\"bed_status\":\"RESERVED\",\"bed\":\"" + target.get("bed_number") + "\"}",
				"Incoming patient reserved");
		ErCaseView view = queries.emergency(emergencyId);
		String toZone = String.valueOf(target.get("zone_code"));
		events.publish("bed.updated", toZone, view);
		events.publish("incoming.assigned", toZone, Map.of(
				"message", "Incoming " + view.priority() + " patient to " + target.get("bed_number"),
				"bedNumber", target.get("bed_number"),
				"zoneCode", toZone,
				"priority", view.priority(),
				"eta", view.eta(),
				"emergencyId", view.id(),
				"patientName", view.patient() == null ? null : view.patient().fullName(),
				"movedBy", actor.name()));
		if (fromZone != null && !fromZone.equals(toZone)) {
			events.publish("bed.updated", fromZone, view);
		}
		return view;
	}

	@Transactional
	public ErCaseView arrive(StaffPrincipal actor, UUID emergencyId) {
		if (!access.emergencyExists(emergencyId)) {
			throw ApiException.notFound("Unknown emergency");
		}
		if (!access.isHead(actor) && !"PARAMEDIC".equals(actor.role()) && !access.isAdmin(actor)
				&& !access.canAssign(actor)) {
			throw ApiException.forbidden("Only a head doctor, admin, or the paramedic can mark arrival");
		}
		if ("PARAMEDIC".equals(actor.role())) {
			Integer ok = jdbc.queryForObject(
					"""
							SELECT count(*) FROM emergencies e
							JOIN work_schedules w ON w.ambulance_id = e.ambulance_id
							WHERE e.id = ? AND w.user_id = ? AND w.status = 'SCHEDULED'
							  AND w.start_time <= now() AND now() < w.end_time
							""",
					Integer.class, emergencyId, actor.userId());
			if (ok == null || ok == 0) {
				throw ApiException.forbidden("This case is not on your ambulance");
			}
		}
		List<Map<String, Object>> rows = jdbc.queryForList(
				"SELECT status FROM emergencies WHERE id = ?", emergencyId);
		String from = String.valueOf(rows.get(0).get("status"));
		if ("ARRIVED".equals(from) || "IN_TREATMENT".equals(from) || "COMPLETED".equals(from)) {
			return queries.emergency(emergencyId);
		}
		if (!"EN_ROUTE".equals(from) && !"CREATED".equals(from)) {
			throw ApiException.conflict("INVALID_TRANSITION", "Cannot arrive from " + from);
		}
		if ("CREATED".equals(from)) {
			changeStatus(headOrSelf(actor), emergencyId, "EN_ROUTE");
		}
		return changeStatus(headOrSelf(actor), emergencyId, "ARRIVED");
	}

	private StaffPrincipal headOrSelf(StaffPrincipal actor) {
		if (access.isHead(actor)) {
			return actor;
		}
		return new StaffPrincipal(actor.userId(), "HEAD_DOCTOR", actor.name());
	}

	@Transactional
	public ErCaseView move(StaffPrincipal actor, UUID emergencyId, UUID toBedId) {
		access.requireAssign(actor);
		if (!access.emergencyExists(emergencyId)) {
			throw ApiException.notFound("Unknown emergency");
		}
		List<Map<String, Object>> preview = jdbc.queryForList(
				"SELECT status FROM emergencies WHERE id = ?", emergencyId);
		String inbound = String.valueOf(preview.get(0).get("status"));
		if ("CREATED".equals(inbound) || "EN_ROUTE".equals(inbound)) {
			return reserve(actor, emergencyId, toBedId);
		}
		List<Map<String, Object>> targetRows = jdbc.queryForList(
				"""
						SELECT b.id, b.status, b.bed_number, b.zone_id, z.code AS zone_code
						FROM beds b
						JOIN hospital_zones z ON z.id = b.zone_id
						WHERE b.id = ?
						FOR UPDATE OF b
						""",
				toBedId);
		if (targetRows.isEmpty()) {
			throw ApiException.notFound("Unknown bed");
		}
		Map<String, Object> target = targetRows.get(0);
		String targetStatus = String.valueOf(target.get("status"));
		if ("OCCUPIED".equals(targetStatus)) {
			throw ApiException.conflict("BED_OCCUPIED", "That bed is occupied");
		}
		if ("RESERVED".equals(targetStatus)) {
			throw ApiException.conflict("BED_RESERVED", "That bed is already reserved");
		}
		if (!"AVAILABLE".equals(targetStatus)) {
			throw ApiException.conflict("BED_NOT_FREE", "Target bed is not available");
		}

		List<Map<String, Object>> caseRows = jdbc.queryForList(
				"""
						SELECT e.id, e.status, e.assigned_bed_id, e.assigned_doctor_id
						FROM emergencies e
						WHERE e.id = ?
						FOR UPDATE OF e
						""",
				emergencyId);
		Map<String, Object> emergency = caseRows.get(0);
		UUID fromBedId = (UUID) emergency.get("assigned_bed_id");
		String fromZone = null;
		if (fromBedId != null) {
			if (fromBedId.equals(toBedId)) {
				return queries.emergency(emergencyId);
			}
			List<Map<String, Object>> fromRows = jdbc.queryForList(
					"""
							SELECT b.id, b.status, z.code AS zone_code
							FROM beds b JOIN hospital_zones z ON z.id = b.zone_id
							WHERE b.id = ?
							FOR UPDATE OF b
							""",
					fromBedId);
			if (!fromRows.isEmpty()) {
				fromZone = String.valueOf(fromRows.get(0).get("zone_code"));
				jdbc.update(
						"""
								UPDATE beds
								SET status = 'NEEDS_CLEANING', status_changed_at = now(),
								    updated_at = now(), version = version + 1
								WHERE id = ?
								""",
						fromBedId);
				audit(actor.userId(), "BED_RELEASED", "bed", fromBedId, emergencyId,
						json("bed_status", "OCCUPIED"), json("bed_status", "NEEDS_CLEANING"),
						"Patient moved off bed");
			}
		}

		jdbc.update(
				"""
						UPDATE beds
						SET status = 'OCCUPIED', status_changed_at = now(),
						    updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				toBedId);
		UUID doctorId = (UUID) emergency.get("assigned_doctor_id");
		if (doctorId == null) {
			doctorId = actor.userId();
		}
		jdbc.update(
				"""
						UPDATE emergencies
						SET assigned_bed_id = ?, assigned_doctor_id = ?, updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				toBedId, doctorId, emergencyId);
		audit(actor.userId(), "BED_ASSIGNED", "bed", toBedId, emergencyId,
				json("bed_status", "AVAILABLE"),
				"{\"bed_status\":\"OCCUPIED\",\"bed\":\"" + target.get("bed_number") + "\"}",
				"Head doctor moved patient");
		ErCaseView view = queries.emergency(emergencyId);
		String toZone = String.valueOf(target.get("zone_code"));
		events.publish("bed.updated", toZone, view);
		if (fromZone != null && !fromZone.equals(toZone)) {
			events.publish("bed.updated", fromZone, view);
		}
		events.publish("emergency.updated", toZone, view);
		return view;
	}

	@Transactional
	public ErCaseView changeStatus(StaffPrincipal actor, UUID emergencyId, String rawTo) {
		access.requireHead(actor);
		if (!access.emergencyExists(emergencyId)) {
			throw ApiException.notFound("Unknown emergency");
		}
		if (rawTo == null || !FLOW.contains(rawTo)) {
			throw ApiException.badRequest("Unknown status");
		}
		List<Map<String, Object>> rows = jdbc.queryForList(
				"""
						SELECT e.id, e.status, e.assigned_bed_id, e.assigned_doctor_id, e.ambulance_id,
						       e.en_route_at, e.arrived_at, e.treatment_started_at
						FROM emergencies e
						WHERE e.id = ?
						FOR UPDATE OF e
						""",
				emergencyId);
		Map<String, Object> row = rows.get(0);
		String from = String.valueOf(row.get("status"));
		if (from.equals(rawTo)) {
			return queries.emergency(emergencyId);
		}
		int fromIdx = FLOW.indexOf(from);
		int toIdx = FLOW.indexOf(rawTo);
		if (toIdx != fromIdx + 1) {
			throw ApiException.conflict("INVALID_TRANSITION",
					"Cannot change status from " + from + " to " + rawTo);
		}

		UUID doctorId = (UUID) row.get("assigned_doctor_id");
		if (("IN_TREATMENT".equals(rawTo) || "COMPLETED".equals(rawTo)) && doctorId == null) {
			doctorId = actor.userId();
		}

		Timestamp now = Timestamp.from(Instant.now());
		Timestamp enRoute = ts(row.get("en_route_at"));
		Timestamp arrived = ts(row.get("arrived_at"));
		Timestamp treatment = ts(row.get("treatment_started_at"));
		Timestamp completed = null;
		if ("EN_ROUTE".equals(rawTo) && enRoute == null) {
			enRoute = now;
		}
		if ("ARRIVED".equals(rawTo) && arrived == null) {
			arrived = now;
			if (enRoute == null) {
				enRoute = now;
			}
		}
		if ("IN_TREATMENT".equals(rawTo) && treatment == null) {
			treatment = now;
			if (arrived == null) {
				arrived = now;
			}
			if (enRoute == null) {
				enRoute = now;
			}
		}
		if ("COMPLETED".equals(rawTo)) {
			completed = now;
			if (treatment == null) {
				treatment = now;
			}
			if (arrived == null) {
				arrived = now;
			}
			if (enRoute == null) {
				enRoute = now;
			}
		}

		jdbc.update(
				"""
						UPDATE emergencies
						SET status = ?, assigned_doctor_id = ?,
						    en_route_at = ?, arrived_at = ?, treatment_started_at = ?, completed_at = ?,
						    updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				rawTo, doctorId, enRoute, arrived, treatment, completed, emergencyId);

		UUID bedId = (UUID) row.get("assigned_bed_id");
		if ("ARRIVED".equals(rawTo) && bedId != null) {
			jdbc.update(
					"""
							UPDATE beds
							SET status = 'OCCUPIED', status_changed_at = now(),
							    updated_at = now(), version = version + 1
							WHERE id = ? AND status = 'RESERVED'
							""",
					bedId);
		}
		if ("ARRIVED".equals(rawTo)) {
			UUID ambulanceId = (UUID) row.get("ambulance_id");
			if (ambulanceId != null) {
				jdbc.update(
						"""
								UPDATE ambulances SET status = 'AVAILABLE', updated_at = now()
								WHERE id = ?
								  AND NOT EXISTS (
								    SELECT 1 FROM emergencies e
								    WHERE e.ambulance_id = ambulances.id
								      AND e.id <> ?
								      AND e.status IN ('CREATED', 'EN_ROUTE')
								  )
								""",
						ambulanceId, emergencyId);
			}
		}
		if ("COMPLETED".equals(rawTo) && bedId != null) {
			jdbc.update(
					"""
							UPDATE beds
							SET status = 'NEEDS_CLEANING', status_changed_at = now(),
							    updated_at = now(), version = version + 1
							WHERE id = ?
							""",
					bedId);
			audit(actor.userId(), "BED_RELEASED", "bed", bedId, emergencyId,
					json("bed_status", "OCCUPIED"), json("bed_status", "NEEDS_CLEANING"),
					"Case completed");
		}

		jdbc.update(
				"""
						INSERT INTO emergency_status_history (emergency_id, from_status, to_status, changed_by)
						VALUES (?, ?, ?, ?)
						""",
				emergencyId, from, rawTo, actor.userId());
		audit(actor.userId(), "STATUS_CHANGE", "emergency", emergencyId, emergencyId,
				json("status", from), json("status", rawTo), actor.name());

		ErCaseView view = queries.emergency(emergencyId);
		events.publish("emergency.updated", access.zoneCodeOfEmergency(emergencyId), view);
		return view;
	}

	@Transactional
	public ErCaseView addNote(StaffPrincipal actor, UUID emergencyId, String text) {
		return addNote(actor, emergencyId, text, null);
	}

	@Transactional
	public ErCaseView addNote(StaffPrincipal actor, UUID emergencyId, String text, String category) {
		access.requireEmergency(actor, emergencyId);
		if (text == null || text.isBlank()) {
			throw ApiException.badRequest("Note text is required");
		}
		String noteType = noteCategory(category);
		jdbc.update(
				"""
						INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content)
						VALUES (?, ?, ?, ?)
						""",
				emergencyId, actor.userId(), noteType, text.strip());
		jdbc.update("UPDATE emergencies SET updated_at = now(), version = version + 1 WHERE id = ?",
				emergencyId);
		audit(actor.userId(), "UPDATE", "clinical_note", emergencyId, emergencyId,
				null, json("text", text.strip()), "Doctor note");
		ErCaseView view = queries.emergency(emergencyId);
		events.publish("emergency.updated", access.zoneCodeOfEmergency(emergencyId), view);
		return view;
	}

	@Transactional
	public ErCaseView addTreatment(StaffPrincipal actor, UUID emergencyId, TreatmentRequest body) {
		access.requireEmergency(actor, emergencyId);
		if (body == null || body.name() == null || body.name().isBlank()) {
			throw ApiException.badRequest("Treatment name is required");
		}
		String type = body.treatmentType() == null || body.treatmentType().isBlank()
				? "PROCEDURE"
				: body.treatmentType().strip().toUpperCase();
		Set<String> allowed = Set.of("PROCEDURE", "MEDICATION", "INTERVENTION", "OBSERVATION", "OTHER");
		if (!allowed.contains(type)) {
			throw ApiException.badRequest("Unknown treatment type");
		}
		jdbc.update(
				"""
						INSERT INTO treatments (emergency_id, performed_by, treatment_type, name, description, dosage, route, location)
						VALUES (?, ?, ?, ?, ?, ?, ?, 'EMERGENCY_ROOM')
						""",
				emergencyId, actor.userId(), type, body.name().strip(),
				body.description(), body.dosage(), body.route());
		jdbc.update("UPDATE emergencies SET updated_at = now(), version = version + 1 WHERE id = ?",
				emergencyId);
		audit(actor.userId(), "UPDATE", "treatment", emergencyId, emergencyId,
				null, json("name", body.name().strip()), "Treatment recorded");
		ErCaseView view = queries.emergency(emergencyId);
		events.publish("emergency.updated", access.zoneCodeOfEmergency(emergencyId), view);
		return view;
	}

	@Transactional
	public ErRoomView setRoomStatus(StaffPrincipal actor, String code, String rawStatus) {
		access.requireHead(actor);
		if (!access.zoneExists(code)) {
			throw ApiException.notFound("Unknown room");
		}
		if (!"OPEN".equals(rawStatus) && !"CLOSED".equals(rawStatus)) {
			throw ApiException.badRequest("Room status must be OPEN or CLOSED");
		}
		jdbc.update(
				"UPDATE hospital_zones SET status = ?, updated_at = now() WHERE code = ?",
				rawStatus, code);
		audit(actor.userId(), "UPDATE", "hospital_zone", null, null,
				null, json("status", rawStatus), "Room " + code + " " + rawStatus);
		ErRoomView view = queries.room(code);
		events.publish("bed.updated", code, view);
		return view;
	}

	@Transactional
	public BedView setBedStatus(StaffPrincipal actor, UUID bedId, String rawStatus) {
		access.requireHead(actor);
		if (rawStatus == null || !BED_MANAGE.contains(rawStatus)) {
			throw ApiException.badRequest("Bed status must be AVAILABLE, NEEDS_CLEANING or OUT_OF_SERVICE");
		}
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
		if ("OCCUPIED".equals(current)) {
			throw ApiException.conflict("BED_OCCUPIED", "Move the patient first");
		}
		jdbc.update(
				"""
						UPDATE beds
						SET status = ?, status_changed_at = now(), updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				rawStatus, bedId);
		audit(actor.userId(), "UPDATE", "bed", bedId, null,
				json("bed_status", current), json("bed_status", rawStatus), "Head doctor set bed status");
		String zone = String.valueOf(rows.get(0).get("zone_code"));
		BedView view = queries.bed(bedId);
		events.publish("bed.updated", zone, view);
		return view;
	}

	@Transactional
	public Map<String, Object> assignShift(StaffPrincipal actor, ShiftRequest body) {
		access.requireHead(actor);
		if (body == null || body.userId() == null || body.zoneCode() == null
				|| body.startTime() == null || body.endTime() == null) {
			throw ApiException.badRequest("userId, zoneCode, startTime and endTime are required");
		}
		UUID userId;
		try {
			userId = UUID.fromString(body.userId());
		}
		catch (IllegalArgumentException ex) {
			throw ApiException.badRequest("Invalid userId");
		}
		List<Map<String, Object>> users = jdbc.queryForList(
				"SELECT id, role FROM users WHERE id = ? AND status = 'ACTIVE'", userId);
		if (users.isEmpty()) {
			throw ApiException.notFound("Unknown staff");
		}
		String role = String.valueOf(users.get(0).get("role"));
		if (!"DOCTOR".equals(role) && !"HEAD_DOCTOR".equals(role)) {
			throw ApiException.badRequest("Shifts are for doctors");
		}
		List<Map<String, Object>> zones = jdbc.queryForList(
				"SELECT id FROM hospital_zones WHERE code = ?", body.zoneCode());
		if (zones.isEmpty()) {
			throw ApiException.notFound("Unknown room");
		}
		UUID zoneId = (UUID) zones.get(0).get("id");
		Instant start;
		Instant end;
		try {
			start = Instant.parse(body.startTime());
			end = Instant.parse(body.endTime());
		}
		catch (Exception ex) {
			throw ApiException.badRequest("startTime and endTime must be ISO-8601");
		}
		if (!end.isAfter(start)) {
			throw ApiException.badRequest("endTime must be after startTime");
		}
		try {
			jdbc.update(
					"""
							INSERT INTO zone_shifts (user_id, zone_id, start_time, end_time, created_by)
							VALUES (?, ?, ?, ?, ?)
							""",
					userId, zoneId, Timestamp.from(start), Timestamp.from(end), actor.userId());
		}
		catch (Exception ex) {
			throw ApiException.conflict("SHIFT_OVERLAP", "That doctor already has a shift in this room at that time");
		}
		audit(actor.userId(), "CREATE", "zone_shift", userId, null,
				null, "{\"zone\":\"" + body.zoneCode() + "\"}", "Assigned doctor shift");
		return Map.of(
				"userId", userId.toString(),
				"zoneCode", body.zoneCode(),
				"startTime", start.toString(),
				"endTime", end.toString(),
				"status", "SCHEDULED");
	}

	private String releaseReservation(UUID fromBedId, UUID emergencyId, StaffPrincipal actor) {
		if (fromBedId == null) {
			return null;
		}
		List<Map<String, Object>> fromRows = jdbc.queryForList(
				"""
						SELECT b.id, b.status, z.code AS zone_code
						FROM beds b JOIN hospital_zones z ON z.id = b.zone_id
						WHERE b.id = ?
						FOR UPDATE OF b
						""",
				fromBedId);
		if (fromRows.isEmpty()) {
			return null;
		}
		String fromZone = String.valueOf(fromRows.get(0).get("zone_code"));
		jdbc.update(
				"""
						UPDATE beds
						SET status = 'AVAILABLE', status_changed_at = now(),
						    updated_at = now(), version = version + 1
						WHERE id = ?
						""",
				fromBedId);
		audit(actor.userId(), "BED_RELEASED", "bed", fromBedId, emergencyId,
				json("bed_status", "RESERVED"), json("bed_status", "AVAILABLE"),
				"Reservation moved");
		return fromZone;
	}

	private void audit(
			UUID actor,
			String action,
			String entityType,
			UUID entityId,
			UUID emergencyId,
			String oldValue,
			String newValue,
			String details) {
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, emergency_id,
						   old_value, new_value, success, device_info, details)
						VALUES (?, 'RFID', ?, ?, ?, ?, ?::jsonb, ?::jsonb, true, 'er-desktop', ?)
						""",
				actor, action, entityType, entityId, emergencyId, oldValue, newValue, details);
	}

	private static String noteCategory(String category) {
		if (category == null || category.isBlank()) {
			return "TREATMENT";
		}
		String raw = category.strip().toUpperCase();
		return switch (raw) {
			case "OBSERVATION", "TREATMENT", "HANDOFF", "URGENT" -> raw;
			case "DOCTOR" -> "TREATMENT";
			case "SYMPTOMS", "TRANSPORT", "OTHER" -> raw;
			default -> throw ApiException.badRequest("Unknown note category");
		};
	}

	private static String json(String key, String value) {
		return "{\"" + key + "\":\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}";
	}

	private static Timestamp ts(Object value) {
		return switch (value) {
			case null -> null;
			case Timestamp timestamp -> timestamp;
			case java.time.OffsetDateTime odt -> Timestamp.from(odt.toInstant());
			case Instant instant -> Timestamp.from(instant);
			default -> null;
		};
	}

}
