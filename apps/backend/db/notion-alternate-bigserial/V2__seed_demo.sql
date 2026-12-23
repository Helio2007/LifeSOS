-- =====================================================================
-- LifeSOS - të dhëna demo (persona, targa dhe UID kartash FIKTIVE)
-- Flyway: V2__seed_demo.sql, pas V1__init.sql. Ekzekutohet një herë në databazë bosh.
--
-- !!! FJALËKALIMET DEMO !!!
-- Të gjithë përdoruesit kanë të njëjtin hash BCrypt (cost 10) të fjalëkalimit:
--   LifeSOS-demo-2026
-- Hash-i punon me BCryptPasswordEncoder të Spring, por është PLACEHOLDER:
-- mos e përdor në sistem real. Për të krijuar tëndin:
--   new BCryptPasswordEncoder().encode("fjalekalimi")
--
-- UID-të RFID janë placeholder: zëvendësoji me UID-të e kartave reale
-- (afro kartën te lexuesi dhe kopjo kodin që shkruan).
--
-- Turnet krijohen për SOT (ora e Tiranës), ndaj demo punon në çdo ditë.
-- Rreshtat lidhen me njëri-tjetrin përmes kodeve unike (code, username, plate),
-- jo me ID të fiksuara.
-- =====================================================================

BEGIN;

-- 1. departments: 3 departamente
INSERT INTO departments (name, code, floor) VALUES
  ('Emergency',           'ER',   0),
  ('Cardiology',          'CARD', 2),
  ('Intensive Care Unit', 'ICU',  3);

-- 2. rooms: 6 dhoma, lidhur me departamentin përmes code
INSERT INTO rooms (department_id, room_number, type)
SELECT d.id, r.room_number, r.type
FROM (VALUES
  ('ER',   'ER-101',   'TRIAGE'),
  ('ER',   'ER-102',   'TREATMENT'),
  ('ER',   'ER-103',   'OPERATING'),
  ('CARD', 'CARD-201', 'WARD'),
  ('CARD', 'CARD-202', 'TREATMENT'),
  ('ICU',  'ICU-301',  'ICU')
) AS r(dept_code, room_number, type)
JOIN departments d ON d.code = r.dept_code;

-- 3. beds: 10 shtretër, lidhur me dhomën përmes room_number
INSERT INTO beds (room_id, bed_code, type, status)
SELECT rm.id, b.bed_code, b.type, b.status
FROM (VALUES
  ('ER-101',   'ER-101-A',   'STRETCHER',   'AVAILABLE'),
  ('ER-101',   'ER-101-B',   'STANDARD',    'AVAILABLE'),
  ('ER-102',   'ER-102-A',   'STANDARD',    'OCCUPIED'),        -- këtu është emergjenca #1
  ('ER-102',   'ER-102-B',   'OBSERVATION', 'NEEDS_CLEANING'),
  ('ER-103',   'ER-103-A',   'STANDARD',    'AVAILABLE'),
  ('CARD-201', 'CARD-201-A', 'STANDARD',    'AVAILABLE'),
  ('CARD-201', 'CARD-201-B', 'STANDARD',    'AVAILABLE'),
  ('CARD-202', 'CARD-202-A', 'OBSERVATION', 'OUT_OF_SERVICE'),
  ('ICU-301',  'ICU-301-A',  'ICU',         'AVAILABLE'),
  ('ICU-301',  'ICU-301-B',  'ICU',         'AVAILABLE')
) AS b(room_number, bed_code, type, status)
JOIN rooms rm ON rm.room_number = b.room_number;

-- 4. specialties: 3 specialitete
INSERT INTO specialties (name) VALUES
  ('Emergency medicine'),
  ('Cardiology'),
  ('Intensive care');

-- 5. users: 1 admin, 3 mjekë, 3 paramedikë (fjalëkalimi: LifeSOS-demo-2026, shih kokën)
-- Admini dhe paramedikët nuk kanë departament/specialitet (LEFT JOIN jep NULL).
INSERT INTO users (full_name, username, password_hash, role, department_id, specialty_id, active)
SELECT u.full_name, u.username,
       '$2a$10$QH0XWOnBcaO9.9Wp2Nai1uwa.Jd9WmWOKqOp3Nq.TOY8Mu5B.uHs.',   -- HASH DEMO, PLACEHOLDER
       u.role, d.id, s.id, TRUE
FROM (VALUES
  ('Anila Toska',        'admin',       'HOSPITAL_ADMIN', NULL,   NULL),
  ('Dr. Elira Dervishi', 'dr.dervishi', 'DOCTOR',         'ER',   'Emergency medicine'),
  ('Dr. Gentian Shehu',  'dr.shehu',    'DOCTOR',         'CARD', 'Cardiology'),
  ('Dr. Mirela Kola',    'dr.kola',     'DOCTOR',         'ICU',  'Intensive care'),
  ('Ardit Leka',         'para.leka',   'PARAMEDIC',      NULL,   NULL),
  ('Besa Marku',         'para.marku',  'PARAMEDIC',      NULL,   NULL),
  ('Dritan Gjoka',       'para.gjoka',  'PARAMEDIC',      NULL,   NULL)
) AS u(full_name, username, role, dept_code, specialty)
LEFT JOIN departments d ON d.code = u.dept_code
LEFT JOIN specialties s ON s.name = u.specialty;

-- 6. rfid_cards: 4 karta (mjekët bëjnë login në desktop me kartë)
INSERT INTO rfid_cards (uid, user_id, status)
SELECT c.uid, us.id, c.status
FROM (VALUES
  ('04A1B2C3', 'dr.dervishi', 'ACTIVE'),
  ('04D4E5F6', 'dr.shehu',    'ACTIVE'),
  ('0407A8B9', 'dr.kola',     'ACTIVE'),
  ('04FFEE01', 'dr.dervishi', 'INACTIVE')    -- kartë e vjetër e humbur, mbahet si histori
) AS c(uid, username, status)
JOIN users us ON us.username = c.username;

-- 7. ambulances: 3 ambulanca me pozicione në Tiranë
INSERT INTO ambulances (plate_number, status, latitude, longitude, location_updated_at) VALUES
  ('AA 101 SOS', 'AVAILABLE', 41.327500, 19.818700, now() - interval '1 minute'),    -- afër Sheshit Skënderbej
  ('AA 202 SOS', 'BUSY',      41.316900, 19.808000, now() - interval '20 seconds'),  -- rrugës me emergjencën #2
  ('AA 303 SOS', 'OFFLINE',   41.338500, 19.833300, now() - interval '3 hours');     -- në stacion, pozicioni i fundit

-- 8. shifts: 6 turne për SOT, ora e Tiranës (dita 07:00-19:00, nata 19:00-07:00)
-- "Sot" llogaritet sipas Europe/Tirane (jo sipas zonës së serverit DB, që në Supabase është UTC).
-- Paramedikët kanë turn në ambulancë, mjekët në departament (një nga të dyja, kurrë të dyja).
INSERT INTO shifts (user_id, department_id, ambulance_id, start_time, end_time)
SELECT us.id, d.id, a.id,
       ((now() AT TIME ZONE 'Europe/Tirane')::date + s.start_t)            AT TIME ZONE 'Europe/Tirane',
       ((now() AT TIME ZONE 'Europe/Tirane')::date + s.start_t + s.length) AT TIME ZONE 'Europe/Tirane'
FROM (VALUES
  -- paramedikë: turn në ambulancë
  ('para.leka',   NULL,   'AA 101 SOS', time '07:00', interval '12 hours'),
  ('para.marku',  NULL,   'AA 202 SOS', time '07:00', interval '12 hours'),
  ('para.gjoka',  NULL,   'AA 303 SOS', time '19:00', interval '12 hours'),
  -- mjekë: turn në departament
  ('dr.dervishi', 'ER',   NULL,         time '07:00', interval '12 hours'),
  ('dr.shehu',    'CARD', NULL,         time '07:00', interval '12 hours'),
  ('dr.kola',     'ICU',  NULL,         time '19:00', interval '12 hours')
) AS s(username, dept_code, plate, start_t, length)
JOIN users us ON us.username = s.username
LEFT JOIN departments d ON d.code = s.dept_code
LEFT JOIN ambulances  a ON a.plate_number = s.plate;

-- 9. patients: 4 pacientë (dy të panjohur)
INSERT INTO patients (first_name, last_name, gender, approx_age) VALUES
  ('Arben',   'Hoxhaj', 'M',       58),    -- emergjenca #1
  ('Unknown', NULL,     'F',       35),    -- emergjenca #2, pa ndjenja, ende pa identitet
  ('Lindita', 'Prifti', 'F',       72),
  ('Unknown', NULL,     'UNKNOWN', NULL);

-- 10. emergencies: 2 raste aktive
-- #1: dhimbje gjoksi, në trajtim në shtratin ER-102-A, përgjegjëse Dr. Dervishi
INSERT INTO emergencies (patient_id, ambulance_id, created_by, department_id, bed_id, doctor_id,
                         priority, status, symptoms, notes, created_at, closed_at)
SELECT (SELECT id FROM patients   WHERE first_name = 'Arben' AND last_name = 'Hoxhaj'),
       (SELECT id FROM ambulances WHERE plate_number = 'AA 101 SOS'),
       (SELECT id FROM users      WHERE username = 'para.leka'),
       (SELECT id FROM departments WHERE code = 'ER'),
       (SELECT id FROM beds       WHERE bed_code = 'ER-102-A'),
       (SELECT id FROM users      WHERE username = 'dr.dervishi'),
       'CRITICAL', 'IN_TREATMENT',
       'Severe chest pain for 40 minutes, sweating, pain radiating to left arm.',
       'Found at home, conscious. Aspirin 300 mg given in ambulance.',
       now() - interval '50 minutes', NULL;

-- #2: grua pa ndjenja, ambulanca po shkon në Cardiology, ende pa shtrat dhe pa mjek
INSERT INTO emergencies (patient_id, ambulance_id, created_by, department_id, bed_id, doctor_id,
                         priority, status, symptoms, notes, created_at, closed_at)
SELECT (SELECT id FROM patients   WHERE first_name = 'Unknown' AND gender = 'F' AND approx_age = 35),
       (SELECT id FROM ambulances WHERE plate_number = 'AA 202 SOS'),
       (SELECT id FROM users      WHERE username = 'para.marku'),
       (SELECT id FROM departments WHERE code = 'CARD'),
       NULL, NULL,
       'URGENT', 'EN_ROUTE',
       'Collapsed in the street, irregular pulse, regained consciousness briefly.',
       NULL,
       now() - interval '12 minutes', NULL;

-- 11. vital_signs: 5 matje (3 për #1, 2 për #2), recorded_at = tani minus "ago"
INSERT INTO vital_signs (emergency_id, heart_rate, bp_systolic, bp_diastolic, temperature, spo2, recorded_at)
SELECT e.id, v.hr, v.sys, v.dia, v.temp, v.spo2, now() - v.ago
FROM (VALUES
  ('AA 101 SOS', 112, 165, 98, 36.8, 93, interval '45 minutes'),
  ('AA 101 SOS', 104, 150, 92, 36.9, 95, interval '25 minutes'),
  ('AA 101 SOS',  96, 140, 88, 37.0, 97, interval '5 minutes'),
  ('AA 202 SOS',  48,  95, 60, 36.2, 91, interval '10 minutes'),
  ('AA 202 SOS',  55, 100, 65, NULL, 92, interval '2 minutes')      -- temperatura nuk u mat
) AS v(plate, hr, sys, dia, temp, spo2, ago)
JOIN ambulances a  ON a.plate_number = v.plate
JOIN emergencies e ON e.ambulance_id = a.id;

-- 12. treatments: 3 trajtime, vetëm për #1 (rastin në trajtim)
-- Rasti #1 gjendet përmes ambulancës AA 101 SOS (jo vetëm sipas statusit),
-- që trajtimet të mos dublikohen nëse shtohen raste të tjera IN_TREATMENT.
INSERT INTO treatments (emergency_id, doctor_id, description, created_at)
SELECT e.id, us.id, t.description, now() - t.ago
FROM (VALUES
  ('12-lead ECG done: ST elevation in leads II, III, aVF.',                  interval '20 minutes'),
  ('Nitroglycerin 0.4 mg sublingual, oxygen 2 L/min via nasal cannula.',     interval '15 minutes'),
  ('Cardiology consulted, patient prepared for transfer to cath lab.',       interval '5 minutes')
) AS t(description, ago)
JOIN users us      ON us.username = 'dr.dervishi'
JOIN ambulances a  ON a.plate_number = 'AA 101 SOS'
JOIN emergencies e ON e.ambulance_id = a.id AND e.status = 'IN_TREATMENT';

COMMIT;
