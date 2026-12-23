package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class DispatchIncomingIT {

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Autowired
	JdbcTemplate jdbc;

	@Test
	void adminDispatchCreatesEnRouteCaseAndDoctorIsForbidden() throws Exception {
		mvc.perform(post("/api/demo/reset").header("Authorization", "Bearer " + token("0029528836", "WEB")))
				.andExpect(status().isOk());

		String admin = token("0029528836", "WEB");
		MvcResult created = mvc.perform(post("/api/admin/dispatch-incoming")
				.header("Authorization", "Bearer " + admin)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "firstName":"Besart",
						  "lastName":"Hoxha",
						  "age":34,
						  "sex":"M",
						  "incidentType":"Car accident",
						  "priority":"CRITICAL",
						  "etaMinutes":2,
						  "heartRateBpm":128,
						  "systolicMmhg":88,
						  "diastolicMmhg":54,
						  "spo2Percent":91,
						  "respiratoryRate":26,
						  "temperatureC":36.4,
						  "consciousness":"P",
						  "symptoms":"Head laceration, chest wall pain",
						  "paramedicNotes":"Extricated from wreck, collar on"
						}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("EN_ROUTE"))
				.andExpect(jsonPath("$.priority").value("CRITICAL"))
				.andExpect(jsonPath("$.incidentType").value("Car accident"))
				.andExpect(jsonPath("$.origin").value("AMBULANCE"))
				.andExpect(jsonPath("$.patient.fullName").value("Besart Hoxha"))
				.andExpect(jsonPath("$.vitals.heartRateBpm").value(128))
				.andExpect(jsonPath("$.vitals.consciousness").value("P"))
				.andReturn();
		String body = created.getResponse().getContentAsString();
		String id = body.substring(body.indexOf("\"id\":\"") + 6, body.indexOf("\"", body.indexOf("\"id\":\"") + 6));

		assertThat(jdbc.queryForObject(
				"SELECT count(*) FROM emergency_status_history WHERE emergency_id = ?::uuid AND to_status = 'EN_ROUTE'",
				Long.class, id)).isEqualTo(1L);
		assertThat(jdbc.queryForObject(
				"SELECT count(*) FROM audit_logs WHERE emergency_id = ?::uuid AND action = 'CREATE'",
				Long.class, id)).isEqualTo(1L);
		assertThat(jdbc.queryForObject(
				"SELECT status FROM ambulances WHERE vehicle_code = 'AMB-01'", String.class)).isEqualTo("BUSY");

		String elira = token("0031363844", "DESKTOP");
		mvc.perform(post("/api/admin/dispatch-incoming")
				.header("Authorization", "Bearer " + elira)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "firstName":"Arion",
						  "lastName":"Dervishi",
						  "age":19,
						  "sex":"M",
						  "incidentType":"Sports/fall",
						  "priority":"URGENT",
						  "etaMinutes":4
						}
						"""))
				.andExpect(status().isForbidden());

		mvc.perform(post("/api/admin/emergencies/" + id + "/arrive")
				.header("Authorization", "Bearer " + admin))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("ARRIVED"));
	}

	private String token(String uid, String client) throws Exception {
		MvcResult result = mvc.perform(post("/api/rfid/verify")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"uid\":\"" + uid + "\",\"client\":\"" + client + "\"}"))
				.andExpect(status().isOk())
				.andReturn();
		String body = result.getResponse().getContentAsString();
		int start = body.indexOf("\"token\":\"") + 9;
		int end = body.indexOf('"', start);
		return body.substring(start, end);
	}

}
