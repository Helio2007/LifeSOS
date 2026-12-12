package al.lifesos.er;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/er")
public class ErController {

	private final ErQueryService er;

	public ErController(ErQueryService er) {
		this.er = er;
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
