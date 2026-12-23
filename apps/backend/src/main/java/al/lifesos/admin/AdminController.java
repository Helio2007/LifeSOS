package al.lifesos.admin;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import al.lifesos.er.ErQueryService;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

	private final ErQueryService er;

	public AdminController(ErQueryService er) {
		this.er = er;
	}

	/** Command Center overview only. Admin cannot move patients or change clinical status. */
	@GetMapping("/overview")
	public Map<String, Object> overview() {
		return er.adminOverview();
	}

}
