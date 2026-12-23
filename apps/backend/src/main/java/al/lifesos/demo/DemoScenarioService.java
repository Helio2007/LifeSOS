package al.lifesos.demo;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import al.lifesos.admin.AdminCommandService;
import al.lifesos.admin.DispatchIncomingService;
import al.lifesos.er.ErEventPublisher;
import al.lifesos.er.ErQueryService;
import al.lifesos.fleet.AmbulanceGpsService;
import al.lifesos.fleet.LocationBody;
import al.lifesos.security.StaffPrincipal;

@Service
public class DemoScenarioService {

	static final UUID AMB1 = UUID.fromString("20000000-0000-0000-0000-000000000001");
	static final UUID AMB2 = UUID.fromString("20000000-0000-0000-0000-000000000002");
	static final UUID ARDIT = UUID.fromString("10000000-0000-0000-0000-000000000005");
	static final UUID BLERINA = UUID.fromString("10000000-0000-0000-0000-000000000006");
	static final UUID ADMIN = UUID.fromString("10000000-0000-0000-0000-000000000001");
	static final UUID BED_B01 = UUID.fromString("40000000-0000-0000-0000-000000000005");
	static final UUID P1 = UUID.fromString("50000000-0000-0000-0000-00000000aa01");
	static final UUID P2 = UUID.fromString("50000000-0000-0000-0000-00000000aa02");
	static final UUID E1 = UUID.fromString("60000000-0000-0000-0000-00000000aa01");
	static final UUID E2 = UUID.fromString("60000000-0000-0000-0000-00000000aa02");

	private final JdbcTemplate jdbc;
	private final AmbulanceGpsService gps;
	private final AdminCommandService admin;
	private final ErEventPublisher events;
	private final ErQueryService queries;
	private final DispatchIncomingService dispatchIncoming;
	private final ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor(r -> {
		Thread thread = new Thread(r, "lifesos-demo");
		thread.setDaemon(true);
		return thread;
	});

	private final AtomicInteger speed = new AtomicInteger(1);
	private final AtomicBoolean paused = new AtomicBoolean(false);
	private final AtomicInteger tick = new AtomicInteger(0);
	private volatile boolean running;
	private ScheduledFuture<?> future;
	private List<double[]> route1 = List.of();
	private List<double[]> route2 = List.of();

	public DemoScenarioService(
			JdbcTemplate jdbc,
			AmbulanceGpsService gps,
			AdminCommandService admin,
			ErEventPublisher events,
			ErQueryService queries,
			DispatchIncomingService dispatchIncoming) {
		this.jdbc = jdbc;
		this.gps = gps;
		this.admin = admin;
		this.events = events;
		this.queries = queries;
		this.dispatchIncoming = dispatchIncoming;
	}

	public synchronized Map<String, Object> start(int requestedSpeed) {
		try {
			resetInternal();
			speed.set(Math.max(1, Math.min(5, requestedSpeed <= 0 ? 1 : requestedSpeed)));
			paused.set(false);
			tick.set(0);
			route1 = interpolate(41.31890, 19.80800, 41.33420, 19.83480, 20);
			route2 = interpolate(41.32780, 19.80500, 41.33420, 19.83480, 20);
			seedCases();
			running = true;
			schedule();
			return status();
		}
		catch (RuntimeException ex) {
			throw new IllegalStateException("Demo start failed: " + ex.getMessage(), ex);
		}
	}

	public synchronized Map<String, Object> pause() {
		paused.set(!paused.get());
		return status();
	}

	public synchronized Map<String, Object> setSpeed(int value) {
		speed.set(Math.max(1, Math.min(5, value)));
		if (running) {
			schedule();
		}
		return status();
	}

	public synchronized Map<String, Object> reset() {
		try {
			resetInternal();
			return status();
		}
		catch (RuntimeException ex) {
			throw new IllegalStateException("Demo reset failed: " + ex.getMessage(), ex);
		}
	}

	private void resetInternal() {
		running = false;
		paused.set(false);
		tick.set(0);
		if (future != null) {
			future.cancel(false);
			future = null;
		}
		dispatchIncoming.cancelAll();
		clearDemoRows();
		completeStrayInbound();
		jdbc.update("UPDATE ambulances SET status = 'AVAILABLE' WHERE vehicle_code IN ('AMB-01','AMB-02')");
		jdbc.update(
				"UPDATE beds SET status = 'NEEDS_CLEANING', status_changed_at = now(), updated_at = now() WHERE id = ?",
				BED_B01);
		events.publish("demo.reset", null, Map.of("ok", true));
	}

	public Map<String, Object> status() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("running", running);
		body.put("paused", paused.get());
		body.put("speed", speed.get());
		body.put("tick", tick.get());
		body.put("totalTicks", 24);
		return body;
	}

	private void schedule() {
		if (future != null) {
			future.cancel(false);
		}
		long period = Math.max(200, 4000L / speed.get());
		future = executor.scheduleAtFixedRate(this::step, period, period, TimeUnit.MILLISECONDS);
	}

	private void step() {
		if (!running || paused.get()) {
			return;
		}
		int n = tick.getAndIncrement();
		try {
			if (n < route1.size()) {
				double[] p = route1.get(n);
				gps.persist(new StaffPrincipal(ARDIT, "PARAMEDIC", "Ardit Dervishi"), AMB1,
						new LocationBody(p[0], p[1], 38.0, 45.0));
			}
			if (n == 5) {
				insertEmergency(E2, P2, AMB2, BLERINA, "LOW",
						"Rënie nga biçikleta; gërvishtje; i qëndrueshëm.", 78, 124, 98);
				jdbc.update("UPDATE ambulances SET status = 'BUSY' WHERE id = ?", AMB2);
			}
			if (n >= 5 && (n - 5) < route2.size()) {
				double[] p = route2.get(n - 5);
				gps.persist(new StaffPrincipal(BLERINA, "PARAMEDIC", "Blerina Shehu"), AMB2,
						new LocationBody(p[0], p[1], 32.0, 50.0));
			}
			if (n == 8) {
				admin.markBedAvailable(new StaffPrincipal(ADMIN, "ADMIN", "Arben Kola"), BED_B01);
			}
			if (n >= 23) {
				running = false;
				if (future != null) {
					future.cancel(false);
				}
			}
		}
		catch (RuntimeException ignored) {
			// keep the presentation ticking even if one GPS write races
		}
	}

	private void seedCases() {
		insertPatient(P1, "Drita", "Krasniqi", "FEMALE", "1969-05-11");
		insertPatient(P2, "Luan", "Meta", "MALE", "1988-09-02");
		insertEmergency(E1, P1, AMB1, ARDIT, "CRITICAL",
				"Dhimbje e fortë në gjoks; djersitje; dyshim për infarkt.", 112, 88, 91);
		jdbc.update("UPDATE ambulances SET status = 'BUSY' WHERE id = ?", AMB1);
		jdbc.update("UPDATE ambulances SET status = 'AVAILABLE' WHERE id = ?", AMB2);
	}

	private void insertPatient(UUID id, String first, String last, String gender, String dob) {
		jdbc.update(
				"""
						INSERT INTO patients (id, is_unidentified, national_id, first_name, last_name, date_of_birth, gender)
						VALUES (?, false, ?, ?, ?, ?::date, ?)
						ON CONFLICT (id) DO NOTHING
						""",
				id, "DEMO-" + id.toString().substring(28), first, last, dob, gender);
	}

	private void insertEmergency(
			UUID id, UUID patientId, UUID ambulanceId, UUID paramedic, String priority, String chief,
			int hr, int sys, int spo2) {
		jdbc.update(
				"""
						INSERT INTO emergencies (id, patient_id, ambulance_id, created_by_paramedic_id, status, priority,
						                         chief_complaint, incident_address, incident_latitude, incident_longitude,
						                         estimated_arrival_at, created_at, en_route_at)
						VALUES (?, ?, ?, ?, 'EN_ROUTE', ?, ?, 'Tiranë', 41.3275, 19.8187,
						        now() + interval '8 minutes', now(), now())
						ON CONFLICT (id) DO UPDATE SET status = 'EN_ROUTE', completed_at = NULL, assigned_bed_id = NULL,
						    estimated_arrival_at = now() + interval '8 minutes', updated_at = now()
						""",
				id, patientId, ambulanceId, paramedic, priority, chief);
		jdbc.update(
				"""
						INSERT INTO vital_signs (emergency_id, recorded_by, heart_rate, systolic_bp, diastolic_bp, spo2, respiratory_rate, temperature_c)
						VALUES (?, ?, ?, ?, 70, ?, 18, 36.7)
						""",
				id, paramedic, hr, sys, spo2);
		jdbc.update(
				"""
						INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content)
						VALUES (?, ?, 'SYMPTOMS', ?)
						""",
				id, paramedic, chief);
		events.publish("emergency.created", null, queries.emergency(id));
	}

	/**
	 * Status may only advance one step (CREATED → EN_ROUTE → ARRIVED → IN_TREATMENT → COMPLETED).
	 * Seed cases stay put; leftover inbound rows from a crashed demo are walked forward.
	 */
	private void completeStrayInbound() {
		List<UUID> ids = jdbc.queryForList(
				"""
						SELECT id FROM emergencies
						WHERE status IN ('CREATED','EN_ROUTE','ARRIVED')
						  AND id NOT IN (
						    '60000000-0000-0000-0000-000000000001',
						    '60000000-0000-0000-0000-000000000002',
						    '60000000-0000-0000-0000-000000000003'
						  )
						""",
				UUID.class);
		String[] order = { "CREATED", "EN_ROUTE", "ARRIVED", "IN_TREATMENT", "COMPLETED" };
		for (UUID id : ids) {
			String status = jdbc.queryForObject("SELECT status FROM emergencies WHERE id = ?", String.class, id);
			int index = -1;
			for (int i = 0; i < order.length; i++) {
				if (order[i].equals(status)) {
					index = i;
					break;
				}
			}
			while (index >= 0 && index < order.length - 1) {
				String next = order[index + 1];
				jdbc.update(
						"""
								UPDATE emergencies SET
								  assigned_doctor_id = COALESCE(assigned_doctor_id, '10000000-0000-0000-0000-000000000002'),
								  arrived_at = CASE WHEN ? = 'ARRIVED' THEN COALESCE(arrived_at, now()) ELSE arrived_at END,
								  treatment_started_at = CASE WHEN ? = 'IN_TREATMENT' THEN COALESCE(treatment_started_at, now()) ELSE treatment_started_at END,
								  completed_at = CASE WHEN ? = 'COMPLETED' THEN now() ELSE completed_at END,
								  status = ?,
								  updated_at = now()
								WHERE id = ?
								""",
						next, next, next, next, id);
				index++;
			}
			jdbc.update(
					"""
							UPDATE beds b
							SET status = CASE WHEN b.status = 'RESERVED' THEN 'AVAILABLE' ELSE 'NEEDS_CLEANING' END,
							    status_changed_at = now(), updated_at = now(), version = version + 1
							WHERE b.id = (SELECT assigned_bed_id FROM emergencies WHERE id = ?)
							  AND b.status IN ('RESERVED', 'OCCUPIED')
							""",
					id);
			jdbc.update("UPDATE emergencies SET assigned_bed_id = NULL, updated_at = now() WHERE id = ?", id);
		}
	}

	private void clearDemoRows() {
		jdbc.update("DELETE FROM ambulance_locations WHERE ambulance_id IN (?, ?)", AMB1, AMB2);
	}

	private static List<double[]> interpolate(double lat0, double lng0, double lat1, double lng1, int n) {
		List<double[]> points = new ArrayList<>();
		for (int i = 0; i < n; i++) {
			double t = n == 1 ? 1 : i / (double) (n - 1);
			points.add(new double[] { lat0 + (lat1 - lat0) * t, lng0 + (lng1 - lng0) * t });
		}
		return points;
	}

}
