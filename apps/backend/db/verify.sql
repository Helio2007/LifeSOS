-- Verification for the canonical UUID schema (after Flyway V1–V3).
-- Expected 12 tables; seed 02+03 row counts: users 7, ambulances 3, hospital_zones 2,
-- beds 6, work_schedules 4, rfid_cards 5, patients 3, emergencies 1, vital_signs 3,
-- clinical_notes 2, treatments 4. audit_logs is 11 after seed 03.
SELECT 'users' AS tabela, count(*) AS rreshta FROM users UNION ALL
SELECT 'ambulances', count(*) FROM ambulances UNION ALL
SELECT 'hospital_zones', count(*) FROM hospital_zones UNION ALL
SELECT 'beds', count(*) FROM beds UNION ALL
SELECT 'work_schedules', count(*) FROM work_schedules UNION ALL
SELECT 'rfid_cards', count(*) FROM rfid_cards UNION ALL
SELECT 'patients', count(*) FROM patients UNION ALL
SELECT 'emergencies', count(*) FROM emergencies UNION ALL
SELECT 'vital_signs', count(*) FROM vital_signs UNION ALL
SELECT 'clinical_notes', count(*) FROM clinical_notes UNION ALL
SELECT 'treatments', count(*) FROM treatments UNION ALL
SELECT 'audit_logs', count(*) FROM audit_logs
ORDER BY 1;
