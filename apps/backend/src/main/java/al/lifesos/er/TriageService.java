package al.lifesos.er;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import al.lifesos.api.ApiException;
import al.lifesos.security.StaffPrincipal;

@Service
public class TriageService {

	static final UUID WALK_IN_AMBULANCE = UUID.fromString("20000000-0000-0000-0000-0000000000aa");
	private static final Set<String> PRIORITIES = Set.of(
			"CRITICAL", "URGENT", "STABLE", "HIGH", "MODERATE", "LOW");
	private static final DateTimeFormatter UNK = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")
			.withZone(ZoneOffset.UTC);

	private final JdbcTemplate jdbc;
	private final ErAccess access;
	private final ErQueryService queries;
	private final ErEventPublisher events;

	public TriageService(JdbcTemplate jdbc, ErAccess access, ErQueryService queries, ErEventPublisher events) {
		this.jdbc = jdbc;
		this.access = access;
		this.queries = queries;
		this.events = events;
	}

	@Transactional
	public ErCaseView create(StaffPrincipal actor, IntakeRequest body) {
		requireIntake(actor);
		if (body == null) {
			throw ApiException.badRequest("Intake body is required");
		}
		String origin = originOf(body.origin());
		String priority = priorityOf(body.priority());
		UUID ambulanceId = ambulanceOf(origin, body.ambulanceId());
		UUID patientId = insertPatient(body.patient());
		UUID emergencyId = UUID.randomUUID();
		boolean walkIn = "WALK_IN".equals(origin);
		Instant now = Instant.now();
		Instant eta = body.etaMinutes() != null && body.etaMinutes() > 0
				? now.plusSeconds(body.etaMinutes() * 60L)
				: null;
		jdbc.update(
				"""
						INSERT INTO emergencies (
						  id, patient_id, ambulance_id, created_by_paramedic_id, origin, status, priority,
						  chief_complaint, estimated_arrival_at, created_at, en_route_at, arrived_at)
						VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
						""",
				emergencyId,
				patientId,
				ambulanceId,
				actor.userId(),
				origin,
				walkIn ? "ARRIVED" : "EN_ROUTE",
				priority,
				chief(body),
				eta == null ? null : Timestamp.from(eta),
				Timestamp.from(now),
				Timestamp.from(now),
				walkIn ? Timestamp.from(now) : null);
		insertSymptoms(emergencyId, actor.userId(), body.symptoms(), chief(body));
		insertVitals(emergencyId, actor.userId(), body.vitals());
		audit(actor.userId(), emergencyId, origin, priority);
		ErCaseView view = queries.emergency(emergencyId);
		events.publish("emergency.created", view.zoneCode(), view);
		return view;
	}

	@Transactional
	public ErCaseView update(StaffPrincipal actor, UUID emergencyId, IntakeRequest body) {
		requireIntake(actor);
		if (!access.emergencyExists(emergencyId)) {
			throw ApiException.notFound("Unknown emergency");
		}
		if (body == null) {
			throw ApiException.badRequest("Intake body is required");
		}
		List<java.util.Map<String, Object>> rows = jdbc.queryForList(
				"SELECT id, patient_id, status FROM emergencies WHERE id = ? FOR UPDATE OF emergencies",
				emergencyId);
		String status = String.valueOf(rows.get(0).get("status"));
		if ("COMPLETED".equals(status)) {
			throw ApiException.conflict("CASE_CLOSED", "Cannot edit a completed case");
		}
		UUID patientId = (UUID) rows.get(0).get("patient_id");
		if (body.priority() != null) {
			jdbc.update(
					"UPDATE emergencies SET priority = ?, updated_at = now(), version = version + 1 WHERE id = ?",
					priorityOf(body.priority()), emergencyId);
		}
		if (body.chiefComplaint() != null) {
			jdbc.update("UPDATE emergencies SET chief_complaint = ?, updated_at = now() WHERE id = ?",
					body.chiefComplaint().strip(), emergencyId);
		}
		if (body.patient() != null) {
			updatePatient(patientId, body.patient());
		}
		if (body.symptoms() != null && !body.symptoms().isEmpty()) {
			insertSymptoms(emergencyId, actor.userId(), body.symptoms(), chief(body));
		}
		if (body.vitals() != null) {
			insertVitals(emergencyId, actor.userId(), body.vitals());
		}
		ErCaseView view = queries.emergency(emergencyId);
		events.publish("emergency.updated", access.zoneCodeOfEmergency(emergencyId), view);
		return view;
	}

	private void requireIntake(StaffPrincipal actor) {
		if (access.isHead(actor) || access.isDoctor(actor) || access.canAssign(actor)) {
			return;
		}
		throw ApiException.forbidden("Only ER staff can record triage");
	}

	private static String originOf(String raw) {
		String origin = raw == null || raw.isBlank() ? "WALK_IN" : raw.strip().toUpperCase(Locale.ROOT);
		if (!"WALK_IN".equals(origin) && !"AMBULANCE".equals(origin)) {
			throw ApiException.badRequest("origin must be WALK_IN or AMBULANCE");
		}
		return origin;
	}

	private static String priorityOf(String raw) {
		String priority = raw == null || raw.isBlank() ? "URGENT" : raw.strip().toUpperCase(Locale.ROOT);
		if (!PRIORITIES.contains(priority)) {
			throw ApiException.badRequest("priority must be CRITICAL, URGENT or STABLE");
		}
		return priority;
	}

	private UUID ambulanceOf(String origin, String ambulanceId) {
		if ("WALK_IN".equals(origin)) {
			return WALK_IN_AMBULANCE;
		}
		if (ambulanceId == null || ambulanceId.isBlank()) {
			throw ApiException.badRequest("ambulanceId is required for ambulance intake");
		}
		try {
			UUID id = UUID.fromString(ambulanceId);
			Integer n = jdbc.queryForObject("SELECT count(*) FROM ambulances WHERE id = ?", Integer.class, id);
			if (n == null || n == 0) {
				throw ApiException.notFound("Unknown ambulance");
			}
			return id;
		}
		catch (IllegalArgumentException ex) {
			throw ApiException.badRequest("Invalid ambulanceId");
		}
	}

	private UUID insertPatient(IntakeRequest.PatientIntake patient) {
		UUID id = UUID.randomUUID();
		boolean unidentified = patient != null && Boolean.TRUE.equals(patient.unidentified());
		String first = patient == null ? null : blankToNull(patient.firstName());
		String last = patient == null ? null : blankToNull(patient.lastName());
		if (!unidentified && (first == null || last == null)) {
			unidentified = true;
		}
		String temp = unidentified ? "UNK-" + UNK.format(Instant.now()) : null;
		Integer age = patient == null ? null : patient.age();
		jdbc.update(
				"""
						INSERT INTO patients (id, is_unidentified, temp_identifier, first_name, last_name,
						  estimated_age, gender)
						VALUES (?, ?, ?, ?, ?, ?, ?)
						""",
				id, unidentified, temp, unidentified ? null : first, unidentified ? null : last,
				age, gender(patient == null ? null : patient.sex()));
		return id;
	}

	private void updatePatient(UUID patientId, IntakeRequest.PatientIntake patient) {
		boolean unidentified = Boolean.TRUE.equals(patient.unidentified());
		String first = blankToNull(patient.firstName());
		String last = blankToNull(patient.lastName());
		if (!unidentified && first != null && last != null) {
			jdbc.update(
					"""
							UPDATE patients
							SET is_unidentified = false, temp_identifier = NULL, first_name = ?, last_name = ?,
							    estimated_age = COALESCE(?, estimated_age), gender = ?, updated_at = now()
							WHERE id = ?
							""",
					first, last, patient.age(), gender(patient.sex()), patientId);
			return;
		}
		if (patient.age() != null || patient.sex() != null) {
			jdbc.update(
					"UPDATE patients SET estimated_age = COALESCE(?, estimated_age), gender = COALESCE(?, gender), updated_at = now() WHERE id = ?",
					patient.age(), patient.sex() == null ? null : gender(patient.sex()), patientId);
		}
	}

	private void insertSymptoms(UUID emergencyId, UUID author, List<String> symptoms, String chief) {
		String text = symptoms != null && !symptoms.isEmpty()
				? String.join("; ", symptoms.stream().filter((s) -> s != null && !s.isBlank()).toList())
				: chief;
		if (text == null || text.isBlank()) {
			return;
		}
		jdbc.update(
				"""
						INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content)
						VALUES (?, ?, 'SYMPTOMS', ?)
						""",
				emergencyId, author, text.strip());
	}

	private void insertVitals(UUID emergencyId, UUID author, IntakeRequest.VitalsIntake vitals) {
		if (vitals == null) {
			return;
		}
		if (vitals.heartRateBpm() == null && vitals.systolicMmhg() == null && vitals.temperatureC() == null
				&& vitals.spo2Percent() == null && vitals.respiratoryRate() == null) {
			return;
		}
		jdbc.update(
				"""
						INSERT INTO vital_signs (emergency_id, recorded_by, heart_rate, systolic_bp, diastolic_bp,
						  spo2, respiratory_rate, temperature_c)
						VALUES (?, ?, ?, ?, ?, ?, ?, ?)
						""",
				emergencyId, author, vitals.heartRateBpm(), vitals.systolicMmhg(), vitals.diastolicMmhg(),
				vitals.spo2Percent(), vitals.respiratoryRate(), vitals.temperatureC());
	}

	private void audit(UUID actor, UUID emergencyId, String origin, String priority) {
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, emergency_id,
						   old_value, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'CREATE', 'emergency', ?, ?, NULL,
						        ?::jsonb, true, 'er-triage', 'Triage intake')
						""",
				actor, emergencyId, emergencyId,
				"{\"origin\":\"" + origin + "\",\"priority\":\"" + priority + "\"}");
	}

	private static String chief(IntakeRequest body) {
		if (body.chiefComplaint() != null && !body.chiefComplaint().isBlank()) {
			return body.chiefComplaint().strip();
		}
		if (body.symptoms() != null && !body.symptoms().isEmpty()) {
			return String.join("; ", body.symptoms());
		}
		return "Triage intake";
	}

	private static String gender(String sex) {
		if (sex == null) {
			return "UNKNOWN";
		}
		return switch (sex.strip().toUpperCase(Locale.ROOT)) {
			case "M", "MALE" -> "MALE";
			case "F", "FEMALE" -> "FEMALE";
			case "OTHER", "X" -> "OTHER";
			default -> "UNKNOWN";
		};
	}

	private static String blankToNull(String value) {
		if (value == null || value.isBlank()) {
			return null;
		}
		return value.strip();
	}

}
