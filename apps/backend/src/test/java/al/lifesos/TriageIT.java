package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class TriageIT {

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Test
	void walkInIntakeLandsInIncomingQueue() throws Exception {
		String token = token("0031363844", "DESKTOP");
		MvcResult created = mvc.perform(post("/api/er/intake")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "origin":"WALK_IN",
						  "priority":"CRITICAL",
						  "chiefComplaint":"Chest pain",
						  "patient":{"firstName":"Luan","lastName":"Berisha","age":54,"sex":"M"},
						  "symptoms":["chest pain","sweating"],
						  "vitals":{"heartRateBpm":118,"systolicMmhg":88,"diastolicMmhg":52,"spo2Percent":91,"respiratoryRate":24,"temperatureC":36.8}
						}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.origin").value("WALK_IN"))
				.andExpect(jsonPath("$.status").value("ARRIVED"))
				.andExpect(jsonPath("$.priority").value("CRITICAL"))
				.andExpect(jsonPath("$.noBedAssigned").value(true))
				.andExpect(jsonPath("$.patient.fullName").value("Luan Berisha"))
				.andReturn();
		String body = created.getResponse().getContentAsString();
		String id = body.substring(body.indexOf("\"id\":\"") + 6, body.indexOf("\"", body.indexOf("\"id\":\"") + 6));
		mvc.perform(patch("/api/er/intake/" + id)
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"priority\":\"URGENT\",\"chiefComplaint\":\"Chest pain, easing\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.priority").value("URGENT"));
		String desk = mvc.perform(get("/api/er/emergencies").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andReturn()
				.getResponse()
				.getContentAsString();
		assertThat(desk).contains("Luan Berisha").contains("WALK_IN").contains("\"noBedAssigned\":true");
		String doctor = token("0030905092", "DESKTOP");
		String doctorDesk = mvc.perform(get("/api/er/emergencies").header("Authorization", "Bearer " + doctor))
				.andExpect(status().isOk())
				.andReturn()
				.getResponse()
				.getContentAsString();
		assertThat(doctorDesk).contains("Luan Berisha");
	}

	@Test
	void ambulanceIntakeRequiresAmbulance() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(post("/api/er/intake")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"origin\":\"AMBULANCE\",\"priority\":\"STABLE\",\"patient\":{\"firstName\":\"Ana\",\"lastName\":\"Kola\",\"age\":22,\"sex\":\"F\"}}"))
				.andExpect(status().isBadRequest());
		mvc.perform(post("/api/er/intake")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("""
						{
						  "origin":"AMBULANCE",
						  "ambulanceId":"20000000-0000-0000-0000-000000000001",
						  "priority":"STABLE",
						  "patient":{"firstName":"Ana","lastName":"Kola","age":22,"sex":"F"},
						  "etaMinutes":8
						}
						"""))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.origin").value("AMBULANCE"))
				.andExpect(jsonPath("$.status").value("EN_ROUTE"))
				.andExpect(jsonPath("$.ambulanceId").value("AMB-01"));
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
