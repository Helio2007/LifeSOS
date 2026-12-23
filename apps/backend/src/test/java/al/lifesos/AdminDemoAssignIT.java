package al.lifesos;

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

@SpringBootTest(properties = "lifesos.demo.admin-can-assign=true")
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class AdminDemoAssignIT {

	private static final String UNK = "60000000-0000-0000-0000-000000000003";
	private static final String BESNIK = "60000000-0000-0000-0000-000000000001";
	private static final String A04 = "40000000-0000-0000-0000-000000000004";
	private static final String B01 = "40000000-0000-0000-0000-000000000005";

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Test
	@Transactional
	void adminCanReserveAndMoveWhenDemoFlagOn() throws Exception {
		String admin = token("0029528836", "WEB");
		mvc.perform(post("/api/er/reserves")
				.header("Authorization", "Bearer " + admin)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + UNK + "\",\"toBedId\":\"" + A04 + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.bedNumber").value("A-04"))
				.andExpect(jsonPath("$.bedStatus").value("RESERVED"));
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + admin)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + B01 + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.bedNumber").value("B-01"));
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
