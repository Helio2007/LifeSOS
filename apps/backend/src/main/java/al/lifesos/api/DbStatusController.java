package al.lifesos.api;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/db")
public class DbStatusController {

	private static final List<String> CORE_TABLES = List.of(
			"users",
			"ambulances",
			"hospital_zones",
			"beds",
			"work_schedules",
			"rfid_cards",
			"patients",
			"emergencies",
			"vital_signs",
			"clinical_notes",
			"treatments",
			"audit_logs",
			"zone_staff");

	private final JdbcTemplate jdbc;

	public DbStatusController(JdbcTemplate jdbc) {
		this.jdbc = jdbc;
	}

	@GetMapping("/status")
	public Map<String, Object> status() {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("ok", Integer.valueOf(1).equals(jdbc.queryForObject("SELECT 1", Integer.class)));
		body.put("schema", "Notion Databaza UUID model (lifesos_01_schema.sql)");
		body.put("tables", jdbc.queryForList(
				"""
						SELECT table_name
						FROM information_schema.tables
						WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
						ORDER BY table_name
						""",
				String.class));
		Map<String, Long> counts = new LinkedHashMap<>();
		for (String table : CORE_TABLES) {
			counts.put(table, jdbc.queryForObject("SELECT count(*) FROM " + table, Long.class));
		}
		body.put("rowCounts", counts);
		return body;
	}

}
