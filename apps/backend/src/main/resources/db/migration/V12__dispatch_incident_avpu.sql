-- Interactive Admin dispatch: incident type on the case, AVPU on vitals.
-- V1–V11 are not edited.

ALTER TABLE emergencies
    ADD COLUMN IF NOT EXISTS incident_type varchar(80);

ALTER TABLE vital_signs
    ADD COLUMN IF NOT EXISTS consciousness varchar(8);

ALTER TABLE vital_signs DROP CONSTRAINT IF EXISTS ck_vs_avpu;
ALTER TABLE vital_signs
    ADD CONSTRAINT ck_vs_avpu CHECK (
        consciousness IS NULL OR consciousness IN ('A', 'V', 'P', 'U')
    );
