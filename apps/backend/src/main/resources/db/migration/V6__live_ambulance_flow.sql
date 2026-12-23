-- Live ambulance GPS, reserved beds, and admin announcements.
-- Additive. Does not rewrite V1–V5.
-- assigned_bed_id already exists on emergencies (nullable).

ALTER TABLE beds DROP CONSTRAINT ck_beds_status;
ALTER TABLE beds
    ADD CONSTRAINT ck_beds_status CHECK (status IN (
        'AVAILABLE', 'RESERVED', 'OCCUPIED', 'NEEDS_CLEANING', 'OUT_OF_SERVICE'
    ));

CREATE TABLE ambulance_locations (
    id            uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    ambulance_id  uuid          NOT NULL REFERENCES ambulances (id) ON DELETE RESTRICT,
    latitude      numeric(9,6)  NOT NULL,
    longitude     numeric(9,6)  NOT NULL,
    speed_kmh     numeric(6,2),
    heading_deg   numeric(6,2),
    recorded_at   timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_aloc_lat CHECK (latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_aloc_lon CHECK (longitude BETWEEN -180 AND 180),
    CONSTRAINT ck_aloc_speed CHECK (speed_kmh IS NULL OR speed_kmh BETWEEN 0 AND 200)
);
CREATE INDEX idx_aloc_ambulance_time ON ambulance_locations (ambulance_id, recorded_at DESC);

CREATE TABLE announcements (
    id           uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    severity     varchar(20)  NOT NULL,
    target       varchar(20)  NOT NULL DEFAULT 'ALL',
    body         text         NOT NULL,
    created_by   uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_ann_severity CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
    CONSTRAINT ck_ann_body CHECK (length(btrim(body)) > 0)
);
CREATE INDEX idx_ann_created ON announcements (created_at DESC);

COMMENT ON TABLE ambulance_locations IS
    'GPS history. Latest point is also cached in the API and copied onto ambulances.latitude/longitude.';
COMMENT ON TABLE announcements IS
    'Admin broadcasts. Medical moves/status stay HEAD_DOCTOR-only.';
