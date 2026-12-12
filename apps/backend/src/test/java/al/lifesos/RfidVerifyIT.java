package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import al.lifesos.rfid.RfidException;
import al.lifesos.rfid.RfidService;
import al.lifesos.rfid.RfidVerifyResponse;

@Testcontainers(disabledWithoutDocker = true)
class RfidVerifyIT {

	@Container
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	private RfidService rfid;
	private JdbcTemplate jdbc;

	@BeforeEach
	void setUp() {
		assumeTrue(DockerClientFactory.instance().isDockerAvailable());
		DriverManagerDataSource ds = new DriverManagerDataSource(
				POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
		Flyway.configure().dataSource(ds).locations("classpath:db/migration").load().migrate();
		jdbc = new JdbcTemplate(ds);
		rfid = new RfidService(jdbc);
	}

	@Test
	void seededHeadDoctorCardUnlocksAsPhysician() {
		RfidVerifyResponse session = rfid.verify("04:a1:b2:c3:d4");
		assertThat(session.name()).isEqualTo("Elira Hoxha");
		assertThat(session.role()).isEqualTo("PHYSICIAN");
		assertThat(session.staffId()).isEqualTo("10000000-0000-0000-0000-000000000002");
		assertThat(session.token()).startsWith("rfid-");
		assertThat(jdbc.queryForObject(
				"SELECT count(*) FROM audit_logs WHERE action = 'RFID_SCAN' AND success = true",
				Long.class)).isGreaterThanOrEqualTo(1L);
	}

	@Test
	void unknownCardCanBeBoundToDemoDoctor() {
		assertThatThrownBy(() -> rfid.verify("04AABBCCDD"))
				.isInstanceOf(RfidException.class)
				.satisfies(error -> {
					RfidException ex = (RfidException) error;
					assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
					assertThat(ex.getCode()).isEqualTo("UNKNOWN_UID");
					assertThat(ex.getUid()).isEqualTo("04AABBCCDD");
				});

		RfidVerifyResponse session = rfid.bind("04AABBCCDD", "dr.genti.marku");
		assertThat(session.name()).isEqualTo("Genti Marku");
		assertThat(session.role()).isEqualTo("PHYSICIAN");
		assertThat(rfid.verify("04AABBCCDD").staffId()).isEqualTo(session.staffId());
		RfidVerifyResponse restored = rfid.bind("04E5F6A7B8", "dr.genti.marku");
		assertThat(restored.name()).isEqualTo("Genti Marku");
		assertThat(rfid.verify("04E5F6A7B8").role()).isEqualTo("PHYSICIAN");
	}

	@Test
	void revokedCardIsDenied() {
		assertThatThrownBy(() -> rfid.verify("04DEADBEEF"))
				.isInstanceOf(RfidException.class)
				.extracting(error -> ((RfidException) error).getCode())
				.isEqualTo("CARD_REVOKED");
	}

}
