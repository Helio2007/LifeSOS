package al.lifesos.er;

import java.util.List;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import al.lifesos.rfid.RfidService;
import al.lifesos.rfid.RfidVerifyResponse;
import al.lifesos.security.StaffPrincipal;

@RestController
@RequestMapping("/api/er")
public class ErController {

	private final ErQueryService er;
	private final RfidService rfid;

	public ErController(ErQueryService er, RfidService rfid) {
		this.er = er;
		this.rfid = rfid;
	}

	@GetMapping("/me")
	public RfidVerifyResponse me(Authentication authentication) {
		StaffPrincipal principal = (StaffPrincipal) authentication.getPrincipal();
		return rfid.sessionFor(principal.userId());
	}

	@GetMapping("/rooms")
	public List<ErRoomView> rooms() {
		return er.rooms();
	}

	@GetMapping("/emergencies")
	public List<ErCaseView> emergencies() {
		return er.emergencies();
	}

}
