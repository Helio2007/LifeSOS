-- Verifikim pas V1 + V2 (ekzekuto manualisht në Supabase SQL Editor; NUK është migrim Flyway).
-- Pritet: 12 rreshta; numrat e rreshtave: 3, 6, 10, 3, 7, 4, 3, 6, 4, 2, 5, 3.
SELECT 'departments' AS tabela, count(*) AS rreshta FROM departments UNION ALL
SELECT 'rooms',        count(*) FROM rooms        UNION ALL
SELECT 'beds',         count(*) FROM beds         UNION ALL
SELECT 'specialties',  count(*) FROM specialties  UNION ALL
SELECT 'users',        count(*) FROM users        UNION ALL
SELECT 'rfid_cards',   count(*) FROM rfid_cards   UNION ALL
SELECT 'ambulances',   count(*) FROM ambulances   UNION ALL
SELECT 'shifts',       count(*) FROM shifts       UNION ALL
SELECT 'patients',     count(*) FROM patients     UNION ALL
SELECT 'emergencies',  count(*) FROM emergencies  UNION ALL
SELECT 'vital_signs',  count(*) FROM vital_signs  UNION ALL
SELECT 'treatments',   count(*) FROM treatments;
