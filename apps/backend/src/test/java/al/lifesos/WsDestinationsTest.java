package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

import al.lifesos.security.WsDestinations;

class WsDestinationsTest {

	@Test
	void doctorsReceiveErAlertsOnly() {
		assertThat(WsDestinations.allowed("DOCTOR", "/topic/er")).isFalse();
		assertThat(WsDestinations.allowed("DOCTOR", "/topic/er/ER-B")).isTrue();
		assertThat(WsDestinations.allowed("HEAD_DOCTOR", "/topic/er")).isTrue();
		assertThat(WsDestinations.allowed("HEAD_DOCTOR", "/topic/er/ER-A")).isTrue();
		assertThat(WsDestinations.allowed("DOCTOR", "/topic/command")).isFalse();
		assertThat(WsDestinations.allowed("ADMIN", "/topic/er")).isFalse();
		assertThat(WsDestinations.allowed("ADMIN", "/topic/command")).isTrue();
		assertThat(WsDestinations.allowed("PARAMEDIC", "/topic/er")).isFalse();
		assertThat(WsDestinations.allowed("HEAD_DOCTOR", "/topic/chat")).isTrue();
		assertThat(WsDestinations.allowed("ADMIN", "/topic/chat")).isTrue();
		assertThat(WsDestinations.allowed("PARAMEDIC", "/topic/chat")).isFalse();
	}

}
