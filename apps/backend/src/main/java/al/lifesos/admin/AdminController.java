package al.lifesos.admin;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import al.lifesos.er.ErCaseView;
import al.lifesos.er.ErQueryService;
import al.lifesos.fleet.AmbulanceGpsService;
import al.lifesos.security.StaffPrincipal;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

	private final ErQueryService er;
	private final AmbulanceGpsService gps;
	private final AdminCommandService commands;
	private final DispatchIncomingService dispatchIncoming;

	public AdminController(
			ErQueryService er,
			AmbulanceGpsService gps,
			AdminCommandService commands,
			DispatchIncomingService dispatchIncoming) {
		this.er = er;
		this.gps = gps;
		this.commands = commands;
		this.dispatchIncoming = dispatchIncoming;
	}

	/** Command Center overview. Admin cannot move patients or change clinical status. */
	@GetMapping("/overview")
	public Map<String, Object> overview() {
		Map<String, Object> body = er.adminOverview();
		List<Map<String, Object>> fleet = gps.fleet();
		body.put("ambulances", fleet);
		body.put("announcements", commands.recent());
		Object lat = fleet.isEmpty() ? 41.3342 : fleet.get(0).get("hospitalLat");
		Object lng = fleet.isEmpty() ? 19.8348 : fleet.get(0).get("hospitalLng");
		body.put("hospital", Map.of("lat", lat, "lng", lng));
		return body;
	}

	@GetMapping("/announcements")
	public List<Map<String, Object>> announcements() {
		return commands.recent();
	}

	@PostMapping("/announcements")
	public Map<String, Object> broadcast(@RequestBody AnnouncementBody body, Authentication authentication) {
		return commands.broadcast((StaffPrincipal) authentication.getPrincipal(), body);
	}

	@PatchMapping("/beds/{id}")
	public Map<String, String> cleanBed(@PathVariable UUID id, Authentication authentication) {
		commands.markBedAvailable((StaffPrincipal) authentication.getPrincipal(), id);
		return Map.of("id", id.toString(), "status", "AVAILABLE");
	}

	@PatchMapping("/ambulances/{id}")
	public Map<String, String> ambulanceStatus(
			@PathVariable UUID id, @RequestBody AmbulanceStatusBody body, Authentication authentication) {
		commands.setAmbulanceStatus(
				(StaffPrincipal) authentication.getPrincipal(), id, body == null ? null : body.status());
		return Map.of("id", id.toString(), "status", body.status());
	}

	@PostMapping("/dispatch-incoming")
	public ErCaseView dispatchIncoming(@RequestBody DispatchIncomingRequest body, Authentication authentication) {
		return dispatchIncoming.dispatch((StaffPrincipal) authentication.getPrincipal(), body);
	}

	@PostMapping("/emergencies/{id}/arrive")
	public ErCaseView markArrived(@PathVariable UUID id, Authentication authentication) {
		return dispatchIncoming.arriveNow((StaffPrincipal) authentication.getPrincipal(), id);
	}

}
