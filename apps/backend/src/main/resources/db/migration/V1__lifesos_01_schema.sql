-- Flyway migration generated from db/lifesos_01_schema.sql (Notion Databaza).
-- Only change: standalone BEGIN; / COMMIT; removed so Flyway can wrap this script in its own transaction.
-- Do not edit the model here; update db/lifesos_0*.sql from Notion and regenerate.

-- =====================================================================
-- LifeSOS - Unified Emergency Response & Patient Flow Management System
-- Skema PostgreSQL (DDL)  |  Target: PostgreSQL 14+  |  Konventa: snake_case
-- Strategjia: PK = UUID, enum-et = VARCHAR + CHECK (miqësore me @Enumerated(STRING))
-- Ekzekutimi: psql -v ON_ERROR_STOP=1 -d lifesos -f lifesos_01_schema.sql
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. EXTENSIONS
-- ---------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;    -- gen_random_uuid() edhe për versione të vjetra
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- EXCLUDE constraint (mbivendosja e turneve)

-- ---------------------------------------------------------------------
-- 1. FUNKSIONE NDIHMËSE
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_set_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Numri i lexueshëm i rastit: EM-2026-000001
CREATE SEQUENCE IF NOT EXISTS emergency_case_seq START 1;

-- ---------------------------------------------------------------------
-- 2. TABELAT
-- ---------------------------------------------------------------------

-- 2.1 users: stafi + RBAC + Face ID ------------------------------------
CREATE TABLE users (
    id                    uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    username              varchar(50)  NOT NULL,
    email                 varchar(150) NOT NULL,
    password_hash         varchar(255) NOT NULL,              -- BCrypt/Argon2, kurrë tekst i thjeshtë
    first_name            varchar(80)  NOT NULL,
    last_name             varchar(80)  NOT NULL,
    phone                 varchar(30),
    license_number        varchar(50),                        -- licenca profesionale (mjek/paramedik)
    role                  varchar(20)  NOT NULL,
    status                varchar(20)  NOT NULL DEFAULT 'ACTIVE',
    -- Face ID: ruhet VETËM çelësi publik i lidhur me pajisjen, JO imazhi/template i fytyrës
    face_id_required      boolean      GENERATED ALWAYS AS (role IN ('PARAMEDIC','HEAD_DOCTOR')) STORED,
    face_id_enrolled      boolean      NOT NULL DEFAULT false,
    face_id_public_key    text,
    face_id_device_id     varchar(150),
    face_id_enrolled_at   timestamptz,
    failed_login_attempts smallint     NOT NULL DEFAULT 0,
    locked_until          timestamptz,
    last_login_at         timestamptz,
    created_at            timestamptz  NOT NULL DEFAULT now(),
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    version               bigint       NOT NULL DEFAULT 0,
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT ck_users_role CHECK (role IN ('PARAMEDIC','DOCTOR','HEAD_DOCTOR','ADMIN')),
    CONSTRAINT ck_users_status CHECK (status IN ('ACTIVE','INACTIVE')),
    CONSTRAINT ck_users_email CHECK (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
    CONSTRAINT ck_users_pwd_len CHECK (length(password_hash) >= 20),
    CONSTRAINT ck_users_failed_attempts CHECK (failed_login_attempts >= 0),
    CONSTRAINT ck_users_face_id CHECK (
        NOT face_id_enrolled
        OR (face_id_public_key IS NOT NULL AND face_id_enrolled_at IS NOT NULL)
    )
);
CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email));
CREATE UNIQUE INDEX uq_users_license_number ON users (license_number) WHERE license_number IS NOT NULL;

-- 2.2 ambulances ---------------------------------------------------------
CREATE TABLE ambulances (
    id                   uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_code         varchar(20)   NOT NULL,          -- p.sh. AMB-01
    plate_number         varchar(20)   NOT NULL,
    model                varchar(100),
    status               varchar(20)   NOT NULL DEFAULT 'OFFLINE',
    latitude             numeric(9,6),
    longitude            numeric(9,6),
    last_location_update timestamptz,
    created_at           timestamptz   NOT NULL DEFAULT now(),
    updated_at           timestamptz   NOT NULL DEFAULT now(),
    version              bigint        NOT NULL DEFAULT 0,
    CONSTRAINT uq_ambulances_vehicle_code UNIQUE (vehicle_code),
    CONSTRAINT uq_ambulances_plate_number UNIQUE (plate_number),
    CONSTRAINT ck_ambulances_status CHECK (status IN ('AVAILABLE','BUSY','OFFLINE')),
    CONSTRAINT ck_ambulances_lat CHECK (latitude  IS NULL OR latitude  BETWEEN  -90 AND  90),
    CONSTRAINT ck_ambulances_lon CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
    CONSTRAINT ck_ambulances_gps_pair CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CONSTRAINT ck_ambulances_gps_time CHECK (latitude IS NULL OR last_location_update IS NOT NULL)
);

-- 2.3 hospital_zones: sallat e urgjencës + mjeku kryesor përgjegjës -------
CREATE TABLE hospital_zones (
    id              uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    code            varchar(20)  NOT NULL,                -- p.sh. ER-A
    name            varchar(100) NOT NULL,
    head_doctor_id  uuid,                                 -- Face ID + RFID vetëm për këtë mjek
    created_at      timestamptz  NOT NULL DEFAULT now(),
    updated_at      timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_hospital_zones_code UNIQUE (code)
);

-- 2.4 beds ----------------------------------------------------------------
CREATE TABLE beds (
    id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    zone_id            uuid         NOT NULL,
    bed_number         varchar(20)  NOT NULL,
    status             varchar(20)  NOT NULL DEFAULT 'AVAILABLE',
    status_changed_at  timestamptz  NOT NULL DEFAULT now(),
    created_at         timestamptz  NOT NULL DEFAULT now(),
    updated_at         timestamptz  NOT NULL DEFAULT now(),
    version            bigint       NOT NULL DEFAULT 0,
    CONSTRAINT uq_beds_zone_number UNIQUE (zone_id, bed_number),
    CONSTRAINT ck_beds_status CHECK (status IN ('AVAILABLE','OCCUPIED','NEEDS_CLEANING'))
);

-- 2.5 work_schedules: turnet e paramedikëve --------------------------------
CREATE TABLE work_schedules (
    id            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid         NOT NULL,
    ambulance_id  uuid         NOT NULL,
    start_time    timestamptz  NOT NULL,
    end_time      timestamptz  NOT NULL,
    status        varchar(20)  NOT NULL DEFAULT 'SCHEDULED',
    created_by    uuid         NOT NULL,                   -- admini që e planifikoi
    created_at    timestamptz  NOT NULL DEFAULT now(),
    updated_at    timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_ws_time CHECK (end_time > start_time),
    CONSTRAINT ck_ws_max_duration CHECK (end_time - start_time <= interval '24 hours'),
    CONSTRAINT ck_ws_status CHECK (status IN ('SCHEDULED','CANCELLED')),
    -- i njëjti paramedik nuk mund të ketë dy turne që mbivendosen
    CONSTRAINT ex_ws_user_no_overlap EXCLUDE USING gist (
        user_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
    ) WHERE (status = 'SCHEDULED')
);

-- 2.6 rfid_cards ------------------------------------------------------------
CREATE TABLE rfid_cards (
    id          uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    uid         varchar(64)  NOT NULL,                     -- UID hex, gjithmonë uppercase
    user_id     uuid         NOT NULL,
    status      varchar(20)  NOT NULL DEFAULT 'ACTIVE',
    issued_at   timestamptz  NOT NULL DEFAULT now(),
    expires_at  timestamptz,
    revoked_at  timestamptz,
    last_used_at timestamptz,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_rfid_cards_uid UNIQUE (uid),
    CONSTRAINT ck_rfid_status CHECK (status IN ('ACTIVE','INACTIVE','REVOKED')),
    CONSTRAINT ck_rfid_uid_format CHECK (uid ~ '^[0-9A-F]{4,64}$'),
    CONSTRAINT ck_rfid_expiry CHECK (expires_at IS NULL OR expires_at > issued_at),
    CONSTRAINT ck_rfid_revoked CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL))
);
-- maksimumi një kartë ACTIVE për përdorues
CREATE UNIQUE INDEX uq_rfid_one_active_per_user ON rfid_cards (user_id) WHERE status = 'ACTIVE';

-- 2.7 patients ----------------------------------------------------------------
CREATE TABLE patients (
    id                       uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    is_unidentified          boolean      NOT NULL DEFAULT false,
    temp_identifier          varchar(40),                  -- p.sh. UNK-20261117-0001
    national_id              varchar(20),
    first_name               varchar(80),
    last_name                varchar(80),
    date_of_birth            date,
    estimated_age            smallint,                     -- për pacientët e paidentifikuar
    gender                   varchar(10)  NOT NULL DEFAULT 'UNKNOWN',
    blood_type               varchar(10)  NOT NULL DEFAULT 'UNKNOWN',
    allergies                text,
    medical_notes            text,
    emergency_contact_name   varchar(120),
    emergency_contact_phone  varchar(30),
    identified_at            timestamptz,
    identified_by            uuid,
    created_at               timestamptz  NOT NULL DEFAULT now(),
    updated_at               timestamptz  NOT NULL DEFAULT now(),
    version                  bigint       NOT NULL DEFAULT 0,
    CONSTRAINT uq_patients_national_id UNIQUE (national_id),
    CONSTRAINT uq_patients_temp_identifier UNIQUE (temp_identifier),
    CONSTRAINT ck_patients_gender CHECK (gender IN ('MALE','FEMALE','OTHER','UNKNOWN')),
    CONSTRAINT ck_patients_blood CHECK (blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-','UNKNOWN')),
    CONSTRAINT ck_patients_dob CHECK (date_of_birth IS NULL OR date_of_birth <= CURRENT_DATE),
    CONSTRAINT ck_patients_age CHECK (estimated_age IS NULL OR estimated_age BETWEEN 0 AND 130),
    -- pacienti i identifikuar kërkon emër+mbiemër; i paidentifikuari kërkon temp_identifier
    CONSTRAINT ck_patients_identity CHECK (
        (is_unidentified = false AND first_name IS NOT NULL AND last_name IS NOT NULL)
        OR
        (is_unidentified = true AND temp_identifier IS NOT NULL)
    )
);

-- 2.8 emergencies --------------------------------------------------------------
CREATE TABLE emergencies (
    id                        uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    case_number               varchar(20)   NOT NULL
        DEFAULT ('EM-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('emergency_case_seq')::text, 6, '0')),
    patient_id                uuid          NOT NULL,
    ambulance_id              uuid          NOT NULL,
    created_by_paramedic_id   uuid          NOT NULL,
    assigned_doctor_id        uuid,
    assigned_bed_id           uuid,
    status                    varchar(20)   NOT NULL DEFAULT 'CREATED',
    priority                  varchar(20)   NOT NULL,
    chief_complaint           text,
    incident_address          varchar(255),
    incident_latitude         numeric(9,6),
    incident_longitude        numeric(9,6),
    estimated_arrival_at      timestamptz,
    created_at                timestamptz   NOT NULL DEFAULT now(),
    en_route_at               timestamptz,
    arrived_at                timestamptz,
    treatment_started_at      timestamptz,
    completed_at              timestamptz,
    updated_at                timestamptz   NOT NULL DEFAULT now(),
    version                   bigint        NOT NULL DEFAULT 0,
    CONSTRAINT uq_emergencies_case_number UNIQUE (case_number),
    CONSTRAINT ck_em_status CHECK (status IN ('CREATED','EN_ROUTE','ARRIVED','IN_TREATMENT','COMPLETED')),
    CONSTRAINT ck_em_priority CHECK (priority IN ('CRITICAL','HIGH','MODERATE','LOW')),
    CONSTRAINT ck_em_lat CHECK (incident_latitude  IS NULL OR incident_latitude  BETWEEN  -90 AND  90),
    CONSTRAINT ck_em_lon CHECK (incident_longitude IS NULL OR incident_longitude BETWEEN -180 AND 180),
    CONSTRAINT ck_em_gps_pair CHECK ((incident_latitude IS NULL) = (incident_longitude IS NULL)),
    -- konsistenca statusi <-> kohët e ciklit
    CONSTRAINT ck_em_en_route    CHECK (status = 'CREATED' OR en_route_at IS NOT NULL),
    CONSTRAINT ck_em_arrived     CHECK (status NOT IN ('ARRIVED','IN_TREATMENT','COMPLETED') OR arrived_at IS NOT NULL),
    CONSTRAINT ck_em_treatment   CHECK (status NOT IN ('IN_TREATMENT','COMPLETED') OR treatment_started_at IS NOT NULL),
    CONSTRAINT ck_em_completed   CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
    CONSTRAINT ck_em_doctor_req  CHECK (status NOT IN ('IN_TREATMENT','COMPLETED') OR assigned_doctor_id IS NOT NULL),
    -- renditja kohore
    CONSTRAINT ck_em_time_order CHECK (
        (en_route_at           IS NULL OR en_route_at           >= created_at) AND
        (arrived_at            IS NULL OR arrived_at            >= COALESCE(en_route_at, created_at)) AND
        (treatment_started_at  IS NULL OR treatment_started_at  >= COALESCE(arrived_at, created_at)) AND
        (completed_at          IS NULL OR completed_at          >= COALESCE(treatment_started_at, created_at))
    )
);

-- 2.9 vital_signs ---------------------------------------------------------------
CREATE TABLE vital_signs (
    id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency_id       uuid          NOT NULL,
    recorded_by        uuid          NOT NULL,
    recorded_at        timestamptz   NOT NULL DEFAULT now(),
    heart_rate         smallint,                            -- bpm
    systolic_bp        smallint,                            -- mmHg
    diastolic_bp       smallint,                            -- mmHg
    temperature_c      numeric(4,1),
    spo2               smallint,                            -- %
    respiratory_rate   smallint,                            -- frymë/min
    created_at         timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_vs_hr   CHECK (heart_rate       IS NULL OR heart_rate       BETWEEN 0 AND 300),
    CONSTRAINT ck_vs_sys  CHECK (systolic_bp      IS NULL OR systolic_bp      BETWEEN 0 AND 350),
    CONSTRAINT ck_vs_dia  CHECK (diastolic_bp     IS NULL OR diastolic_bp     BETWEEN 0 AND 250),
    CONSTRAINT ck_vs_temp CHECK (temperature_c    IS NULL OR temperature_c    BETWEEN 25 AND 45),
    CONSTRAINT ck_vs_spo2 CHECK (spo2             IS NULL OR spo2             BETWEEN 0 AND 100),
    CONSTRAINT ck_vs_rr   CHECK (respiratory_rate IS NULL OR respiratory_rate BETWEEN 0 AND 80),
    CONSTRAINT ck_vs_bp_pair  CHECK ((systolic_bp IS NULL) = (diastolic_bp IS NULL)),
    CONSTRAINT ck_vs_bp_order CHECK (systolic_bp IS NULL OR systolic_bp > diastolic_bp),
    CONSTRAINT ck_vs_not_empty CHECK (
        heart_rate IS NOT NULL OR systolic_bp IS NOT NULL OR temperature_c IS NOT NULL
        OR spo2 IS NOT NULL OR respiratory_rate IS NOT NULL
    )
);

-- 2.10 clinical_notes: simptome / shënime + AI me verifikim njerëzor -------------
CREATE TABLE clinical_notes (
    id                  uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency_id        uuid         NOT NULL,
    author_id           uuid         NOT NULL,
    note_type           varchar(20)  NOT NULL DEFAULT 'SYMPTOMS',
    raw_content         text         NOT NULL,              -- teksti/transkriptimi i papërpunuar
    ai_structured_data  jsonb,                              -- propozimi i AI (NULL nëse AI nuk u përdor / dështoi)
    ai_model            varchar(80),
    ai_processed_at     timestamptz,
    verified_data       jsonb,                              -- versioni final i konfirmuar/korrigjuar nga njeriu
    is_verified         boolean      NOT NULL DEFAULT false,
    verified_by         uuid,
    verified_at         timestamptz,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_cn_type CHECK (note_type IN ('SYMPTOMS','TRANSPORT','DOCTOR','OTHER')),
    CONSTRAINT ck_cn_raw_not_blank CHECK (length(btrim(raw_content)) > 0),
    CONSTRAINT ck_cn_verification CHECK (
        (is_verified = true  AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
        OR
        (is_verified = false AND verified_by IS NULL     AND verified_at IS NULL)
    ),
    -- rezultati i AI nuk bëhet përfundimtar pa konfirmim njerëzor
    CONSTRAINT ck_cn_ai_needs_human CHECK (
        NOT is_verified OR ai_structured_data IS NULL OR verified_data IS NOT NULL
    ),
    CONSTRAINT ck_cn_ai_meta CHECK (ai_structured_data IS NULL OR ai_processed_at IS NOT NULL)
);

-- 2.11 treatments ----------------------------------------------------------------
CREATE TABLE treatments (
    id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency_id    uuid          NOT NULL,
    performed_by    uuid          NOT NULL,
    treatment_type  varchar(20)   NOT NULL,
    name            varchar(150)  NOT NULL,
    description     text,
    dosage          varchar(60),
    route           varchar(40),                            -- p.sh. IV, PO, inhalim
    location        varchar(20)   NOT NULL DEFAULT 'EMERGENCY_ROOM',
    performed_at    timestamptz   NOT NULL DEFAULT now(),
    created_at      timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_tr_type CHECK (treatment_type IN ('PROCEDURE','MEDICATION','INTERVENTION','OBSERVATION','OTHER')),
    CONSTRAINT ck_tr_location CHECK (location IN ('AMBULANCE','EMERGENCY_ROOM'))
);

-- 2.12 audit_logs (append-only) --------------------------------------------------
CREATE TABLE audit_logs (
    id            bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    performed_at  timestamptz   NOT NULL DEFAULT now(),
    performed_by  uuid,                                     -- NULL për RFID të panjohur / sistem
    auth_method   varchar(20)   NOT NULL DEFAULT 'SYSTEM',
    action        varchar(30)   NOT NULL,
    entity_type   varchar(40)   NOT NULL,
    entity_id     uuid,
    emergency_id  uuid,                                     -- shkurtore për historikun e një rasti
    old_value     jsonb,
    new_value     jsonb,
    success       boolean       NOT NULL DEFAULT true,
    ip_address    inet,
    device_info   varchar(200),
    details       text,
    CONSTRAINT ck_al_auth_method CHECK (auth_method IN
        ('PASSWORD','FACE_ID','PASSWORD_FACE_ID','RFID','RFID_FACE_ID','SYSTEM')),
    CONSTRAINT ck_al_action CHECK (action IN
        ('LOGIN','LOGIN_FAILED','LOGOUT','RFID_SCAN','FACE_ID_VERIFY','CREATE','UPDATE',
         'STATUS_CHANGE','DOCTOR_ASSIGNED','BED_ASSIGNED','BED_RELEASED','AI_VERIFIED','ACCESS_DENIED'))
);

-- ---------------------------------------------------------------------
-- 3. FOREIGN KEYS  (ON DELETE RESTRICT: historiku mjekësor/auditimi nuk fshihet kurrë)
-- ---------------------------------------------------------------------
ALTER TABLE hospital_zones
    ADD CONSTRAINT fk_zones_head_doctor FOREIGN KEY (head_doctor_id)
        REFERENCES users(id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE beds
    ADD CONSTRAINT fk_beds_zone FOREIGN KEY (zone_id)
        REFERENCES hospital_zones(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE work_schedules
    ADD CONSTRAINT fk_ws_user       FOREIGN KEY (user_id)      REFERENCES users(id)      ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_ws_ambulance  FOREIGN KEY (ambulance_id) REFERENCES ambulances(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_ws_created_by FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE rfid_cards
    ADD CONSTRAINT fk_rfid_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE patients
    ADD CONSTRAINT fk_patients_identified_by FOREIGN KEY (identified_by)
        REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE emergencies
    ADD CONSTRAINT fk_em_patient   FOREIGN KEY (patient_id)               REFERENCES patients(id)   ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_em_ambulance FOREIGN KEY (ambulance_id)             REFERENCES ambulances(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_em_paramedic FOREIGN KEY (created_by_paramedic_id)  REFERENCES users(id)      ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_em_doctor    FOREIGN KEY (assigned_doctor_id)       REFERENCES users(id)      ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_em_bed       FOREIGN KEY (assigned_bed_id)          REFERENCES beds(id)       ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE vital_signs
    ADD CONSTRAINT fk_vs_emergency   FOREIGN KEY (emergency_id) REFERENCES emergencies(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_vs_recorded_by FOREIGN KEY (recorded_by)  REFERENCES users(id)       ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE clinical_notes
    ADD CONSTRAINT fk_cn_emergency   FOREIGN KEY (emergency_id) REFERENCES emergencies(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_cn_author      FOREIGN KEY (author_id)    REFERENCES users(id)       ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_cn_verified_by FOREIGN KEY (verified_by)  REFERENCES users(id)       ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE treatments
    ADD CONSTRAINT fk_tr_emergency    FOREIGN KEY (emergency_id) REFERENCES emergencies(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_tr_performed_by FOREIGN KEY (performed_by) REFERENCES users(id)       ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE audit_logs
    ADD CONSTRAINT fk_al_user      FOREIGN KEY (performed_by) REFERENCES users(id)       ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_al_emergency FOREIGN KEY (emergency_id) REFERENCES emergencies(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------
-- 4. INDEKSET
-- ---------------------------------------------------------------------
-- users
CREATE INDEX idx_users_role_status ON users (role, status);

-- work_schedules: pyetësori i login-it "a është paramediku në turn tani?"
CREATE INDEX idx_ws_user_time      ON work_schedules (user_id, start_time, end_time) WHERE status = 'SCHEDULED';
CREATE INDEX idx_ws_ambulance_time ON work_schedules (ambulance_id, start_time, end_time);

-- rfid_cards: uid ka tashmë indeks përmes uq_rfid_cards_uid
CREATE INDEX idx_rfid_user ON rfid_cards (user_id);

-- ambulances / beds / zones
CREATE INDEX idx_ambulances_status ON ambulances (status);
CREATE INDEX idx_beds_zone_status  ON beds (zone_id, status);
CREATE INDEX idx_zones_head_doctor ON hospital_zones (head_doctor_id);

-- patients
CREATE INDEX idx_patients_name ON patients (lower(last_name), lower(first_name));
CREATE INDEX idx_patients_unidentified ON patients (created_at DESC) WHERE is_unidentified = true;

-- emergencies
CREATE INDEX idx_em_status_priority ON emergencies (status, priority, created_at DESC);
CREATE INDEX idx_em_active          ON emergencies (priority, created_at DESC) WHERE status <> 'COMPLETED';
CREATE INDEX idx_em_patient         ON emergencies (patient_id);
CREATE INDEX idx_em_ambulance       ON emergencies (ambulance_id);
CREATE INDEX idx_em_paramedic       ON emergencies (created_by_paramedic_id);
CREATE INDEX idx_em_doctor          ON emergencies (assigned_doctor_id);
CREATE INDEX idx_em_bed             ON emergencies (assigned_bed_id);
CREATE INDEX idx_em_created_at      ON emergencies (created_at DESC);
-- rregullat e biznesit si unique të pjesshëm:
CREATE UNIQUE INDEX uq_em_one_active_per_bed     ON emergencies (assigned_bed_id)
    WHERE assigned_bed_id IS NOT NULL AND status <> 'COMPLETED';
CREATE UNIQUE INDEX uq_em_one_active_per_patient ON emergencies (patient_id)
    WHERE status <> 'COMPLETED';
CREATE UNIQUE INDEX uq_em_one_inbound_per_ambulance ON emergencies (ambulance_id)
    WHERE status IN ('CREATED','EN_ROUTE');

-- vital_signs / notes / treatments
CREATE INDEX idx_vs_emergency_time ON vital_signs (emergency_id, recorded_at DESC);
CREATE INDEX idx_vs_recorded_by    ON vital_signs (recorded_by);
CREATE INDEX idx_cn_emergency_time ON clinical_notes (emergency_id, created_at DESC);
CREATE INDEX idx_cn_author         ON clinical_notes (author_id);
CREATE INDEX idx_cn_pending_review ON clinical_notes (created_at) WHERE ai_structured_data IS NOT NULL AND is_verified = false;
CREATE INDEX idx_cn_ai_gin         ON clinical_notes USING gin (ai_structured_data jsonb_path_ops);
CREATE INDEX idx_tr_emergency_time ON treatments (emergency_id, performed_at DESC);
CREATE INDEX idx_tr_performed_by   ON treatments (performed_by);

-- audit_logs (append-only => BRIN për kohën)
CREATE INDEX idx_al_entity    ON audit_logs (entity_type, entity_id, performed_at DESC);
CREATE INDEX idx_al_user      ON audit_logs (performed_by, performed_at DESC);
CREATE INDEX idx_al_emergency ON audit_logs (emergency_id, performed_at);
CREATE INDEX idx_al_time_brin ON audit_logs USING brin (performed_at);

-- ---------------------------------------------------------------------
-- 5. TRIGGER-AT
-- ---------------------------------------------------------------------
-- 5.1 updated_at automatik
CREATE TRIGGER trg_users_updated_at          BEFORE UPDATE ON users          FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_ambulances_updated_at     BEFORE UPDATE ON ambulances     FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_zones_updated_at          BEFORE UPDATE ON hospital_zones FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_beds_updated_at           BEFORE UPDATE ON beds           FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_work_schedules_updated_at BEFORE UPDATE ON work_schedules FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_patients_updated_at       BEFORE UPDATE ON patients       FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_emergencies_updated_at    BEFORE UPDATE ON emergencies    FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_clinical_notes_updated_at BEFORE UPDATE ON clinical_notes FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- 5.2 vetëm PARAMEDIC mund të ketë turn pune
CREATE OR REPLACE FUNCTION fn_validate_work_schedule() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND role = 'PARAMEDIC') THEN
        RAISE EXCEPTION 'work_schedules.user_id duhet të jetë përdorues me rolin PARAMEDIC (id=%)', NEW.user_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_work_schedules_validate BEFORE INSERT OR UPDATE OF user_id ON work_schedules
    FOR EACH ROW EXECUTE FUNCTION fn_validate_work_schedule();

-- 5.3 vetëm HEAD_DOCTOR mund të jetë përgjegjës i sallës
CREATE OR REPLACE FUNCTION fn_validate_zone_head() RETURNS trigger AS $$
BEGIN
    IF NEW.head_doctor_id IS NOT NULL AND
       NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.head_doctor_id AND role = 'HEAD_DOCTOR') THEN
        RAISE EXCEPTION 'hospital_zones.head_doctor_id duhet të ketë rolin HEAD_DOCTOR (id=%)', NEW.head_doctor_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_zones_validate_head BEFORE INSERT OR UPDATE OF head_doctor_id ON hospital_zones
    FOR EACH ROW EXECUTE FUNCTION fn_validate_zone_head();

-- 5.4 emergencies: rolet e personelit + tranzicioni vetëm përpara i statusit
CREATE OR REPLACE FUNCTION fn_validate_emergency() RETURNS trigger AS $$
DECLARE
    order_arr text[] := ARRAY['CREATED','EN_ROUTE','ARRIVED','IN_TREATMENT','COMPLETED'];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.created_by_paramedic_id AND role = 'PARAMEDIC') THEN
        RAISE EXCEPTION 'created_by_paramedic_id duhet të jetë PARAMEDIC (id=%)', NEW.created_by_paramedic_id
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.assigned_doctor_id IS NOT NULL AND
       NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.assigned_doctor_id AND role IN ('DOCTOR','HEAD_DOCTOR')) THEN
        RAISE EXCEPTION 'assigned_doctor_id duhet të jetë DOCTOR ose HEAD_DOCTOR (id=%)', NEW.assigned_doctor_id
            USING ERRCODE = 'check_violation';
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.status <> OLD.status THEN
        IF array_position(order_arr, NEW.status::text) <> array_position(order_arr, OLD.status::text) + 1 THEN
            RAISE EXCEPTION 'Tranzicion i palejuar i statusit: % -> %', OLD.status, NEW.status
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_emergencies_validate BEFORE INSERT OR UPDATE ON emergencies
    FOR EACH ROW EXECUTE FUNCTION fn_validate_emergency();

-- 5.5 audit_logs i pandryshueshëm (vetëm INSERT)
CREATE OR REPLACE FUNCTION fn_audit_immutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs është append-only: % nuk lejohet', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION fn_audit_immutable();

-- ---------------------------------------------------------------------
-- 6. KOMENTE (dokumentim brenda databazës)
-- ---------------------------------------------------------------------
COMMENT ON COLUMN users.face_id_public_key IS 'Çelësi publik i lidhur me pajisjen; NUK ruhet template/imazh biometrik.';
COMMENT ON COLUMN users.face_id_required   IS 'E derivuar nga roli: PARAMEDIC dhe HEAD_DOCTOR autentifikohen me Face ID.';
COMMENT ON TABLE  work_schedules           IS 'Mobile login lejohet vetëm kur ekziston turn SCHEDULED me start_time <= now() < end_time.';
COMMENT ON TABLE  audit_logs               IS 'Append-only. UPDATE/DELETE bllokohen me trigger.';
COMMENT ON COLUMN clinical_notes.verified_data IS 'Rezultati final i konfirmuar nga njeriu; AI propozon, personeli vendos.';

