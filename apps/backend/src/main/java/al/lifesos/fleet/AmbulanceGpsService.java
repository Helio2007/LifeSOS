package al.lifesos.fleet;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import al.lifesos.api.ApiException;
import al.lifesos.er.ErCommandService;
import al.lifesos.er.ErEventPublisher;
import al.lifesos.geo.HospitalSite;
import al.lifesos.security.StaffPrincipal;

@Service
public class AmbulanceGpsService {

	private final JdbcTemplate jdbc;
	private final HospitalSite hospital;
	private final ErEventPublisher events;
	private final ErCommandService commands;
	private final ConcurrentHashMap<UUID, LocationFix> latest = new ConcurrentHashMap<>();

	public AmbulanceGpsService(
			JdbcTemplate jdbc, HospitalSite hospital, ErEventPublisher events, ErCommandService commands) {
		this.jdbc = jdbc;
		this.hospital = hospital;
		this.events = events;
		this.commands = commands;
	}

	public LocationFix latest(UUID ambulanceId) {
		return latest.get(ambulanceId);
	}

	public List<Map<String, Object>> trail(UUID ambulanceId) {
		return jdbc.queryForList(
				"""
						SELECT latitude AS lat, longitude AS lng, speed_kmh, heading_deg, recorded_at
						FROM ambulance_locations
						WHERE ambulance_id = ? AND recorded_at > now() - interval '30 minutes'
						ORDER BY recorded_at
						""",
				ambulanceId);
	}

	public List<Map<String, Object>> fleet() {
		List<Map<String, Object>> rows = jdbc.queryForList(
				"""
						SELECT id, vehicle_code AS code, plate_number, model, status, latitude, longitude, last_location_update
						FROM ambulances ORDER BY vehicle_code
						""");
		List<Map<String, Object>> out = new ArrayList<>();
		for (Map<String, Object> row : rows) {
			UUID id = (UUID) row.get("id");
			LocationFix fix = latest.get(id);
			Map<String, Object> body = new LinkedHashMap<>(row);
			body.put("id", id.toString());
			if (fix != null) {
				body.put("latitude", fix.latitude());
				body.put("longitude", fix.longitude());
				body.put("speedKmh", fix.speedKmh());
				body.put("heading", fix.headingDeg());
				body.put("etaMinutes", fix.etaMinutes());
				body.put("metersToHospital", fix.metersToHospital());
				body.put("recordedAt", fix.recordedAt().toString());
			}
			else if (row.get("latitude") != null && row.get("longitude") != null) {
				double lat = ((Number) row.get("latitude")).doubleValue();
				double lng = ((Number) row.get("longitude")).doubleValue();
				body.put("etaMinutes", hospital.etaMinutes(lat, lng, null));
				body.put("metersToHospital", hospital.metersTo(lat, lng));
			}
			body.put("hospitalLat", hospital.lat());
			body.put("hospitalLng", hospital.lng());
			body.put("trail", trail(id));
			out.add(body);
		}
		return out;
	}

	@Transactional
	public LocationFix record(StaffPrincipal actor, UUID ambulanceId, LocationBody body) {
		requireAmbulance(actor, ambulanceId);
		return persist(actor, ambulanceId, body);
	}

	/** Same write + WebSocket path the mobile GPS uses; demo simulator calls this. */
	@Transactional
	public LocationFix persist(StaffPrincipal actor, UUID ambulanceId, LocationBody body) {
		return persist(actor, ambulanceId, body, null, true);
	}

	@Transactional
	public LocationFix persist(
			StaffPrincipal actor, UUID ambulanceId, LocationBody body, Integer etaMinutes, boolean autoArrive) {
		if (body == null || body.lat() == null || body.lng() == null) {
			throw ApiException.badRequest("lat and lng are required");
		}
		List<Map<String, Object>> ambs = jdbc.queryForList(
				"SELECT id, vehicle_code, status FROM ambulances WHERE id = ?", ambulanceId);
		if (ambs.isEmpty()) {
			throw ApiException.notFound("Unknown ambulance");
		}
		Map<String, Object> amb = ambs.get(0);
		double lat = body.lat();
		double lng = body.lng();
		Instant now = Instant.now();
		jdbc.update(
				"""
						INSERT INTO ambulance_locations (ambulance_id, latitude, longitude, speed_kmh, heading_deg, recorded_at)
						VALUES (?, ?, ?, ?, ?, ?)
						""",
				ambulanceId, lat, lng, body.speed(), body.heading(), Timestamp.from(now));
		jdbc.update(
				"""
						UPDATE ambulances
						SET latitude = ?, longitude = ?, last_location_update = ?, updated_at = now()
						WHERE id = ?
						""",
				lat, lng, Timestamp.from(now), ambulanceId);
		int eta = etaMinutes != null ? Math.max(0, etaMinutes) : hospital.etaMinutes(lat, lng, body.speed());
		double meters = hospital.metersTo(lat, lng);
		LocationFix fix = new LocationFix(
				ambulanceId,
				String.valueOf(amb.get("vehicle_code")),
				String.valueOf(amb.get("status")),
				lat, lng, body.speed(), body.heading(), now, eta, meters);
		latest.put(ambulanceId, fix);

		List<Map<String, Object>> inbound = jdbc.queryForList(
				"""
						SELECT id, status, assigned_bed_id FROM emergencies
						WHERE ambulance_id = ? AND status IN ('CREATED','EN_ROUTE')
						ORDER BY created_at DESC
						""",
				ambulanceId);
		UUID emergencyId = inbound.isEmpty() ? null : (UUID) inbound.get(0).get("id");
		if (emergencyId != null && etaMinutes == null) {
			jdbc.update(
					"UPDATE emergencies SET estimated_arrival_at = ?, updated_at = now() WHERE id = ?",
					Timestamp.from(now.plusSeconds(eta * 60L)), emergencyId);
		}

		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("ambulanceId", ambulanceId.toString());
		payload.put("code", fix.code());
		payload.put("status", fix.status());
		payload.put("lat", lat);
		payload.put("lng", lng);
		payload.put("speed", body.speed());
		payload.put("heading", body.heading());
		payload.put("etaMinutes", eta);
		payload.put("metersToHospital", meters);
		payload.put("recordedAt", now.toString());
		payload.put("emergencyId", emergencyId == null ? null : emergencyId.toString());
		payload.put("hospitalLat", hospital.lat());
		payload.put("hospitalLng", hospital.lng());
		String zone = zoneOf(emergencyId);
		events.publish("ambulance.location", zone, payload);

		if (autoArrive && emergencyId != null && meters <= hospital.geofenceMeters()
				&& "EN_ROUTE".equals(String.valueOf(inbound.get(0).get("status")))) {
			commands.arrive(actor, emergencyId);
		}
		return fix;
	}

	public void requireAmbulance(StaffPrincipal actor, UUID ambulanceId) {
		if (actor == null) {
			throw ApiException.forbidden("Sign in first");
		}
		if ("ADMIN".equals(actor.role()) || "HEAD_DOCTOR".equals(actor.role())) {
			throw ApiException.forbidden("Only the paramedic on this ambulance can post GPS");
		}
		if (!"PARAMEDIC".equals(actor.role())) {
			throw ApiException.forbidden("Only a paramedic can post GPS");
		}
		Integer match = jdbc.queryForObject(
				"""
						SELECT count(*) FROM work_schedules
						WHERE user_id = ? AND ambulance_id = ? AND status = 'SCHEDULED'
						  AND start_time <= now() AND now() < end_time
						""",
				Integer.class, actor.userId(), ambulanceId);
		if (match == null || match == 0) {
			throw ApiException.forbidden("This ambulance is not on your shift");
		}
	}

	private String zoneOf(UUID emergencyId) {
		if (emergencyId == null) {
			return null;
		}
		List<String> codes = jdbc.queryForList(
				"""
						SELECT z.code FROM emergencies e
						LEFT JOIN beds b ON b.id = e.assigned_bed_id
						LEFT JOIN hospital_zones z ON z.id = b.zone_id
						WHERE e.id = ?
						""",
				String.class, emergencyId);
		return codes.isEmpty() ? null : codes.get(0);
	}

}
