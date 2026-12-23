package al.lifesos.mobile;

import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import al.lifesos.er.ErCaseView;
import al.lifesos.er.ErCommandService;
import al.lifesos.security.StaffPrincipal;

@RestController
@RequestMapping("/api/mobile")
public class MobileShiftController {

	private final ErCommandService commands;

	public MobileShiftController(ErCommandService commands) {
		this.commands = commands;
	}

	@GetMapping("/shift")
	public Map<String, Boolean> shift() {
		return Map.of("onShift", Boolean.TRUE);
	}

	@PostMapping("/emergencies/{id}/arrived")
	public ErCaseView arrived(@PathVariable UUID id, Authentication authentication) {
		return commands.arrive((StaffPrincipal) authentication.getPrincipal(), id);
	}

}
