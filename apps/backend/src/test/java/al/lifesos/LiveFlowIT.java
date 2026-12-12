package al.lifesos;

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
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class LiveFlowIT {

	private static final String UNK = "60000000-0000-0000-0000-000000000003";
	private static final String BESNIK = "60000000-0000-0000-0000-000000000001";
	private static final String A04 = "40000000-0000-0000-0000-000000000004";
	private static final String A02 = "40000000-0000-0000-0000-000000000002";
	private static final String B02 = "40000000-0000-0000-0000-000000000006";
	private static final String AMB1 = "20000000-0000-0000-0000-000000000001";
	private static final String AMB2 = "20000000-0000-0000-0000-000000000002";

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Test
	void doctorCannotReserveOrMove() throws Exception {
		String token = token("0030905092", "DESKTOP");
		mvc.perform(post("/api/er/reserves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + UNK + "\",\"toBedId\":\"" + A04 + "\"}"))
				.andExpect(status().isForbidden());
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + A04 + "\"}"))
				.andExpect(status().isForbidden());
	}

	@Test
	@Transactional
	void headDoctorReservesRereservesAndArrivalOccupies() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(post("/api/er/reserves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + UNK + "\",\"toBedId\":\"" + A04 + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.bedNumber").value("A-04"))
				.andExpect(jsonPath("$.bedStatus").value("RESERVED"));
		mvc.perform(post("/api/er/reserves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + UNK + "\",\"toBedId\":\"" + A02 + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.bedNumber").value("A-02"));
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + A02 + "\"}"))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.error").value("BED_RESERVED"));
		mvc.perform(post("/api/er/emergencies/" + UNK + "/arrived")
				.header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("ARRIVED"))
				.andExpect(jsonPath("$.bedStatus").value("OCCUPIED"));
	}

	@Test
	void moveToOccupiedBedFails() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + B02 + "\"}"))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.error").value("BED_OCCUPIED"));
	}

	@Test
	void adminCanBroadcastButCannotMove() throws Exception {
		String admin = token("0029528836", "WEB");
		mvc.perform(post("/api/admin/announcements")
				.header("Authorization", "Bearer " + admin)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"severity\":\"INFO\",\"target\":\"ALL\",\"body\":\"Housekeeping on ER-B\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.severity").value("INFO"));
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + admin)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + A04 + "\"}"))
				.andExpect(status().isForbidden());
	}

	@Test
	void gpsRejectsParamedicOnTheWrongAmbulance() throws Exception {
		String ardit = token("04BBB00002", "MOBILE");
		mvc.perform(post("/api/ambulances/" + AMB1 + "/location")
				.header("Authorization", "Bearer " + ardit)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"lat\":41.32,\"lng\":19.82,\"speed\":30}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.etaMinutes").isNumber());
		mvc.perform(post("/api/ambulances/" + AMB2 + "/location")
				.header("Authorization", "Bearer " + ardit)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"lat\":41.32,\"lng\":19.82,\"speed\":30}"))
				.andExpect(status().isForbidden());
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
