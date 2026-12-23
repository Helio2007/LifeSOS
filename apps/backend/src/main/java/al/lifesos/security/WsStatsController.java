package al.lifesos.security;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ws")
public class WsStatsController {

	private final WsSessionTracker tracker;

	public WsStatsController(WsSessionTracker tracker) {
		this.tracker = tracker;
	}

	@GetMapping("/stats")
	public Map<String, Object> stats() {
		return tracker.snapshot();
	}

}
