package al.lifesos.admin;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import al.lifesos.api.ApiException;
import al.lifesos.er.ErCaseView;
import al.lifesos.er.ErCommandService;
import al.lifesos.er.ErEventPublisher;
import al.lifesos.er.ErQueryService;
import al.lifesos.fleet.AmbulanceGpsService;
import al.lifesos.fleet.LocationBody;
import al.lifesos.geo.HospitalSite;
import al.lifesos.security.StaffPrincipal;

@Service
public class DispatchIncomingService {

	private static final Set<String> PRIORITIES = Set.of("CRITICAL", "URGENT", "STABLE", "HIGH", "MODERATE", "LOW");
	private static final Set<String> AVPU = Set.of("A", "V", "P", "U");
	private static final UUID WALK_IN = UUID.fromString("20000000-0000-0000-0000-0000000000aa");
	private static final UUID ARDIT = UUID.fromString("10000000-0000-0000-0000-000000000005");
	private static final UUID BLERINA = UUID.fromString("10000000-0000-0000-0000-000000000006");
	private static final UUID AMB1 = UUID.fromString("20000000-0000-0000-0000-000000000001");

	private final JdbcTemplate jdbc;
	private final ErQueryService queries;
	private final ErEventPublisher events;
	private final ErCommandService commands;
	private final AmbulanceGpsService gps;
	private final HospitalSite hospital;
	private final ScheduledExecutorService executor = Executors.newScheduledThreadPool(4, r -> {
		Thread thread = new Thread(r, "lifesos-dispatch");
		thread.setDaemon(true);
		return thread;
	});
	private final ConcurrentHashMap<UUID, ScheduledFuture<?>> replays = new ConcurrentHashMap<>();

	public DispatchIncomingService(
			JdbcTemplate jdbc,
			ErQueryService queries,
			ErEventPublisher events,
			ErCommandService commands,
			AmbulanceGpsService gps,
			HospitalSite hospital) {
		this.jdbc = jdbc;
		this.queries = queries;
		this.events = events;
		this.commands = commands;
		this.gps = gps;
		this.hospital = hospital;
	}

	@Transactional
	public ErCaseView dispatch(StaffPrincipal actor, DispatchIncomingRequest body) {
		if (actor == null || !"ADMIN".equals(actor.role())) {
			throw ApiException.forbidden("Only an admin can dispatch an incoming patient");
		}
		if (body == null) {
			throw ApiException.badRequest("Dispatch body is required");
		}
		String first = requireName(body.firstName(), "firstName");
		String last = requireName(body.lastName(), "lastName");
		String priority = priorityOf(body.priority());
		String incident = blankTo(body.incidentType(), "Undeclared incident");
		int etaMinutes = body.etaMinutes() == null ? 4 : body.etaMinutes();
		if (etaMinutes < 1 || etaMinutes > 30) {
			throw ApiException.badRequest("etaMinutes must be between 1 and 30");
		}
		UUID ambulanceId = pickAmbulance(body.ambulanceId());
		UUID paramedic = paramedicOf(ambulanceId);
		UUID patientId = UUID.randomUUID();
		UUID emergencyId = UUID.randomUUID();
		Instant now = Instant.now();
		Instant eta = now.plusSeconds(etaMinutes * 60L);
		double[] start = startPoint(ambulanceId, etaMinutes);
		jdbc.update(
				"""
						INSERT INTO patients (id, is_unidentified, national_id, first_name, last_name,
						  estimated_age, gender)
						VALUES (?, false, ?, ?, ?, ?, ?)
						""",
				patientId, "DEMO-" + emergencyId.toString().substring(24), first, last,
				body.age() == null ? 40 : body.age(), gender(body.sex()));
		jdbc.update(
				"""
						INSERT INTO emergencies (
						  id, patient_id, ambulance_id, created_by_paramedic_id, origin, status, priority,
						  chief_complaint, incident_type, incident_address, incident_latitude, incident_longitude,
						  estimated_arrival_at, created_at, en_route_at)
						VALUES (?, ?, ?, ?, 'AMBULANCE', 'EN_ROUTE', ?, ?, ?, 'Tiranë', ?, ?, ?, ?, ?)
						""",
				emergencyId, patientId, ambulanceId, paramedic, priority, incident, incident,
				start[0], start[1], Timestamp.from(eta), Timestamp.from(now), Timestamp.from(now));
		jdbc.update(
				"""
						INSERT INTO vital_signs (emergency_id, recorded_by, heart_rate, systolic_bp, diastolic_bp,
						  spo2, respiratory_rate, temperature_c, consciousness)
						VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
						""",
				emergencyId, paramedic,
				nz(body.heartRateBpm(), 88),
				nz(body.systolicMmhg(), 120),
				nz(body.diastolicMmhg(), 78),
				nz(body.spo2Percent(), 97),
				nz(body.respiratoryRate(), 18),
				body.temperatureC() == null ? 36.7 : body.temperatureC(),
				avpu(body.consciousness()));
		String symptoms = blankTo(body.symptoms(), incident);
		jdbc.update(
				"INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content) VALUES (?, ?, 'SYMPTOMS', ?)",
				emergencyId, paramedic, symptoms);
		if (body.paramedicNotes() != null && !body.paramedicNotes().isBlank()) {
			jdbc.update(
					"INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content) VALUES (?, ?, 'TRANSPORT', ?)",
					emergencyId, paramedic, body.paramedicNotes().strip());
		}
		jdbc.update("UPDATE ambulances SET status = 'BUSY', latitude = ?, longitude = ?, updated_at = now() WHERE id = ?",
				start[0], start[1], ambulanceId);
		jdbc.update(
				"""
						INSERT INTO emergency_status_history (emergency_id, from_status, to_status, changed_by)
						VALUES (?, 'CREATED', 'EN_ROUTE', ?)
						""",
				emergencyId, actor.userId());
		jdbc.update(
				"""
						INSERT INTO audit_logs
						  (performed_by, auth_method, action, entity_type, entity_id, emergency_id,
						   old_value, new_value, success, device_info, details)
						VALUES (?, 'RFID', 'CREATE', 'emergency', ?, ?, NULL,
						        ?::jsonb, true, 'command-center', 'Admin dispatch incoming')
						""",
				actor.userId(), emergencyId, emergencyId,
				"{\"priority\":\"" + priority + "\",\"incident\":\"" + incident.replace("\"", "") + "\"}");
		ErCaseView view = queries.emergency(emergencyId);
		events.publish("emergency.created", null, view);
		StaffPrincipal admin = actor;
		Runnable replay = () -> startReplay(admin, emergencyId, ambulanceId, paramedic, start, etaMinutes);
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					replay.run();
				}
			});
		}
		else {
			replay.run();
		}
		return view;
	}

	public ErCaseView arriveNow(StaffPrincipal actor, UUID emergencyId) {
		cancel(emergencyId);
		return commands.arrive(actor, emergencyId);
	}

	public synchronized void cancelAll() {
		for (ScheduledFuture<?> future : replays.values()) {
			future.cancel(false);
		}
		replays.clear();
	}

	public synchronized void cancel(UUID emergencyId) {
		ScheduledFuture<?> future = replays.remove(emergencyId);
		if (future != null) {
			future.cancel(false);
		}
	}

	private void startReplay(
			StaffPrincipal admin, UUID emergencyId, UUID ambulanceId, UUID paramedic,
			double[] start, int etaMinutes) {
		List<double[]> route = interpolate(start[0], start[1], hospital.lat(), hospital.lng(),
				Math.max(4, (int) Math.round(etaMinutes * 60.0 / 2.5)));
		StaffPrincipal medic = new StaffPrincipal(paramedic, "PARAMEDIC", "Paramedic");
		persistTick(medic, ambulanceId, route.get(0), etaMinutes);
		AtomicInteger tick = new AtomicInteger(1);
		ScheduledFuture<?> future = executor.scheduleAtFixedRate(() -> {
			int i = tick.getAndIncrement();
			try {
				if (!stillEnRoute(emergencyId) || i >= route.size()) {
					cancel(emergencyId);
					return;
				}
				double[] p = route.get(i);
				int remaining = Math.max(0, (int) Math.round((route.size() - 1 - i) * 2.5 / 60.0));
				boolean last = i == route.size() - 1;
				persistTick(medic, ambulanceId, p, remaining);
				if (last) {
					cancel(emergencyId);
					if (stillEnRoute(emergencyId)) {
						commands.arrive(admin, emergencyId);
					}
				}
			}
			catch (RuntimeException ignored) {
				// keep the rest of the replay moving
			}
		}, 2500, 2500, TimeUnit.MILLISECONDS);
		replays.put(emergencyId, future);
	}

	private void persistTick(StaffPrincipal medic, UUID ambulanceId, double[] point, int remaining) {
		gps.persist(medic, ambulanceId, new LocationBody(point[0], point[1], 32.0, 40.0), remaining, false);
	}

	private boolean stillEnRoute(UUID emergencyId) {
		List<String> rows = jdbc.queryForList("SELECT status FROM emergencies WHERE id = ?", String.class, emergencyId);
		if (rows.isEmpty()) {
			return false;
		}
		String status = rows.get(0);
		return "CREATED".equals(status) || "EN_ROUTE".equals(status);
	}

	private UUID pickAmbulance(String requested) {
		if (requested != null && !requested.isBlank()) {
			UUID id;
			try {
				id = UUID.fromString(requested.strip());
			}
			catch (IllegalArgumentException ex) {
				throw ApiException.badRequest("Invalid ambulanceId");
			}
			Integer ok = jdbc.queryForObject(
					"""
							SELECT count(*) FROM ambulances
							WHERE id = ? AND status = 'AVAILABLE' AND id <> ?
							""",
					Integer.class, id, WALK_IN);
			if (ok == null || ok == 0) {
				throw ApiException.conflict("AMBULANCE_BUSY", "That ambulance is not available");
			}
			return id;
		}
		List<UUID> free = jdbc.query(
				"""
						SELECT id FROM ambulances
						WHERE status = 'AVAILABLE' AND id <> ?
						ORDER BY vehicle_code
						LIMIT 1
						""",
				(rs, i) -> rs.getObject("id", UUID.class),
				WALK_IN);
		if (free.isEmpty()) {
			throw ApiException.conflict("AMBULANCE_BUSY", "No available ambulance");
		}
		return free.get(0);
	}

	private UUID paramedicOf(UUID ambulanceId) {
		List<UUID> rows = jdbc.query(
				"""
						SELECT user_id FROM work_schedules
						WHERE ambulance_id = ? AND status = 'SCHEDULED'
						  AND start_time <= now() AND now() < end_time
						ORDER BY start_time
						LIMIT 1
						""",
				(rs, i) -> rs.getObject("user_id", UUID.class),
				ambulanceId);
		if (!rows.isEmpty()) {
			return rows.get(0);
		}
		return AMB1.equals(ambulanceId) ? ARDIT : BLERINA;
	}

	private double[] startPoint(UUID ambulanceId, int etaMinutes) {
		double meters = etaMinutes * 28_000.0 / 60.0;
		double bearing = AMB1.equals(ambulanceId) ? 220.0 : 255.0;
		double rad = Math.toRadians(bearing);
		double dLat = (meters * Math.cos(rad)) / 111_111.0;
		double dLng = (meters * Math.sin(rad)) / (111_111.0 * Math.cos(Math.toRadians(hospital.lat())));
		return new double[] { hospital.lat() + dLat, hospital.lng() + dLng };
	}

	private static List<double[]> interpolate(double lat0, double lng0, double lat1, double lng1, int n) {
		List<double[]> points = new ArrayList<>();
		int steps = Math.max(2, n);
		for (int i = 0; i < steps; i++) {
			double t = i / (double) (steps - 1);
			points.add(new double[] { lat0 + (lat1 - lat0) * t, lng0 + (lng1 - lng0) * t });
		}
		return points;
	}

	private static String priorityOf(String raw) {
		if (raw == null || raw.isBlank()) {
			return "URGENT";
		}
		String value = raw.strip().toUpperCase(Locale.ROOT);
		if (!PRIORITIES.contains(value)) {
			throw ApiException.badRequest("Unknown priority");
		}
		return value;
	}

	private static String avpu(String raw) {
		if (raw == null || raw.isBlank()) {
			return "A";
		}
		String value = raw.strip().toUpperCase(Locale.ROOT);
		if (value.length() > 1) {
			value = value.substring(0, 1);
		}
		if (!AVPU.contains(value)) {
			throw ApiException.badRequest("consciousness must be A, V, P, or U");
		}
		return value;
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

	private static String requireName(String value, String field) {
		if (value == null || value.isBlank()) {
			throw ApiException.badRequest(field + " is required");
		}
		return value.strip();
	}

	private static String blankTo(String value, String fallback) {
		return value == null || value.isBlank() ? fallback : value.strip();
	}

	private static int nz(Integer value, int fallback) {
		return value == null ? fallback : value;
	}

	public Map<String, Object> snapshot() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("replays", replays.size());
		return body;
	}

}
