-- =====================================================================
-- LifeSOS - skema e databazës (PostgreSQL 15+, e testuar në PostgreSQL 17 / Supabase)
-- Flyway: V1__init.sql. Ekzekutohet në një databazë BOSHE.
-- 12 tabela, të krijuara sipas varësisë (prindërit para fëmijëve).
--
-- Konventat
--   * id: BIGSERIAL (PK), FK: BIGINT. JPA: @GeneratedValue(strategy = IDENTITY), Long.
--   * "enum": VARCHAR + CHECK (col IN (...)). JPA: @Enumerated(EnumType.STRING).
--   * kohët: TIMESTAMPTZ (ruhen në UTC, aplikacionet i shfaqin në orën lokale).
--   * NUMERIC -> java.math.BigDecimal (jo Double).
--   * FK: ON DELETE RESTRICT kudo. Asgjë mjekësore nuk fshihet:
--     çaktivizojmë (users.active, rfid_cards.status) ose anulojmë (emergencies.status).
--   * Logjika e biznesit (turnet, tranzicionet e statuseve, sinkronizimi i shtretërve
--     dhe ambulancave) bëhet në Spring Boot, jo këtu. DB-ja ruan vetëm rregullat
--     që mund të verifikohen brenda një rreshti ose me indeks unik.
-- =====================================================================

-- 1. departments ------------------------------------------------------
-- Departamentet e spitalit. Prind i dhomave; destinacion i emergjencave; "shtëpia" e mjekëve.
CREATE TABLE departments (
    id      BIGSERIAL    PRIMARY KEY,
    name    VARCHAR(100) NOT NULL UNIQUE,
    code    VARCHAR(10)  NOT NULL UNIQUE,                 -- ER, CARD, ICU (prefiks i numrave të dhomave)
    floor   SMALLINT     NOT NULL DEFAULT 0,              -- 0 = përdhesë, negativ = bodrum
    CONSTRAINT chk_departments_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT chk_departments_code_format    CHECK (code ~ '^[A-Z]{2,10}$'),   -- vetëm shkronja të mëdha
    CONSTRAINT chk_departments_floor_range    CHECK (floor BETWEEN -5 AND 50)
);

-- 2. rooms -------------------------------------------------------------
-- Dhomat brenda një departamenti (p.sh. ER-101).
CREATE TABLE rooms (
    id             BIGSERIAL   PRIMARY KEY,
    department_id  BIGINT      NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    room_number    VARCHAR(20) NOT NULL UNIQUE,
    type           VARCHAR(20) NOT NULL,                  -- përdorimi i dhomës
    CONSTRAINT chk_rooms_number_not_blank CHECK (btrim(room_number) <> ''),
    CONSTRAINT chk_rooms_type CHECK (type IN ('TRIAGE','TREATMENT','OPERATING','WARD','ICU'))
);

-- 3. beds --------------------------------------------------------------
-- Shtretërit brenda një dhome. Pacienti në shtrat = emergjenca e hapur me atë bed_id.
-- Statusin e ndryshon backend-i (assign, close) dhe admini (pastruar).
CREATE TABLE beds (
    id        BIGSERIAL   PRIMARY KEY,
    room_id   BIGINT      NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    bed_code  VARCHAR(25) NOT NULL UNIQUE,                -- p.sh. ER-101-A
    type      VARCHAR(20) NOT NULL DEFAULT 'STANDARD',
    status    VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    CONSTRAINT chk_beds_code_not_blank CHECK (btrim(bed_code) <> ''),
    CONSTRAINT chk_beds_type   CHECK (type   IN ('STANDARD','ICU','STRETCHER','OBSERVATION')),
    CONSTRAINT chk_beds_status CHECK (status IN ('AVAILABLE','OCCUPIED','NEEDS_CLEANING','OUT_OF_SERVICE'))
);

-- 4. specialties -------------------------------------------------------
-- Specialitetet mjekësore të mjekëve.
CREATE TABLE specialties (
    id    BIGSERIAL    PRIMARY KEY,
    name  VARCHAR(100) NOT NULL UNIQUE,
    CONSTRAINT chk_specialties_name_not_blank CHECK (btrim(name) <> '')
);

-- 5. users -------------------------------------------------------------
-- Të gjithë ata që bëjnë login: paramedikë, mjekë, administratorë.
-- Nuk fshihet kurrë: active = FALSE nuk lejon login.
CREATE TABLE users (
    id             BIGSERIAL    PRIMARY KEY,
    full_name      VARCHAR(120) NOT NULL,
    username       VARCHAR(50)  NOT NULL UNIQUE,          -- shkronja të vogla, p.sh. dr.dervishi
    password_hash  VARCHAR(100) NOT NULL,                 -- vetëm BCrypt, kurrë fjalëkalimi i hapur
    role           VARCHAR(20)  NOT NULL,                 -- përcakton aplikacionin dhe lejet
    department_id  BIGINT       NULL REFERENCES departments(id) ON DELETE RESTRICT,
    specialty_id   BIGINT       NULL REFERENCES specialties(id) ON DELETE RESTRICT,
    active         BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_users_full_name_not_blank CHECK (btrim(full_name) <> ''),
    CONSTRAINT chk_users_username_format     CHECK (username ~ '^[a-z0-9._]{3,50}$'),
    CONSTRAINT chk_users_password_is_bcrypt  CHECK (password_hash ~ '^\$2[aby]\$[0-9]{2}\$.{53}$'),
    CONSTRAINT chk_users_role CHECK (role IN ('PARAMEDIC','DOCTOR','HOSPITAL_ADMIN')),
    -- mjeku DUHET të ketë departament (specialiteti opsional); të tjerët nuk kanë asnjërin
    CONSTRAINT chk_users_doctor_fields CHECK (
        (role = 'DOCTOR'  AND department_id IS NOT NULL)
     OR (role <> 'DOCTOR' AND department_id IS NULL AND specialty_id IS NULL)
    )
);

-- 6. rfid_cards --------------------------------------------------------
-- Kartat që mjekët afrojnë te terminali desktop. Vetëm kartat ACTIVE lejojnë login.
CREATE TABLE rfid_cards (
    id       BIGSERIAL   PRIMARY KEY,
    uid      VARCHAR(32) NOT NULL UNIQUE,
    user_id  BIGINT      NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status   VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    -- backend-i e ruan UID si hex me shkronja të mëdha, pa hapësira/dy pika, p.sh. 04A1B2C3
    CONSTRAINT chk_rfid_uid_format CHECK (uid ~ '^[0-9A-F]{4,32}$'),
    CONSTRAINT chk_rfid_status     CHECK (status IN ('ACTIVE','INACTIVE'))
);

-- 7. ambulances (para shifts dhe emergencies, që e referojnë) ----------
-- Flota e ambulancave, vetëm me pozicionin e fundit GPS (pa histori).
CREATE TABLE ambulances (
    id                   BIGSERIAL    PRIMARY KEY,
    plate_number         VARCHAR(15)  NOT NULL UNIQUE,
    status               VARCHAR(10)  NOT NULL DEFAULT 'AVAILABLE',
    latitude             NUMERIC(9,6) NULL,               -- Tirana ~41.33
    longitude            NUMERIC(9,6) NULL,               -- Tirana ~19.82
    location_updated_at  TIMESTAMPTZ  NULL,
    CONSTRAINT chk_amb_plate_format CHECK (plate_number ~ '^[A-Z0-9 -]{4,15}$'),
    CONSTRAINT chk_amb_status       CHECK (status IN ('AVAILABLE','BUSY','OFFLINE')),
    CONSTRAINT chk_amb_latitude     CHECK (latitude  BETWEEN -90  AND 90),
    CONSTRAINT chk_amb_longitude    CHECK (longitude BETWEEN -180 AND 180),
    -- pozicioni është "ose gjithçka ose asgjë": lat + lng + koha bashkë, ose të tria NULL
    CONSTRAINT chk_amb_position_complete CHECK (
        (latitude IS NULL AND longitude IS NULL AND location_updated_at IS NULL)
     OR (latitude IS NOT NULL AND longitude IS NOT NULL AND location_updated_at IS NOT NULL)
    )
);

-- 8. shifts --------------------------------------------------------------
-- Koha e punës. Turni i paramedikut = në ambulancë; turni i mjekut = në departament.
-- Adminët nuk kanë turne. Mbivendosjen dhe login-in brenda turnit i kontrollon backend-i.
CREATE TABLE shifts (
    id             BIGSERIAL   PRIMARY KEY,
    user_id        BIGINT      NOT NULL REFERENCES users(id)       ON DELETE RESTRICT,
    department_id  BIGINT      NULL     REFERENCES departments(id) ON DELETE RESTRICT,
    ambulance_id   BIGINT      NULL     REFERENCES ambulances(id)  ON DELETE RESTRICT,
    start_time     TIMESTAMPTZ NOT NULL,
    end_time       TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_shifts_end_after_start CHECK (end_time > start_time),
    -- saktësisht njëra: departament (turn mjeku) OSE ambulancë (turn paramediku)
    CONSTRAINT chk_shifts_one_place CHECK ((department_id IS NULL) <> (ambulance_id IS NULL))
);

-- 9. patients ------------------------------------------------------------
-- Personi që po ndihmohet. Mund të jetë i panjohur në fillim.
CREATE TABLE patients (
    id          BIGSERIAL   PRIMARY KEY,
    first_name  VARCHAR(60) NOT NULL DEFAULT 'Unknown',   -- 'Unknown' derisa të identifikohet
    last_name   VARCHAR(60) NULL,
    gender      VARCHAR(10) NOT NULL DEFAULT 'UNKNOWN',
    approx_age  SMALLINT    NULL,                         -- mosha e përafërt në vite
    CONSTRAINT chk_patients_first_name_not_blank CHECK (btrim(first_name) <> ''),
    CONSTRAINT chk_patients_gender CHECK (gender IN ('M','F','UNKNOWN')),
    CONSTRAINT chk_patients_age    CHECK (approx_age BETWEEN 0 AND 120)
);

-- 10. emergencies --------------------------------------------------------
-- Tabela qendrore: një rresht për çdo rast emergjence.
CREATE TABLE emergencies (
    id             BIGSERIAL     PRIMARY KEY,
    patient_id     BIGINT        NOT NULL REFERENCES patients(id)    ON DELETE RESTRICT,
    ambulance_id   BIGINT        NOT NULL REFERENCES ambulances(id)  ON DELETE RESTRICT,  -- nga turni i paramedikut
    created_by     BIGINT        NOT NULL REFERENCES users(id)       ON DELETE RESTRICT,  -- paramediku (nga JWT)
    department_id  BIGINT        NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,  -- departamenti që merr alarmin
    bed_id         BIGINT        NULL     REFERENCES beds(id)        ON DELETE RESTRICT,  -- NULL derisa pacienti pranohet
    doctor_id      BIGINT        NULL     REFERENCES users(id)       ON DELETE RESTRICT,  -- mjeku përgjegjës
    priority       VARCHAR(10)   NOT NULL,
    status         VARCHAR(15)   NOT NULL DEFAULT 'CREATED',
    symptoms       VARCHAR(2000) NOT NULL,
    notes          VARCHAR(4000) NULL,                   -- shënime të lira; arsyeja e anulimit shtohet këtu
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    closed_at      TIMESTAMPTZ   NULL,
    CONSTRAINT chk_em_priority CHECK (priority IN ('CRITICAL','URGENT','STABLE')),
    CONSTRAINT chk_em_status   CHECK (status IN ('CREATED','EN_ROUTE','ARRIVED','IN_TREATMENT','COMPLETED','CANCELLED')),
    CONSTRAINT chk_em_symptoms_not_blank CHECK (btrim(symptoms) <> ''),
    CONSTRAINT chk_em_closed_after_created CHECK (closed_at IS NULL OR closed_at >= created_at),
    -- closed_at vendoset saktësisht kur rasti është final (COMPLETED ose CANCELLED)
    CONSTRAINT chk_em_closed_matches_status CHECK ((status IN ('COMPLETED','CANCELLED')) = (closed_at IS NOT NULL)),
    -- një rast në trajtim ose i përfunduar duhet të ketë mjek përgjegjës
    CONSTRAINT chk_em_doctor_when_treated CHECK (status NOT IN ('IN_TREATMENT','COMPLETED') OR doctor_id IS NOT NULL)
);

-- 11. vital_signs --------------------------------------------------------
-- Matjet gjatë kohës për një rast. Çdo vlerë është opsionale, por të paktën një kërkohet.
CREATE TABLE vital_signs (
    id            BIGSERIAL    PRIMARY KEY,
    emergency_id  BIGINT       NOT NULL REFERENCES emergencies(id) ON DELETE RESTRICT,
    heart_rate    SMALLINT     NULL,                     -- rrahje/minutë
    bp_systolic   SMALLINT     NULL,                     -- mmHg (numri i sipërm)
    bp_diastolic  SMALLINT     NULL,                     -- mmHg (numri i poshtëm)
    temperature   NUMERIC(4,1) NULL,                     -- °C, një decimal
    spo2          SMALLINT     NULL,                     -- ngopja me oksigjen në %
    recorded_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_vs_heart_rate   CHECK (heart_rate   BETWEEN 20 AND 250),
    CONSTRAINT chk_vs_bp_systolic  CHECK (bp_systolic  BETWEEN 50 AND 260),
    CONSTRAINT chk_vs_bp_diastolic CHECK (bp_diastolic BETWEEN 30 AND 160),
    CONSTRAINT chk_vs_temperature  CHECK (temperature  BETWEEN 30.0 AND 45.0),
    CONSTRAINT chk_vs_spo2         CHECK (spo2         BETWEEN 50 AND 100),
    -- tensioni jepet si çift dhe sistolik duhet të jetë më i lartë
    CONSTRAINT chk_vs_bp_pair      CHECK ((bp_systolic IS NULL) = (bp_diastolic IS NULL)),
    CONSTRAINT chk_vs_bp_order     CHECK (bp_systolic IS NULL OR bp_systolic > bp_diastolic),
    -- një matje krejt e zbrazët nuk ka vlerë
    CONSTRAINT chk_vs_not_empty    CHECK (num_nonnulls(heart_rate, bp_systolic, temperature, spo2) >= 1)
);

-- 12. treatments ---------------------------------------------------------
-- Çfarë ka bërë mjeku për një rast.
CREATE TABLE treatments (
    id            BIGSERIAL     PRIMARY KEY,
    emergency_id  BIGINT        NOT NULL REFERENCES emergencies(id) ON DELETE RESTRICT,
    doctor_id     BIGINT        NOT NULL REFERENCES users(id)       ON DELETE RESTRICT,  -- mjeku që e kreu (thirrësi)
    description   VARCHAR(1000) NOT NULL,
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_tr_description_not_blank CHECK (btrim(description) <> '')
);

-- =====================================================================
-- Indekset
-- PK dhe kolonat UNIQUE indeksohen automatikisht; PostgreSQL NUK indekson FK vetë,
-- ndaj shtojmë ato sipas të cilave kërkojmë.
-- =====================================================================
CREATE INDEX idx_rooms_department        ON rooms (department_id);                         -- dhomat e një departamenti
CREATE INDEX idx_beds_room               ON beds (room_id);                                -- shtretërit e një dhome
CREATE INDEX idx_shifts_user_time        ON shifts (user_id, start_time, end_time);        -- kontrolli i login-it
CREATE INDEX idx_shifts_department_time  ON shifts (department_id, start_time, end_time);  -- kush është në turn tani
CREATE INDEX idx_shifts_ambulance        ON shifts (ambulance_id);                         -- ekuipazhi i ambulancës
CREATE INDEX idx_emergencies_status      ON emergencies (status);                          -- lista e emergjencave aktive
CREATE INDEX idx_emergencies_dept_status ON emergencies (department_id, status);           -- dashboard i departamentit
CREATE INDEX idx_emergencies_ambulance   ON emergencies (ambulance_id);                    -- rastet e paramedikut
CREATE INDEX idx_emergencies_patient     ON emergencies (patient_id);                      -- historiku i pacientit
CREATE INDEX idx_vital_signs_emergency   ON vital_signs (emergency_id, recorded_at);       -- matjet e një rasti
CREATE INDEX idx_treatments_emergency    ON treatments (emergency_id);                     -- trajtimet e një rasti

-- Indekse unikë të pjesshëm = rregulla biznesi që DB-ja i garanton vetë
-- një kartë ACTIVE për përdorues (kartat e vjetra INACTIVE lejohen)
CREATE UNIQUE INDEX uq_rfid_one_active_per_user ON rfid_cards (user_id) WHERE status = 'ACTIVE';
-- një emergjencë e HAPUR për shtrat (rastet e mbyllura e mbajnë bed_id si histori)
CREATE UNIQUE INDEX uq_emergencies_open_bed ON emergencies (bed_id) WHERE bed_id IS NOT NULL AND closed_at IS NULL;
