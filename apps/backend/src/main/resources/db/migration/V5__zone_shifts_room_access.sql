-- Room-based access for ER doctors. Doctors are not stored in work_schedules
-- (Johan: that table is paramedic + ambulance only). zone_shifts is the
-- doctor/head-doctor equivalent: which salla, and when.
--
-- Medical actions (patient moves, emergency status) are HEAD_DOCTOR only.
-- ADMIN keeps the Command Center and does not move patients or change
-- clinical status.

-- ---------------------------------------------------------------------
-- 1. Zone open/close + bed OUT_OF_SERVICE
-- ---------------------------------------------------------------------
ALTER TABLE hospital_zones
    ADD COLUMN status varchar(20) NOT NULL DEFAULT 'OPEN';

ALTER TABLE hospital_zones
    ADD CONSTRAINT ck_hz_status CHECK (status IN ('OPEN', 'CLOSED'));

ALTER TABLE beds DROP CONSTRAINT ck_beds_status;
ALTER TABLE beds
    ADD CONSTRAINT ck_beds_status CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'NEEDS_CLEANING', 'OUT_OF_SERVICE'));

-- ---------------------------------------------------------------------
-- 2. Doctor shifts per room (active window = "my rooms")
-- ---------------------------------------------------------------------
CREATE TABLE zone_shifts (
    id          uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    zone_id     uuid         NOT NULL REFERENCES hospital_zones (id) ON DELETE RESTRICT,
    start_time  timestamptz  NOT NULL,
    end_time    timestamptz  NOT NULL,
    status      varchar(20)  NOT NULL DEFAULT 'SCHEDULED',
    created_by  uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_zs_time CHECK (end_time > start_time),
    CONSTRAINT ck_zs_max_duration CHECK (end_time - start_time <= interval '24 hours'),
    CONSTRAINT ck_zs_status CHECK (status IN ('SCHEDULED', 'CANCELLED')),
    CONSTRAINT ex_zs_user_zone_no_overlap EXCLUDE USING gist (
        user_id WITH =,
        zone_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
    ) WHERE (status = 'SCHEDULED')
);
CREATE INDEX idx_zone_shifts_user_time ON zone_shifts (user_id, start_time);
CREATE INDEX idx_zone_shifts_zone_time ON zone_shifts (zone_id, start_time);

CREATE OR REPLACE FUNCTION fn_zone_shifts_validate() RETURNS trigger AS $$
DECLARE r varchar(20);
BEGIN
    SELECT role INTO r FROM users WHERE id = NEW.user_id;
    IF r IS NULL THEN
        RAISE EXCEPTION 'zone_shifts.user_id does not exist';
    END IF;
    IF r NOT IN ('DOCTOR', 'HEAD_DOCTOR') THEN
        RAISE EXCEPTION 'zone_shifts are for DOCTOR / HEAD_DOCTOR, not %', r;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_zone_shifts_validate
    BEFORE INSERT OR UPDATE OF user_id ON zone_shifts
    FOR EACH ROW EXECUTE FUNCTION fn_zone_shifts_validate();

COMMENT ON TABLE zone_shifts IS
    'Doctor/head-doctor room shifts. "My rooms" = zones with a SCHEDULED shift covering now(). HEAD_DOCTOR still sees every room.';

-- ---------------------------------------------------------------------
-- 3. Who changed emergency status, and when
-- ---------------------------------------------------------------------
CREATE TABLE emergency_status_history (
    id           uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency_id uuid         NOT NULL REFERENCES emergencies (id) ON DELETE RESTRICT,
    from_status  varchar(20),
    to_status    varchar(20)  NOT NULL,
    changed_by   uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    changed_at   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_esh_to CHECK (to_status IN ('CREATED', 'EN_ROUTE', 'ARRIVED', 'IN_TREATMENT', 'COMPLETED')),
    CONSTRAINT ck_esh_from CHECK (from_status IS NULL OR from_status IN ('CREATED', 'EN_ROUTE', 'ARRIVED', 'IN_TREATMENT', 'COMPLETED'))
);
CREATE INDEX idx_esh_emergency ON emergency_status_history (emergency_id, changed_at);

COMMENT ON TABLE emergency_status_history IS
    'Append-only status transitions. Only HEAD_DOCTOR may change emergency status in the API.';

-- ---------------------------------------------------------------------
-- 4. Demo shifts (fictional staff already in V2/V4)
--    Genti → ER-A, Sonila → ER-B, Elira (HEAD) → ER-A (still sees all rooms)
-- ---------------------------------------------------------------------
INSERT INTO zone_shifts (user_id, zone_id, start_time, end_time, created_by)
VALUES
 ('10000000-0000-0000-0000-000000000003',
  '30000000-0000-0000-0000-000000000001',
  now() - interval '2 hours', now() + interval '10 hours',
  '10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000004',
  '30000000-0000-0000-0000-000000000002',
  now() - interval '2 hours', now() + interval '10 hours',
  '10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002',
  '30000000-0000-0000-0000-000000000001',
  now() - interval '2 hours', now() + interval '10 hours',
  '10000000-0000-0000-0000-000000000001');
