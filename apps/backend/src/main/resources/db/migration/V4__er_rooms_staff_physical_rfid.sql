-- Additive demo data for ER rooms + physical RFID UIDs.
-- Does not rewrite Notion V1–V3. Johan: new table zone_staff (which doctors/paramedics work which salla).

-- ---------------------------------------------------------------------
-- 1. Staff assigned to an ER room (head doctor is also hospital_zones.head_doctor_id)
-- ---------------------------------------------------------------------
CREATE TABLE zone_staff (
    zone_id    uuid         NOT NULL REFERENCES hospital_zones (id) ON DELETE RESTRICT,
    user_id    uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    duty       varchar(20)  NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    PRIMARY KEY (zone_id, user_id),
    CONSTRAINT ck_zone_staff_duty CHECK (duty IN ('HEAD_DOCTOR', 'DOCTOR', 'PARAMEDIC'))
);
CREATE INDEX idx_zone_staff_user ON zone_staff (user_id);

CREATE OR REPLACE FUNCTION fn_zone_staff_validate() RETURNS trigger AS $$
DECLARE r varchar(20);
BEGIN
    SELECT role INTO r FROM users WHERE id = NEW.user_id;
    IF r IS NULL THEN
        RAISE EXCEPTION 'zone_staff.user_id does not exist';
    END IF;
    IF NEW.duty <> r THEN
        RAISE EXCEPTION 'zone_staff.duty (%) must match users.role (%)', NEW.duty, r;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_zone_staff_validate
    BEFORE INSERT OR UPDATE OF user_id, duty ON zone_staff
    FOR EACH ROW EXECUTE FUNCTION fn_zone_staff_validate();

COMMENT ON TABLE zone_staff IS 'Doctors and paramedics assigned to an ER salla. Head doctor also sits on hospital_zones.head_doctor_id.';

-- ---------------------------------------------------------------------
-- 2. Second HEAD_DOCTOR so ER-B has its own head (fictional)
-- ---------------------------------------------------------------------
INSERT INTO users (id, username, email, password_hash, first_name, last_name, phone, license_number, role, status,
                   face_id_enrolled, face_id_public_key, face_id_device_id, face_id_enrolled_at)
VALUES
 ('10000000-0000-0000-0000-000000000008','dr.ilir.basha','ilir.basha@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Ilir','Basha','+355690000008','MD-AL-10058','HEAD_DOCTOR','ACTIVE',
  true,'DEMO-PUBKEY-ILIR-0001','desktop-er-b-terminal', now() - interval '12 days');

UPDATE hospital_zones
   SET head_doctor_id = '10000000-0000-0000-0000-000000000008'
 WHERE id = '30000000-0000-0000-0000-000000000002';

-- ---------------------------------------------------------------------
-- 3. Physical USB-reader UIDs Helio already scanned (idempotent)
--    0031363844 Elira HEAD_DOCTOR  |  0030905092 Sonila DOCTOR  |  0029528836 Arben ADMIN
-- ---------------------------------------------------------------------
DO $$
BEGIN
    -- Elira
    IF EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '04A1B2C3D4')
       AND NOT EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '0031363844') THEN
        UPDATE rfid_cards SET uid = '0031363844' WHERE uid = '04A1B2C3D4';
    ELSIF EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '04A1B2C3D4')
       AND EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '0031363844') THEN
        UPDATE rfid_cards SET status = 'INACTIVE' WHERE uid = '04A1B2C3D4' AND status = 'ACTIVE';
    END IF;

    -- Sonila
    IF EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '04C9D0E1F2')
       AND NOT EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '0030905092') THEN
        UPDATE rfid_cards SET uid = '0030905092' WHERE uid = '04C9D0E1F2';
    ELSIF EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '04C9D0E1F2')
       AND EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '0030905092') THEN
        UPDATE rfid_cards SET status = 'INACTIVE' WHERE uid = '04C9D0E1F2' AND status = 'ACTIVE';
    END IF;

    -- Arben (admin)
    IF EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '04112233AA')
       AND NOT EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '0029528836') THEN
        UPDATE rfid_cards SET uid = '0029528836' WHERE uid = '04112233AA';
    ELSIF EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '04112233AA')
       AND EXISTS (SELECT 1 FROM rfid_cards WHERE uid = '0029528836') THEN
        UPDATE rfid_cards SET status = 'INACTIVE' WHERE uid = '04112233AA' AND status = 'ACTIVE';
    END IF;
END $$;

-- Genti keeps seed UID until a physical card is bound.
-- Ilir, Ardit, and an INACTIVE card for tests:
INSERT INTO rfid_cards (uid, user_id, status, issued_at, expires_at)
VALUES
 ('04A0B1C2D3','10000000-0000-0000-0000-000000000008','ACTIVE', now() - interval '12 days', now() + interval '2 years'),
 ('04BBB00002','10000000-0000-0000-0000-000000000005','ACTIVE', now() - interval '20 days', now() + interval '2 years'),
 ('04AAA00001','10000000-0000-0000-0000-000000000003','INACTIVE', now() - interval '40 days', NULL)
ON CONFLICT (uid) DO NOTHING;

-- ---------------------------------------------------------------------
-- 4. Who works which salla
-- ---------------------------------------------------------------------
INSERT INTO zone_staff (zone_id, user_id, duty) VALUES
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','HEAD_DOCTOR'), -- Elira / ER-A
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','DOCTOR'),      -- Genti
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','PARAMEDIC'),   -- Ardit
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000008','HEAD_DOCTOR'), -- Ilir / ER-B
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','DOCTOR'),      -- Sonila
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','PARAMEDIC')    -- Blerina
ON CONFLICT (zone_id, user_id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5. Patients already in each room + one incoming ambulance case
--    Besnik is already IN_TREATMENT on A-01 (V3). Anila → B-02. UNK en route.
-- ---------------------------------------------------------------------
UPDATE ambulances SET status = 'AVAILABLE' WHERE vehicle_code = 'AMB-01';
UPDATE ambulances SET status = 'BUSY' WHERE vehicle_code = 'AMB-02';
UPDATE ambulances SET status = 'OFFLINE' WHERE vehicle_code = 'AMB-03';

INSERT INTO emergencies (id, patient_id, ambulance_id, created_by_paramedic_id, assigned_doctor_id, assigned_bed_id,
                         status, priority, chief_complaint, incident_address, incident_latitude, incident_longitude,
                         estimated_arrival_at, created_at, en_route_at, arrived_at, treatment_started_at)
VALUES
 ('60000000-0000-0000-0000-000000000002',
  '50000000-0000-0000-0000-000000000002',
  '20000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000006',
  '10000000-0000-0000-0000-000000000004',
  '40000000-0000-0000-0000-000000000006',
  'IN_TREATMENT','HIGH',
  'Frakturë e mbyllur e krahut; dhimbje 8/10; të përziera.',
  'Bulevardi Zogu I, Tiranë', 41.327800, 19.818900,
  now() - interval '40 minutes',
  now() - interval '55 minutes', now() - interval '54 minutes',
  now() - interval '38 minutes', now() - interval '30 minutes'),
 ('60000000-0000-0000-0000-000000000003',
  '50000000-0000-0000-0000-000000000003',
  '20000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000006',
  NULL,
  NULL,
  'EN_ROUTE','CRITICAL',
  'I gjetur pa ndjenja; pa dokumente. Dyshim për trauma koke.',
  'Parku i Liqenit, Tiranë', 41.314200, 19.821500,
  now() + interval '6 minutes',
  now() - interval '8 minutes', now() - interval '7 minutes',
  NULL, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO vital_signs (emergency_id, recorded_by, recorded_at, heart_rate, systolic_bp, diastolic_bp, temperature_c, spo2, respiratory_rate)
SELECT '60000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006', now() - interval '32 minutes', 96, 128, 78, 36.6, 98, 18
WHERE NOT EXISTS (
    SELECT 1 FROM vital_signs WHERE emergency_id = '60000000-0000-0000-0000-000000000002'
);

INSERT INTO vital_signs (emergency_id, recorded_by, recorded_at, heart_rate, systolic_bp, diastolic_bp, temperature_c, spo2, respiratory_rate)
SELECT '60000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000006', now() - interval '6 minutes', 128, 88, 52, 35.9, 89, 8
WHERE NOT EXISTS (
    SELECT 1 FROM vital_signs WHERE emergency_id = '60000000-0000-0000-0000-000000000003'
);

INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content, created_at)
SELECT '60000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','SYMPTOMS',
       'Frakturë e mbyllur e krahut të majtë, dhimbje 8/10, të përziera. Pacientja e qëndrueshme.',
       now() - interval '50 minutes'
WHERE NOT EXISTS (
    SELECT 1 FROM clinical_notes WHERE emergency_id = '60000000-0000-0000-0000-000000000002'
);

INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content, created_at)
SELECT '60000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000006','SYMPTOMS',
       'Pa ndjenja, dyshim për trauma koke, SpO2 i ulët, frymëmarrje e ngadaltë.',
       now() - interval '7 minutes'
WHERE NOT EXISTS (
    SELECT 1 FROM clinical_notes WHERE emergency_id = '60000000-0000-0000-0000-000000000003'
);
