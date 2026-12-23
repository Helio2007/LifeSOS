package al.lifesos.er;

import java.sql.Date;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import al.lifesos.api.ApiException;
import al.lifesos.security.StaffPrincipal;

@Service
public class ErQueryService {

	private final JdbcTemplate jdbc;
	private final ErAccess access;

	public ErQueryService(JdbcTemplate jdbc, ErAccess access) {
		this.jdbc = jdbc;
		this.access = access;
	}

	public List<ErRoomView> rooms() {
		return roomsFor(null);
	}

	public List<ErRoomView> roomsFor(StaffPrincipal principal) {
		List<ErRoomView> rooms = loadRooms(null);
		if (principal == null || access.isHead(principal)) {
			return rooms;
		}
		List<String> mine = access.myZoneCodes(principal);
		return rooms.stream().filter((room) -> mine.contains(room.code())).toList();
	}

	public ErRoomView room(String code) {
		List<ErRoomView> rooms = loadRooms(code);
		if (rooms.isEmpty()) {
			throw ApiException.notFound("Unknown room");
		}
		return rooms.get(0);
	}

	public ErCaseView emergency(UUID id) {
		List<ErCaseView> rows = mapCases(jdbc.queryForList(caseSql() + " AND e.id = ?", id));
		if (rows.isEmpty()) {
			throw ApiException.notFound("Unknown emergency");
		}
		return rows.get(0);
	}

	public BedView bed(UUID id) {
		List<BedView> rows = jdbc.query(
				"""
						SELECT b.id, b.bed_number, b.status, b.status_changed_at,
						       p.first_name, p.last_name, p.is_unidentified, p.temp_identifier,
						       e.id AS emergency_id, e.status AS case_status, e.priority
						FROM beds b
						LEFT JOIN emergencies e ON e.assigned_bed_id = b.id AND e.status <> 'COMPLETED'
						LEFT JOIN patients p ON p.id = e.patient_id
						WHERE b.id = ?
						""",
				(rs, i) -> new BedView(
						rs.getString("id"),
						rs.getString("bed_number"),
						rs.getString("status"),
						patientLabel(
								rs.getBoolean("is_unidentified"),
								rs.getString("first_name"),
								rs.getString("last_name"),
								rs.getString("temp_identifier")),
						rs.getString("case_status"),
						rs.getString("priority"),
						rs.getString("emergency_id"),
						iso(rs.getTimestamp("status_changed_at"))),
				id);
		if (rows.isEmpty()) {
			throw ApiException.notFound("Unknown bed");
		}
		return rows.get(0);
	}

	private List<ErRoomView> loadRooms(String code) {
		List<Map<String, Object>> zones = code == null
				? jdbc.queryForList(
						"""
								SELECT z.id, z.code, z.name, z.status, z.head_doctor_id,
								       u.first_name, u.last_name, u.role
								FROM hospital_zones z
								LEFT JOIN users u ON u.id = z.head_doctor_id
								ORDER BY z.code
								""")
				: jdbc.queryForList(
						"""
								SELECT z.id, z.code, z.name, z.status, z.head_doctor_id,
								       u.first_name, u.last_name, u.role
								FROM hospital_zones z
								LEFT JOIN users u ON u.id = z.head_doctor_id
								WHERE z.code = ?
								ORDER BY z.code
								""",
						code);
		List<ErRoomView> rooms = new ArrayList<>();
		for (Map<String, Object> zone : zones) {
			UUID zoneId = (UUID) zone.get("id");
			StaffRef head = zone.get("head_doctor_id") == null ? null
					: staff(
							String.valueOf(zone.get("head_doctor_id")),
							String.valueOf(zone.get("first_name")),
							String.valueOf(zone.get("last_name")),
							String.valueOf(zone.get("role")));
			List<StaffRef> doctors = new ArrayList<>();
			List<StaffRef> paramedics = new ArrayList<>();
			jdbc.query(
					"""
							SELECT u.id, u.first_name, u.last_name, u.role, s.duty
							FROM zone_staff s
							JOIN users u ON u.id = s.user_id
							WHERE s.zone_id = ?
							ORDER BY u.last_name
							""",
					(rs, i) -> {
						StaffRef ref = staff(
								rs.getString("id"),
								rs.getString("first_name"),
								rs.getString("last_name"),
								rs.getString("role"));
						if ("PARAMEDIC".equals(rs.getString("duty"))) {
							paramedics.add(ref);
						}
						else if ("DOCTOR".equals(rs.getString("duty"))) {
							doctors.add(ref);
						}
						return ref;
					},
					zoneId);
			List<BedView> beds = jdbc.query(
					"""
							SELECT b.id, b.bed_number, b.status, b.status_changed_at,
							       p.first_name, p.last_name, p.is_unidentified, p.temp_identifier,
							       e.id AS emergency_id, e.status AS case_status, e.priority
							FROM beds b
							LEFT JOIN emergencies e ON e.assigned_bed_id = b.id AND e.status <> 'COMPLETED'
							LEFT JOIN patients p ON p.id = e.patient_id
							WHERE b.zone_id = ?
							ORDER BY b.bed_number
							""",
					(rs, i) -> new BedView(
							rs.getString("id"),
							rs.getString("bed_number"),
							rs.getString("status"),
							patientLabel(
									rs.getBoolean("is_unidentified"),
									rs.getString("first_name"),
									rs.getString("last_name"),
									rs.getString("temp_identifier")),
							rs.getString("case_status"),
							rs.getString("priority"),
							rs.getString("emergency_id"),
							iso(rs.getTimestamp("status_changed_at"))),
					zoneId);
			List<ErCaseView> patients = casesForZone(String.valueOf(zone.get("code")));
			rooms.add(new ErRoomView(
					String.valueOf(zone.get("id")),
					String.valueOf(zone.get("code")),
					String.valueOf(zone.get("name")),
					string(zone.get("status")),
					head,
					doctors,
					paramedics,
					beds,
					patients));
		}
		return rooms;
	}

	public List<ErCaseView> emergencies() {
		return emergenciesFor(null);
	}

	public List<ErCaseView> emergenciesFor(StaffPrincipal principal) {
		if (principal == null || access.isHead(principal)) {
			return mapCases(jdbc.queryForList(caseSql() + " ORDER BY e.created_at DESC"));
		}
		List<String> mine = access.myZoneCodes(principal);
		String inbound = "e.assigned_bed_id IS NULL AND e.status <> 'COMPLETED'";
		if (mine.isEmpty()) {
			return mapCases(jdbc.queryForList(caseSql() + " AND " + inbound + " ORDER BY e.created_at DESC"));
		}
		String placeholders = String.join(",", mine.stream().map((code) -> "?").toList());
		return mapCases(jdbc.queryForList(
				caseSql() + " AND (z.code IN (" + placeholders + ") OR (" + inbound + ")) ORDER BY e.created_at DESC",
				mine.toArray()));
	}

	private List<ErCaseView> casesForZone(String zoneCode) {
		return mapCases(jdbc.queryForList(
				caseSql() + " AND z.code = ? AND e.status <> 'COMPLETED' ORDER BY e.created_at DESC",
				zoneCode));
	}

	private String caseSql() {
		return """
				SELECT e.id, e.case_number, e.status, e.priority, e.created_at, e.updated_at,
				       e.estimated_arrival_at, e.chief_complaint, e.origin, e.incident_type,
				       z.code AS zone_code, b.bed_number, b.status AS bed_status, a.vehicle_code,
				       a.latitude, a.longitude,
				       p.id AS patient_id, p.first_name, p.last_name, p.is_unidentified,
				       p.temp_identifier, p.date_of_birth, p.estimated_age, p.gender,
				       e.assigned_doctor_id,
				       du.first_name AS doctor_first, du.last_name AS doctor_last
				FROM emergencies e
				JOIN patients p ON p.id = e.patient_id
				JOIN ambulances a ON a.id = e.ambulance_id
				LEFT JOIN beds b ON b.id = e.assigned_bed_id
				LEFT JOIN hospital_zones z ON z.id = b.zone_id
				LEFT JOIN users du ON du.id = e.assigned_doctor_id
				WHERE 1=1
				""";
	}

	private List<ErCaseView> mapCases(List<Map<String, Object>> rows) {
		List<ErCaseView> out = new ArrayList<>();
		for (Map<String, Object> row : rows) {
			UUID id = (UUID) row.get("id");
			boolean unidentified = Boolean.TRUE.equals(row.get("is_unidentified"));
			String fullName = patientLabel(
					unidentified,
					string(row.get("first_name")),
					string(row.get("last_name")),
					string(row.get("temp_identifier")));
			int age = ageOf(row.get("date_of_birth"), row.get("estimated_age"));
			String priority = string(row.get("priority"));
			String caseStatus = string(row.get("status"));
			String bedStatus = string(row.get("bed_status"));
			boolean inbound = "CREATED".equals(caseStatus) || "EN_ROUTE".equals(caseStatus)
					|| "ARRIVED".equals(caseStatus);
			out.add(new ErCaseView(
					id.toString(),
					string(row.get("case_number")),
					caseStatus,
					priority,
					iso(row.get("created_at")),
					iso(row.get("updated_at")),
					iso(row.get("estimated_arrival_at")),
					string(row.get("zone_code")),
					string(row.get("bed_number")),
					string(row.get("vehicle_code")),
					doctorName(string(row.get("doctor_first")), string(row.get("doctor_last"))),
					string(row.get("assigned_doctor_id")),
					"CRITICAL".equals(priority),
					new PatientView(string(row.get("patient_id")), fullName, age, sex(string(row.get("gender")))),
					symptoms(id, string(row.get("chief_complaint"))),
					latestVitals(id),
					notes(id),
					bedStatus,
					number(row.get("latitude")),
					number(row.get("longitude")),
					inbound && row.get("bed_number") == null,
					string(row.get("origin")),
					string(row.get("incident_type"))));
		}
		return out;
	}

	private List<String> symptoms(UUID emergencyId, String chief) {
		List<String> notes = jdbc.query(
				"""
						SELECT raw_content FROM clinical_notes
						WHERE emergency_id = ? AND note_type = 'SYMPTOMS'
						ORDER BY created_at
						""",
				(rs, i) -> rs.getString("raw_content"),
				emergencyId);
		if (!notes.isEmpty()) {
			return List.of(notes.get(0));
		}
		return chief == null || chief.isBlank() ? List.of() : List.of(chief);
	}

	private VitalsView latestVitals(UUID emergencyId) {
		List<VitalsView> rows = jdbc.query(
				"""
						SELECT heart_rate, systolic_bp, diastolic_bp, spo2, respiratory_rate, temperature_c,
						       recorded_at, consciousness
						FROM vital_signs WHERE emergency_id = ? ORDER BY recorded_at DESC LIMIT 1
						""",
				(rs, i) -> new VitalsView(
						rs.getInt("heart_rate"),
						rs.getInt("systolic_bp"),
						rs.getInt("diastolic_bp"),
						rs.getInt("spo2"),
						rs.getInt("respiratory_rate"),
						rs.getDouble("temperature_c"),
						iso(rs.getTimestamp("recorded_at")),
						rs.getString("consciousness")),
				emergencyId);
		if (rows.isEmpty()) {
			return new VitalsView(0, 0, 0, 0, 0, 0, iso(java.time.Instant.now()), null);
		}
		return rows.get(0);
	}

	private List<NoteView> notes(UUID emergencyId) {
		return jdbc.query(
				"""
						SELECT n.id, n.raw_content, n.author_id, n.created_at, n.note_type,
						       u.first_name, u.last_name
						FROM clinical_notes n
						JOIN users u ON u.id = n.author_id
						WHERE n.emergency_id = ?
						ORDER BY n.created_at
						""",
				(rs, i) -> new NoteView(
						rs.getString("id"),
						rs.getString("raw_content"),
						rs.getString("author_id"),
						rs.getString("first_name") + " " + rs.getString("last_name"),
						iso(rs.getTimestamp("created_at")),
						rs.getString("note_type")),
				emergencyId);
	}

	public Map<String, Object> directory() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("staff", jdbc.queryForList(
				"""
						SELECT u.id,
						       u.first_name || ' ' || u.last_name AS name,
						       u.role, u.status,
						       r.uid AS "rfidUid",
						       (r.uid IS NOT NULL) AS "rfidActive",
						       (SELECT string_agg(z.code, ', ' ORDER BY z.code)
						          FROM zone_staff zs
						          JOIN hospital_zones z ON z.id = zs.zone_id
						         WHERE zs.user_id = u.id) AS rooms,
						       (SELECT zs.start_time
						          FROM zone_shifts zs
						         WHERE zs.user_id = u.id
						           AND zs.status = 'SCHEDULED'
						           AND zs.start_time <= now() AND now() < zs.end_time
						         ORDER BY zs.start_time
						         LIMIT 1) AS "shiftStart",
						       (SELECT zs.end_time
						          FROM zone_shifts zs
						         WHERE zs.user_id = u.id
						           AND zs.status = 'SCHEDULED'
						           AND zs.start_time <= now() AND now() < zs.end_time
						         ORDER BY zs.end_time DESC
						         LIMIT 1) AS "shiftEnd"
						FROM users u
						LEFT JOIN rfid_cards r ON r.user_id = u.id AND r.status = 'ACTIVE'
						WHERE u.status = 'ACTIVE'
						ORDER BY CASE u.role
						  WHEN 'HEAD_DOCTOR' THEN 0
						  WHEN 'DOCTOR' THEN 1
						  WHEN 'PARAMEDIC' THEN 2
						  ELSE 3 END, u.last_name
						"""));
		body.put("patients", mapCases(jdbc.queryForList(
				caseSql() + " AND e.status <> 'COMPLETED' ORDER BY e.created_at DESC")));
		return body;
	}

	public Map<String, Object> adminOverview() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("rooms", rooms());
		body.put("emergencies", emergencies());
		body.put("ambulances", jdbc.queryForList(
				"""
						SELECT id, vehicle_code AS code, plate_number, model, status, latitude, longitude, last_location_update
						FROM ambulances ORDER BY vehicle_code
						"""));
		body.put("beds", jdbc.queryForList(
				"""
						SELECT b.id, b.bed_number, b.status, z.code AS zone_code, z.name AS zone_name
						FROM beds b JOIN hospital_zones z ON z.id = b.zone_id
						ORDER BY z.code, b.bed_number
						"""));
		return body;
	}

	private static String doctorName(String first, String last) {
		if (first == null && last == null) {
			return null;
		}
		return ((first == null ? "" : first) + " " + (last == null ? "" : last)).trim();
	}

	private static StaffRef staff(String id, String first, String last, String role) {
		String initials = ((first == null || first.isBlank() ? "" : first.substring(0, 1))
				+ (last == null || last.isBlank() ? "" : last.substring(0, 1))).toUpperCase(Locale.ROOT);
		String display = switch (role) {
			case "HEAD_DOCTOR" -> "Head doctor";
			case "DOCTOR" -> "Doctor";
			case "PARAMEDIC" -> "Paramedic";
			case "ADMIN" -> "Admin";
			default -> role;
		};
		return new StaffRef(id, first + " " + last, role, initials, display);
	}

	private static String patientLabel(Boolean unidentified, String first, String last, String temp) {
		if (Boolean.TRUE.equals(unidentified)) {
			return temp == null || temp.isBlank() ? "Unidentified patient" : temp;
		}
		if (first == null && last == null) {
			return null;
		}
		if (first == null) {
			return last;
		}
		String lastName = last == null ? "" : last;
		return (first + " " + lastName).trim();
	}

	private static int ageOf(Object dob, Object estimated) {
		if (dob instanceof Date date) {
			return Period.between(date.toLocalDate(), LocalDate.now()).getYears();
		}
		if (dob instanceof LocalDate localDate) {
			return Period.between(localDate, LocalDate.now()).getYears();
		}
		if (estimated instanceof Number n) {
			return n.intValue();
		}
		return 0;
	}

	private static String sex(String gender) {
		if (gender == null) {
			return "X";
		}
		return switch (gender) {
			case "MALE" -> "M";
			case "FEMALE" -> "F";
			default -> "X";
		};
	}

	private static String string(Object value) {
		return value == null ? null : String.valueOf(value);
	}

	private static Double number(Object value) {
		return value instanceof Number n ? n.doubleValue() : null;
	}

	private static String iso(Object value) {
		if (value == null) {
			return null;
		}
		if (value instanceof java.sql.Timestamp ts) {
			return ts.toInstant().toString();
		}
		if (value instanceof java.time.OffsetDateTime odt) {
			return odt.toInstant().toString();
		}
		if (value instanceof java.time.Instant instant) {
			return instant.toString();
		}
		return String.valueOf(value);
	}

}
