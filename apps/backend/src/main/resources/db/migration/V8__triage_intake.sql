-- Walk-in / ambulance triage. Does not rewrite V1–V7.
-- Adds origin + URGENT/STABLE priority, a WALK-IN desk ambulance, and team chat table.

ALTER TABLE emergencies
    ADD COLUMN IF NOT EXISTS origin varchar(20) NOT NULL DEFAULT 'AMBULANCE';

ALTER TABLE emergencies DROP CONSTRAINT IF EXISTS ck_em_origin;
ALTER TABLE emergencies
    ADD CONSTRAINT ck_em_origin CHECK (origin IN ('AMBULANCE', 'WALK_IN'));

ALTER TABLE emergencies DROP CONSTRAINT IF EXISTS ck_em_priority;
ALTER TABLE emergencies
    ADD CONSTRAINT ck_em_priority CHECK (priority IN (
        'CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'URGENT', 'STABLE'
    ));

INSERT INTO ambulances (id, vehicle_code, plate_number, model, status)
VALUES (
    '20000000-0000-0000-0000-0000000000aa',
    'WALK-IN',
    'WALK IN',
    'ER triage desk',
    'AVAILABLE'
)
ON CONFLICT (vehicle_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS team_messages (
    id           uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id    uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    body         text         NOT NULL,
    target       varchar(20)  NOT NULL DEFAULT 'ALL',
    created_at   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_team_msg_body CHECK (length(btrim(body)) > 0),
    CONSTRAINT ck_team_msg_target CHECK (target IN ('ALL', 'ER-A', 'ER-B', 'TRAUMA', 'ICU', 'TRIAGE'))
);
CREATE INDEX IF NOT EXISTS idx_team_messages_created ON team_messages (created_at DESC);

COMMENT ON TABLE team_messages IS 'ER team chat / broadcasts. Clinical notes stay on clinical_notes.';

-- Walk-in and ER-desk ambulance intake are created by doctors/admin, not a paramedic.
CREATE OR REPLACE FUNCTION fn_validate_emergency() RETURNS trigger AS $$
DECLARE
    order_arr text[] := ARRAY['CREATED','EN_ROUTE','ARRIVED','IN_TREATMENT','COMPLETED'];
    creator_role varchar(20);
BEGIN
    SELECT role INTO creator_role FROM users WHERE id = NEW.created_by_paramedic_id;
    IF creator_role IS NULL OR creator_role NOT IN ('PARAMEDIC', 'HEAD_DOCTOR', 'DOCTOR', 'ADMIN') THEN
        RAISE EXCEPTION 'created_by_paramedic_id duhet të jetë PARAMEDIC, HEAD_DOCTOR, DOCTOR ose ADMIN (id=%)',
            NEW.created_by_paramedic_id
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
