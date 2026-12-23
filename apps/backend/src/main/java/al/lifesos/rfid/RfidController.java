package al.lifesos.rfid;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/rfid")
public class RfidController {

	private final RfidService rfid;

	public RfidController(RfidService rfid) {
		this.rfid = rfid;
	}

	@PostMapping("/verify")
	public RfidVerifyResponse verify(@RequestBody RfidVerifyRequest body) {
		return rfid.verify(body == null ? null : body.uid());
	}

	@PostMapping("/bind")
	public RfidVerifyResponse bind(@RequestBody RfidBindRequest body) {
		String uid = body == null ? null : body.uid();
		String username = body == null ? null : body.username();
		return rfid.bind(uid, username);
	}

	@GetMapping("/demo-cards")
	public List<RfidDemoCard> demoCards() {
		return rfid.demoCards();
	}

	@GetMapping("/bind-targets")
	public List<RfidBindTarget> bindTargets() {
		return rfid.bindTargets();
	}

}
