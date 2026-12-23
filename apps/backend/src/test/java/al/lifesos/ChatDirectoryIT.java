package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
class ChatDirectoryIT {

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Test
	void directoryListsStaffAndChatPersists() throws Exception {
		String token = token("0031363844", "DESKTOP");
		String directory = mvc.perform(get("/api/er/directory").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.staff").isArray())
				.andExpect(jsonPath("$.patients").isArray())
				.andReturn()
				.getResponse()
				.getContentAsString();
		assertThat(directory).contains("Elira").contains("HEAD_DOCTOR").contains("0031363844");
		mvc.perform(post("/api/er/chat")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"body\":\"Trauma 2 needs a cleaner\",\"target\":\"ALL\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.body").value("Trauma 2 needs a cleaner"))
				.andExpect(jsonPath("$.target").value("ALL"));
		String chat = mvc.perform(get("/api/er/chat").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andReturn()
				.getResponse()
				.getContentAsString();
		assertThat(chat).contains("Trauma 2 needs a cleaner");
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
