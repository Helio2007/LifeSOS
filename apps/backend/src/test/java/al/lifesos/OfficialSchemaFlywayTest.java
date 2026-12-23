package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@Testcontainers(disabledWithoutDocker = true)
class OfficialSchemaFlywayTest {

	@Container
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine")
			.withDatabaseName("lifesos")
			.withUsername("lifesos")
			.withPassword("lifesos");

	@Test
	void flywayAppliesNotionUuidSchemaAndSeeds() {
		assumeTrue(DockerClientFactory.instance().isDockerAvailable(), "Docker is required for this test");

		Flyway.configure()
				.dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
				.locations("classpath:db/migration")
				.load()
				.migrate();

		JdbcTemplate jdbc = new JdbcTemplate(
				new DriverManagerDataSource(
						POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));

		List<String> tables = jdbc.queryForList(
				"""
						SELECT table_name
						FROM information_schema.tables
						WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
						ORDER BY table_name
						""",
				String.class);

		assertThat(tables).containsExactly(
				"ambulance_locations",
				"ambulances",
				"announcements",
				"audit_logs",
				"beds",
				"chat_channel_members",
				"chat_channels",
				"chat_messages",
				"clinical_notes",
				"emergencies",
				"emergency_status_history",
				"flyway_schema_history",
				"hospital_zones",
				"patients",
				"rfid_cards",
				"team_messages",
				"treatments",
				"users",
				"vital_signs",
				"work_schedules",
				"zone_shifts",
				"zone_staff");

		assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Long.class)).isEqualTo(11L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM ambulances", Long.class)).isEqualTo(4L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM hospital_zones", Long.class)).isEqualTo(4L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM beds", Long.class)).isEqualTo(36L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM work_schedules", Long.class)).isEqualTo(4L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM rfid_cards", Long.class)).isEqualTo(12L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM patients", Long.class)).isEqualTo(12L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM emergencies", Long.class)).isEqualTo(12L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM vital_signs", Long.class)).isEqualTo(5L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM clinical_notes", Long.class)).isEqualTo(11L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM chat_channels", Long.class)).isEqualTo(6L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM chat_channel_members", Long.class)).isEqualTo(2L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM chat_messages", Long.class)).isEqualTo(6L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM treatments", Long.class)).isEqualTo(4L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs", Long.class)).isEqualTo(11L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM zone_staff", Long.class)).isEqualTo(11L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM zone_shifts", Long.class)).isEqualTo(7L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM team_messages", Long.class)).isEqualTo(3L);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM emergency_status_history", Long.class)).isEqualTo(0L);
		assertThat(jdbc.queryForObject(
				"SELECT status FROM hospital_zones WHERE code = 'ER-A'", String.class)).isEqualTo("OPEN");
		assertThat(jdbc.queryForObject(
				"SELECT uid FROM rfid_cards WHERE user_id = '10000000-0000-0000-0000-000000000002' AND status = 'ACTIVE'",
				String.class)).isEqualTo("0031363844");
		assertThat(jdbc.queryForObject(
				"SELECT uid FROM rfid_cards WHERE user_id = '10000000-0000-0000-0000-000000000004' AND status = 'ACTIVE'",
				String.class)).isEqualTo("0030905092");
		assertThat(jdbc.queryForObject(
				"SELECT uid FROM rfid_cards WHERE user_id = '10000000-0000-0000-0000-000000000001' AND status = 'ACTIVE'",
				String.class)).isEqualTo("0029528836");
		assertThat(jdbc.queryForObject("SELECT count(*) FROM rfid_cards WHERE user_id IS NULL", Long.class)).isZero();
		assertThat(jdbc.queryForObject(
				"""
						SELECT count(*) FROM (
						    SELECT user_id FROM rfid_cards
						     WHERE status = 'ACTIVE'
						     GROUP BY user_id
						    HAVING count(*) > 1
						) duplicates
						""",
				Long.class)).isZero();
		assertThat(jdbc.queryForObject(
				"""
						SELECT count(*) FROM rfid_cards c
						JOIN users u ON u.id = c.user_id
						WHERE c.status = 'ACTIVE'
						  AND c.uid IN ('0031363844', '0030905092', '0029528836')
						""",
				Long.class)).isEqualTo(3L);
		assertThat(jdbc.queryForObject(
				"SELECT head_doctor_id FROM hospital_zones WHERE code = 'ER-B'",
				String.class)).isEqualTo("10000000-0000-0000-0000-000000000002");
		assertThat(jdbc.queryForObject(
				"SELECT status FROM emergencies WHERE id = '60000000-0000-0000-0000-000000000001'",
				String.class)).isEqualTo("IN_TREATMENT");
		assertThat(jdbc.queryForObject(
				"""
						SELECT count(*) FROM information_schema.columns
						WHERE table_name = 'emergencies' AND column_name = 'incident_type'
						""",
				Long.class)).isEqualTo(1L);
		assertThat(jdbc.queryForObject(
				"""
						SELECT count(*) FROM information_schema.columns
						WHERE table_name = 'vital_signs' AND column_name = 'consciousness'
						""",
				Long.class)).isEqualTo(1L);
	}

}
