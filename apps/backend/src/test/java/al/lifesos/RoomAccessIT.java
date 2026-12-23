package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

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

import al.lifesos.er.ErAccess;
import al.lifesos.security.StaffPrincipal;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class RoomAccessIT {

	private static final String BESNIK = "60000000-0000-0000-0000-000000000001";
	private static final String ANILA = "60000000-0000-0000-0000-000000000002";
	private static final String A02 = "40000000-0000-0000-0000-000000000002";
	private static final String B02 = "40000000-0000-0000-0000-000000000006";
	private static final UUID SONILA = UUID.fromString("10000000-0000-0000-0000-000000000004");
	private static final UUID ELIRA = UUID.fromString("10000000-0000-0000-0000-000000000002");

	@Container
	@ServiceConnection
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Autowired
	MockMvc mvc;

	@Autowired
	ErAccess access;

	@Test
	void doctorSeesOnlyOwnRoomAndIsForbiddenOnTheOther() throws Exception {
		String token = token("0030905092", "DESKTOP");
		mvc.perform(get("/api/er/rooms").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].code").value("ER-B"));
		mvc.perform(get("/api/er/rooms/ER-A").header("Authorization", "Bearer " + token))
				.andExpect(status().isForbidden());
		mvc.perform(get("/api/er/rooms/ER-B").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.code").value("ER-B"));
		mvc.perform(get("/api/er/emergencies").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.id == '" + BESNIK + "')]").isEmpty())
				.andExpect(jsonPath("$[?(@.id == '" + ANILA + "')]").isNotEmpty());
		mvc.perform(get("/api/er/emergencies/" + BESNIK).header("Authorization", "Bearer " + token))
				.andExpect(status().isForbidden());
		mvc.perform(get("/api/er/emergencies/" + ANILA).header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(ANILA));
	}

	@Test
	void doctorCannotMovePatientsOrChangeStatus() throws Exception {
		String token = token("0030905092", "DESKTOP");
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + ANILA + "\",\"toBedId\":\"" + A02 + "\"}"))
				.andExpect(status().isForbidden());
		mvc.perform(patch("/api/er/emergencies/" + ANILA + "/status")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"COMPLETED\"}"))
				.andExpect(status().isForbidden());
		mvc.perform(patch("/api/er/rooms/ER-B")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"CLOSED\"}"))
				.andExpect(status().isForbidden());
	}

	@Test
	void headDoctorSeesEveryRoom() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(get("/api/er/rooms").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(4))
				.andExpect(jsonPath("$[0].code").value("ER-A"))
				.andExpect(jsonPath("$[1].code").value("ER-B"));
		mvc.perform(get("/api/er/emergencies/" + BESNIK).header("Authorization", "Bearer " + token))
				.andExpect(status().isOk());
		mvc.perform(get("/api/er/emergencies/" + ANILA).header("Authorization", "Bearer " + token))
				.andExpect(status().isOk());
		mvc.perform(get("/api/er/me").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.displayRole").value("Head doctor"))
				.andExpect(jsonPath("$.myRooms.length()").value(4));
	}

	@Test
	@Transactional
	void headDoctorMovesToAFreeBedAndIsRejectedOnOccupied() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + B02 + "\"}"))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.error").value("BED_OCCUPIED"));
		mvc.perform(post("/api/er/moves")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"emergencyId\":\"" + BESNIK + "\",\"toBedId\":\"" + A02 + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(BESNIK))
				.andExpect(jsonPath("$.bedNumber").value("A-02"));
	}

	@Test
	@Transactional
	void invalidStatusTransitionsAreRejected() throws Exception {
		String token = token("0031363844", "DESKTOP");
		mvc.perform(patch("/api/er/emergencies/" + BESNIK + "/status")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"EN_ROUTE\"}"))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.error").value("INVALID_TRANSITION"));
		mvc.perform(patch("/api/er/emergencies/" + BESNIK + "/status")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"status\":\"COMPLETED\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("COMPLETED"));
	}

	@Test
	void adminAndDoctorStillCannotEnterEachOthersApps() throws Exception {
		mvc.perform(post("/api/rfid/verify")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"uid\":\"0029528836\",\"client\":\"DESKTOP\"}"))
				.andExpect(status().isForbidden());
		mvc.perform(post("/api/rfid/verify")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"uid\":\"0030905092\",\"client\":\"WEB\"}"))
				.andExpect(status().isForbidden());
		String doctor = token("0030905092", "DESKTOP");
		mvc.perform(get("/api/admin/overview").header("Authorization", "Bearer " + doctor))
				.andExpect(status().isForbidden());
		String admin = token("0029528836", "WEB");
		mvc.perform(get("/api/er/rooms").header("Authorization", "Bearer " + admin))
				.andExpect(status().isForbidden());
	}

	@Test
	void doctorCannotSubscribeToAnotherRoomsTopic() {
		StaffPrincipal sonila = new StaffPrincipal(SONILA, "DOCTOR", "Sonila Leka");
		StaffPrincipal elira = new StaffPrincipal(ELIRA, "HEAD_DOCTOR", "Elira Hoxha");
		assertThat(access.canSubscribe(sonila, "/topic/er")).isFalse();
		assertThat(access.canSubscribe(sonila, "/topic/er/ER-A")).isFalse();
		assertThat(access.canSubscribe(sonila, "/topic/er/ER-B")).isTrue();
		assertThat(access.canSubscribe(elira, "/topic/er")).isTrue();
		assertThat(access.canSubscribe(elira, "/topic/er/ER-A")).isTrue();
		assertThat(access.canSubscribe(elira, "/topic/er/ER-B")).isTrue();
	}

	@Test
	@Transactional
	void doctorCanAddANoteInOwnRoom() throws Exception {
		String token = token("0030905092", "DESKTOP");
		mvc.perform(post("/api/er/emergencies/" + ANILA + "/notes")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"text\":\"Pain reassessed, still 6/10.\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.notes[?(@.text == 'Pain reassessed, still 6/10.')]").isNotEmpty());
		mvc.perform(post("/api/er/emergencies/" + BESNIK + "/notes")
				.header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"text\":\"Should not land on Besnik.\"}"))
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
