package al.lifesos.demo;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/demo")
public class DemoController {

	private final DemoScenarioService demo;

	public DemoController(DemoScenarioService demo) {
		this.demo = demo;
	}

	@GetMapping("/status")
	public Map<String, Object> status() {
		return demo.status();
	}

	@PostMapping("/start")
	public Map<String, Object> start(@RequestBody(required = false) Map<String, Object> body) {
		int speed = 1;
		if (body != null && body.get("speed") instanceof Number n) {
			speed = n.intValue();
		}
		return demo.start(speed);
	}

	@PostMapping("/pause")
	public Map<String, Object> pause() {
		return demo.pause();
	}

	@PostMapping("/speed")
	public Map<String, Object> speed(@RequestBody Map<String, Object> body) {
		int value = body != null && body.get("speed") instanceof Number n ? n.intValue() : 1;
		return demo.setSpeed(value);
	}

	@PostMapping("/reset")
	public Map<String, Object> reset() {
		return demo.reset();
	}

}
