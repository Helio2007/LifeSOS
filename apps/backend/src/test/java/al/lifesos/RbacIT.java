package al.lifesos;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class RbacIT {

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Test
	void doctorTokenIsForbiddenOnAdminEndpoints() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(get("/api/admin/overview").header("Authorization", "Bearer " + token))
				.andExpect(status().isForbidden());
		mvc.perform(get("/api/er/rooms").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].code").exists());
		mvc.perform(get("/api/er/me").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.staffId").value("10000000-0000-0000-0000-000000000002"))
				.andExpect(jsonPath("$.displayRole").value("Head doctor"))
				.andExpect(jsonPath("$.specialty").value("Emergency medicine"))
				.andExpect(jsonPath("$.zoneCode").value("ER-A"));
	}

	@Test
	void adminTokenIsForbiddenOnDoctorEndpoints() throws Exception {
		String token = token("0029528836", "WEB");
		mvc.perform(get("/api/er/rooms").header("Authorization", "Bearer " + token))
				.andExpect(status().isForbidden());
		mvc.perform(get("/api/er/emergencies").header("Authorization", "Bearer " + token))
				.andExpect(status().isForbidden());
		mvc.perform(get("/api/admin/overview").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.ambulances").isArray());
	}

	@Test
	void unknownAndInactiveCardsAreRejected() throws Exception {
		mvc.perform(post("/api/rfid/verify")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"uid\":\"04FFFFFFFF\",\"client\":\"DESKTOP\"}"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.error").value("UNKNOWN_UID"));
		mvc.perform(post("/api/rfid/verify")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"uid\":\"04AAA00001\",\"client\":\"DESKTOP\"}"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.error").value("CARD_INACTIVE"));
	}

	@Test
	void adminCardCannotOpenDesktop() throws Exception {
		mvc.perform(post("/api/rfid/verify")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"uid\":\"0029528836\",\"client\":\"DESKTOP\"}"))
				.andExpect(status().isForbidden())
				.andExpect(jsonPath("$.message").value("This card has no access to the ER terminal"));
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
