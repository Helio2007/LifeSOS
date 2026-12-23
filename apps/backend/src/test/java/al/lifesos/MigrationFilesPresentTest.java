package al.lifesos;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

class MigrationFilesPresentTest {

	@Test
	void flywayCopiesOfNotionSqlAreOnTheClasspath() {
		assertThat(new ClassPathResource("db/migration/V1__lifesos_01_schema.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V2__lifesos_02_seed_base.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V3__lifesos_03_seed_demo_case.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V4__er_rooms_staff_physical_rfid.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V5__zone_shifts_room_access.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V6__live_ambulance_flow.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V7__rfid_one_active_card_per_user.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V8__triage_intake.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V9__er_floor_36_beds.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V10__three_cleaning_beds.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V11__chat_channels_notes.sql").exists()).isTrue();
		assertThat(new ClassPathResource("db/migration/V12__dispatch_incident_avpu.sql").exists()).isTrue();
	}

}
