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

import al.lifesos.demo.DemoProperties;
import al.lifesos.er.ErAccess;
import al.lifesos.rfid.RfidException;
import al.lifesos.rfid.RfidService;
import al.lifesos.rfid.RfidVerifyResponse;
import al.lifesos.security.JwtService;

@Testcontainers(disabledWithoutDocker = true)
class RfidVerifyIT {

	@Container
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	private RfidService rfid;
	private JdbcTemplate jdbc;
	private JwtService jwt;

	@BeforeEach
	void setUp() {
		assumeTrue(DockerClientFactory.instance().isDockerAvailable());
		DriverManagerDataSource ds = new DriverManagerDataSource(
				POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
		Flyway.configure().dataSource(ds).locations("classpath:db/migration").load().migrate();
		jdbc = new JdbcTemplate(ds);
		jwt = new JwtService("lifesos-demo-hmac-not-for-production-use-32", 3600);
		rfid = new RfidService(jdbc, jwt, new ErAccess(jdbc, new DemoProperties()));
	}

	@Test
	void physicalHeadDoctorCardUnlocksDesktopWithRoom() {
		RfidVerifyResponse session = rfid.verify("0031363844", "DESKTOP");
		assertThat(session.name()).isEqualTo("Elira Hoxha");
		assertThat(session.role()).isEqualTo("PHYSICIAN");
		assertThat(session.displayRole()).isEqualTo("Head doctor");
		assertThat(session.initials()).isEqualTo("EH");
		assertThat(session.zoneCode()).isEqualTo("ER-A");
		assertThat(session.myRooms()).containsExactly("ER-A", "ER-B");
		assertThat(session.specialty()).isEqualTo("Emergency medicine");
		assertThat(session.shiftStart()).isNotBlank();
		assertThat(session.staffId()).isEqualTo("10000000-0000-0000-0000-000000000002");
		assertThat(jwt.parse(session.token()).role()).isEqualTo("HEAD_DOCTOR");
		assertThat(jdbc.queryForObject(
				"SELECT count(*) FROM audit_logs WHERE action = 'RFID_SCAN' AND success = true",
				Long.class)).isGreaterThanOrEqualTo(1L);
	}

	@Test
	void adminCardIsRejectedOnDesktop() {
		assertThatThrownBy(() -> rfid.verify("0029528836", "DESKTOP"))
				.isInstanceOf(RfidException.class)
				.satisfies(error -> {
					RfidException ex = (RfidException) error;
					assertThat(ex.getStatus()).isEqualTo(HttpStatus.FORBIDDEN);
					assertThat(ex.getCode()).isEqualTo("WRONG_APP");
					assertThat(ex.getMessage()).contains("ER terminal");
				});
	}

	@Test
	void doctorCardIsRejectedOnCommandCenter() {
		assertThatThrownBy(() -> rfid.verify("0030905092", "WEB"))
				.isInstanceOf(RfidException.class)
				.extracting(error -> ((RfidException) error).getCode())
				.isEqualTo("WRONG_APP");
	}

	@Test
	void unknownCardIsRejected() {
		assertThatThrownBy(() -> rfid.verify("04FFFFFFFF", "DESKTOP"))
				.isInstanceOf(RfidException.class)
				.satisfies(error -> {
					RfidException ex = (RfidException) error;
					assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
					assertThat(ex.getCode()).isEqualTo("UNKNOWN_UID");
				});
	}

	@Test
	void inactiveCardIsRejected() {
		assertThatThrownBy(() -> rfid.verify("04AAA00001", "DESKTOP"))
				.isInstanceOf(RfidException.class)
				.extracting(error -> ((RfidException) error).getCode())
				.isEqualTo("CARD_INACTIVE");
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
