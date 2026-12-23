package al.lifesos.mobile;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/mobile")
public class MobileShiftController {

	@GetMapping("/shift")
	public Map<String, Boolean> shift() {
		return Map.of("onShift", Boolean.TRUE);
	}

}
