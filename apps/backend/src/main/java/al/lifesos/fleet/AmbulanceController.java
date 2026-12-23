package al.lifesos.fleet;

import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import al.lifesos.security.StaffPrincipal;

@RestController
public class AmbulanceController {

	private final AmbulanceGpsService gps;

	public AmbulanceController(AmbulanceGpsService gps) {
		this.gps = gps;
	}

	@PostMapping("/api/ambulances/{id}/location")
	public LocationFix postLocation(
			@PathVariable UUID id, @RequestBody LocationBody body, Authentication authentication) {
		return gps.record((StaffPrincipal) authentication.getPrincipal(), id, body);
	}

	@PostMapping("/api/mobile/ambulances/{id}/location")
	public LocationFix postMobileLocation(
			@PathVariable UUID id, @RequestBody LocationBody body, Authentication authentication) {
		return gps.record((StaffPrincipal) authentication.getPrincipal(), id, body);
	}

}
