-- Flyway migration generated from db/lifesos_02_seed_base.sql (Notion Databaza).
-- Only change: standalone BEGIN; / COMMIT; removed so Flyway can wrap this script in its own transaction.
-- Do not edit the model here; update db/lifesos_0*.sql from Notion and regenerate.

-- =====================================================================
-- LifeSOS - Të dhëna FIKTIVE për demo (gjendja fillestare e Seksionit 21, hapi 1)
-- Fjalëkalimi i të gjithë përdoruesve demo: Demo@2026  (BCrypt)
-- Të gjithë UID-të RFID, emrat dhe pacientët janë fiktivë.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. STAFI
-- ---------------------------------------------------------------------
INSERT INTO users (id, username, email, password_hash, first_name, last_name, phone, license_number, role, status,
                   face_id_enrolled, face_id_public_key, face_id_device_id, face_id_enrolled_at)
VALUES
 ('10000000-0000-0000-0000-000000000001','admin.arben','arben.kola@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Arben','Kola','+355690000001',NULL,'ADMIN','ACTIVE',
  false,NULL,NULL,NULL),
 ('10000000-0000-0000-0000-000000000002','dr.elira.hoxha','elira.hoxha@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Elira','Hoxha','+355690000002','MD-AL-10021','HEAD_DOCTOR','ACTIVE',
  true,'DEMO-PUBKEY-ELIRA-0001','desktop-er-a-terminal', now() - interval '30 days'),
 ('10000000-0000-0000-0000-000000000003','dr.genti.marku','genti.marku@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Genti','Marku','+355690000003','MD-AL-10034','DOCTOR','ACTIVE',
  false,NULL,NULL,NULL),
 ('10000000-0000-0000-0000-000000000004','dr.sonila.leka','sonila.leka@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Sonila','Leka','+355690000004','MD-AL-10047','DOCTOR','ACTIVE',
  false,NULL,NULL,NULL),
 ('10000000-0000-0000-0000-000000000005','par.ardit.dervishi','ardit.dervishi@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Ardit','Dervishi','+355690000005','PM-AL-20011','PARAMEDIC','ACTIVE',
  true,'DEMO-PUBKEY-ARDIT-0001','iphone-ardit', now() - interval '20 days'),
 ('10000000-0000-0000-0000-000000000006','par.blerina.shehu','blerina.shehu@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Blerina','Shehu','+355690000006','PM-AL-20012','PARAMEDIC','ACTIVE',
  true,'DEMO-PUBKEY-BLERINA-0001','iphone-blerina', now() - interval '20 days'),
 ('10000000-0000-0000-0000-000000000007','par.klodian.prifti','klodian.prifti@lifesos.demo',
  '$2b$10$PbTT1CZq7J2d9HeYd/1HM.bLzhVRu4lSup1W/4S8AMvjt/ZP21EGG','Klodian','Prifti','+355690000007','PM-AL-20013','PARAMEDIC','ACTIVE',
  true,'DEMO-PUBKEY-KLODIAN-0001','android-klodian', now() - interval '10 days');

-- ---------------------------------------------------------------------
-- 2. AMBULANCAT (GPS fiktiv në Tiranë)
-- ---------------------------------------------------------------------
INSERT INTO ambulances (id, vehicle_code, plate_number, model, status, latitude, longitude, last_location_update)
VALUES
 ('20000000-0000-0000-0000-000000000001','AMB-01','AA 101 LS','Mercedes Sprinter 519','AVAILABLE',41.327500,19.818700, now()),
 ('20000000-0000-0000-0000-000000000002','AMB-02','AA 202 LS','Ford Transit Custom','AVAILABLE',41.336100,19.832400, now()),
 ('20000000-0000-0000-0000-000000000003','AMB-03','AA 303 LS','Renault Master','OFFLINE',NULL,NULL,NULL);

-- ---------------------------------------------------------------------
-- 3. SALLAT DHE SHTRETËRIT
-- ---------------------------------------------------------------------
INSERT INTO hospital_zones (id, code, name, head_doctor_id) VALUES
 ('30000000-0000-0000-0000-000000000001','ER-A','Salla e Urgjencës A','10000000-0000-0000-0000-000000000002'),
 ('30000000-0000-0000-0000-000000000002','ER-B','Salla e Urgjencës B', NULL);

INSERT INTO beds (id, zone_id, bed_number, status) VALUES
 ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','A-01','AVAILABLE'),
 ('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','A-02','AVAILABLE'),
 ('40000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000001','A-03','NEEDS_CLEANING'),
 ('40000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000001','A-04','AVAILABLE'),
 ('40000000-0000-0000-0000-000000000005','30000000-0000-0000-0000-000000000002','B-01','AVAILABLE'),
 ('40000000-0000-0000-0000-000000000006','30000000-0000-0000-0000-000000000002','B-02','OCCUPIED');

-- ---------------------------------------------------------------------
-- 4. ORARET E PUNËS (relative me now(), që demo të funksionojë sa herë ekzekutohet)
--    Ardit  -> AMB-01, në turn tani                (login i lejuar)
--    Blerina-> AMB-02, në turn tani                (login i lejuar)
--    Klodian-> AMB-02, vetëm nesër                 (login i REFUZUAR: jashtë orarit)
-- ---------------------------------------------------------------------
INSERT INTO work_schedules (user_id, ambulance_id, start_time, end_time, created_by) VALUES
 ('10000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001', now() - interval '1 day 2 hours', now() - interval '1 day' + interval '10 hours','10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000001', now() - interval '2 hours',       now() + interval '10 hours',                '10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000002', now() - interval '2 hours',       now() + interval '10 hours',                '10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000007','20000000-0000-0000-0000-000000000002', now() + interval '1 day',         now() + interval '1 day 12 hours',          '10000000-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------
-- 5. KARTAT RFID (UID fiktive)
-- ---------------------------------------------------------------------
INSERT INTO rfid_cards (uid, user_id, status, issued_at, expires_at, revoked_at) VALUES
 ('04A1B2C3D4','10000000-0000-0000-0000-000000000002','ACTIVE', now() - interval '60 days', now() + interval '2 years', NULL),   -- Dr. Elira (HEAD_DOCTOR)
 ('04E5F6A7B8','10000000-0000-0000-0000-000000000003','ACTIVE', now() - interval '60 days', now() + interval '2 years', NULL),   -- Dr. Genti
 ('04C9D0E1F2','10000000-0000-0000-0000-000000000004','ACTIVE', now() - interval '60 days', now() + interval '2 years', NULL),   -- Dr. Sonila
 ('04112233AA','10000000-0000-0000-0000-000000000001','ACTIVE', now() - interval '90 days', NULL, NULL),                          -- Admin
 ('04DEADBEEF','10000000-0000-0000-0000-000000000004','REVOKED',now() - interval '200 days',NULL, now() - interval '70 days');   -- kartë e revokuar (test dështimi)
-- Test "RFID i panjohur": përdorni çdo UID që nuk është në këtë tabelë, p.sh. 04FFFFFFFF.

-- ---------------------------------------------------------------------
-- 6. PACIENTË FIKTIVË
-- ---------------------------------------------------------------------
INSERT INTO patients (id, is_unidentified, national_id, first_name, last_name, date_of_birth, gender, blood_type,
                      allergies, medical_notes, emergency_contact_name, emergency_contact_phone)
VALUES
 ('50000000-0000-0000-0000-000000000001', false,'DEMO-I00000001A','Besnik','Lleshi','1968-03-14','MALE','A+',
  'Penicilinë','Hipertension arterial; diabet tip 2.','Mirela Lleshi','+355690111001'),
 ('50000000-0000-0000-0000-000000000002', false,'DEMO-J00000002B','Anila','Gjoka','1985-09-02','FEMALE','O-',
  NULL,NULL,'Dritan Gjoka','+355690111002');

-- Pacient i paidentifikuar / pa ndjenja (test i rastit kufitar)
INSERT INTO patients (id, is_unidentified, temp_identifier, estimated_age, gender, blood_type, medical_notes)
VALUES ('50000000-0000-0000-0000-000000000003', true,
        'UNK-' || to_char(now(),'YYYYMMDD') || '-0001', 45, 'MALE','UNKNOWN',
        'I gjetur pa ndjenja; pa dokumente identifikimi.');

