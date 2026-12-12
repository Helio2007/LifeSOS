-- Flyway migration generated from db/lifesos_03_seed_demo_case.sql (Notion Databaza).
-- Only change: standalone BEGIN; / COMMIT; removed so Flyway can wrap this script in its own transaction.
-- Do not edit the model here; update db/lifesos_0*.sql from Notion and regenerate.

-- =====================================================================
-- LifeSOS - Rasti demo kritik (opsional). Kërkon të jetë ekzekutuar lifesos_02_seed_base.sql
-- Përfaqëson gjendjen pas hapit 8 të Seksionit 21: rasti është IN_TREATMENT, shtrati A-01 i zënë.
-- PËR DEMO LIVE: mos e ekzekutoni; krijojeni rastin nga Mobile. Përdoreni këtë skript për të testuar
-- Desktop/Web me të dhëna ekzistuese. Reset-i është në fund të skedarit.
-- =====================================================================


-- 1. Emergjenca: Besnik Lleshi, CRITICAL, ambulanca AMB-01, paramediku Ardit, mjeku Genti, shtrati A-01
INSERT INTO emergencies (id, patient_id, ambulance_id, created_by_paramedic_id, assigned_doctor_id, assigned_bed_id,
                         status, priority, chief_complaint, incident_address, incident_latitude, incident_longitude,
                         estimated_arrival_at, created_at, en_route_at, arrived_at, treatment_started_at)
VALUES ('60000000-0000-0000-0000-000000000001',
        '50000000-0000-0000-0000-000000000001',
        '20000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-000000000005',
        '10000000-0000-0000-0000-000000000003',
        '40000000-0000-0000-0000-000000000001',
        'IN_TREATMENT','CRITICAL',
        'Dhimbje e fortë në gjoks me përhapje në krahun e majtë; dyshim për sindrom koronar akut.',
        'Rruga e Elbasanit, Tiranë', 41.318900, 19.838200,
        now() - interval '12 minutes',
        now() - interval '25 minutes', now() - interval '24 minutes',
        now() - interval '10 minutes', now() - interval '8 minutes');

-- 2. Shenjat jetësore: 2 matje në ambulancë + 1 në urgjencë
INSERT INTO vital_signs (emergency_id, recorded_by, recorded_at, heart_rate, systolic_bp, diastolic_bp, temperature_c, spo2, respiratory_rate) VALUES
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005', now() - interval '23 minutes', 112, 168, 98, 36.8, 91, 24),
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005', now() - interval '15 minutes', 104, 158, 94, 36.8, 94, 22),
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003', now() - interval '6 minutes',   96, 146, 90, 36.9, 96, 20);

-- 3. Shënime klinike: (a) simptoma nga paramediku, e strukturuar nga AI dhe e verifikuar; (b) shënim manual i mjekut
INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content, ai_structured_data, ai_model, ai_processed_at,
                            verified_data, is_verified, verified_by, verified_at, created_at)
VALUES
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','SYMPTOMS',
  'Pacienti 58 vjeç, dhimbje shtrënguese në gjoks që prej rreth 40 minutash, ia jep krahut të majtë dhe nofullës. Djersitje e ftohtë, përgjumje, pak të përziera. Ka hipertension dhe diabet. Alergjik ndaj penicilinës.',
  '{"complaint":"dhimbje gjoksi","onset_minutes":40,"radiation":["krahu i majtë","nofulla"],"associated":["djersitje","të përziera"],"history":["hipertension","diabet tip 2"],"allergies":["penicilinë"],"suggested_priority":"CRITICAL"}'::jsonb,
  'demo-ai-model', now() - interval '22 minutes',
  '{"complaint":"dhimbje gjoksi","onset_minutes":40,"radiation":["krahu i majtë","nofulla"],"associated":["djersitje","të përziera"],"history":["hipertension","diabet tip 2"],"allergies":["penicilinë"],"priority":"CRITICAL"}'::jsonb,
  true,'10000000-0000-0000-0000-000000000003', now() - interval '5 minutes', now() - interval '22 minutes'),
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','DOCTOR',
  'EKG 12-derivacione e kërkuar. Troponinë urgjente. Pacienti i qëndrueshëm hemodinamikisht, vazhdon monitorimi.',
  NULL, NULL, NULL, NULL, false, NULL, NULL, now() - interval '4 minutes');

-- 4. Trajtime (ambulancë + urgjencë)
INSERT INTO treatments (emergency_id, performed_by, treatment_type, name, description, dosage, route, location, performed_at) VALUES
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','INTERVENTION','Oksigjenoterapi','Maskë oksigjeni për SpO2 < 94%.','6 L/min','Inhalim','AMBULANCE', now() - interval '21 minutes'),
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','PROCEDURE','Aksesi venoz periferik','Kanulë 18G në krahun e djathtë.',NULL,'IV','AMBULANCE', now() - interval '19 minutes'),
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','MEDICATION','Aspirinë','Dhënë sipas protokollit të ambulancës.','300 mg','PO','AMBULANCE', now() - interval '17 minutes'),
 ('60000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','PROCEDURE','EKG 12-derivacione','Kryer në Salla A, shtrati A-01.',NULL,NULL,'EMERGENCY_ROOM', now() - interval '6 minutes');

-- 5. Gjendja e shtratit
UPDATE beds SET status = 'OCCUPIED', status_changed_at = now() - interval '9 minutes'
 WHERE id = '40000000-0000-0000-0000-000000000001';

-- 6. Audit trail
INSERT INTO audit_logs (performed_at, performed_by, auth_method, action, entity_type, entity_id, emergency_id, old_value, new_value, success, device_info, details) VALUES
 (now() - interval '30 minutes','10000000-0000-0000-0000-000000000005','PASSWORD_FACE_ID','LOGIN','user','10000000-0000-0000-0000-000000000005',NULL,NULL,NULL,true,'iphone-ardit','Login i lejuar brenda turnit'),
 (now() - interval '25 minutes','10000000-0000-0000-0000-000000000005','PASSWORD_FACE_ID','CREATE','emergency','60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',NULL,'{"status":"CREATED","priority":"CRITICAL"}'::jsonb,true,'iphone-ardit',NULL),
 (now() - interval '24 minutes','10000000-0000-0000-0000-000000000005','PASSWORD_FACE_ID','STATUS_CHANGE','emergency','60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','{"status":"CREATED"}'::jsonb,'{"status":"EN_ROUTE"}'::jsonb,true,'iphone-ardit',NULL),
 (now() - interval '10 minutes','10000000-0000-0000-0000-000000000005','PASSWORD_FACE_ID','STATUS_CHANGE','emergency','60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','{"status":"EN_ROUTE"}'::jsonb,'{"status":"ARRIVED"}'::jsonb,true,'iphone-ardit',NULL),
 (now() - interval '10 minutes',NULL,'RFID','ACCESS_DENIED','rfid_card',NULL,NULL,NULL,'{"uid":"04FFFFFFFF"}'::jsonb,false,'desktop-er-a-terminal','UID i panjohur'),
 (now() - interval '9 minutes','10000000-0000-0000-0000-000000000002','RFID_FACE_ID','RFID_SCAN','user','10000000-0000-0000-0000-000000000002',NULL,NULL,NULL,true,'desktop-er-a-terminal','Mjeku kryesor i Sallës A'),
 (now() - interval '9 minutes','10000000-0000-0000-0000-000000000002','RFID_FACE_ID','BED_ASSIGNED','bed','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','{"bed_status":"AVAILABLE"}'::jsonb,'{"bed_status":"OCCUPIED","bed":"A-01"}'::jsonb,true,'desktop-er-a-terminal',NULL),
 (now() - interval '9 minutes','10000000-0000-0000-0000-000000000002','RFID_FACE_ID','DOCTOR_ASSIGNED','emergency','60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',NULL,'{"assigned_doctor":"Genti Marku"}'::jsonb,true,'desktop-er-a-terminal',NULL),
 (now() - interval '8 minutes','10000000-0000-0000-0000-000000000003','RFID','RFID_SCAN','user','10000000-0000-0000-0000-000000000003',NULL,NULL,NULL,true,'desktop-er-a-terminal',NULL),
 (now() - interval '8 minutes','10000000-0000-0000-0000-000000000003','RFID','STATUS_CHANGE','emergency','60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','{"status":"ARRIVED"}'::jsonb,'{"status":"IN_TREATMENT"}'::jsonb,true,'desktop-er-a-terminal',NULL),
 (now() - interval '5 minutes','10000000-0000-0000-0000-000000000003','RFID','AI_VERIFIED','clinical_note',NULL,'60000000-0000-0000-0000-000000000001',NULL,'{"is_verified":true}'::jsonb,true,'desktop-er-a-terminal','Strukturimi AI u konfirmua nga mjeku');


-- =====================================================================
-- RESET: kthen bazën në gjendjen fillestare para demos live (hiqni komentet dhe ekzekutoni)
-- =====================================================================
-- BEGIN;
--   ALTER TABLE audit_logs DISABLE TRIGGER trg_audit_logs_immutable;
--   DELETE FROM audit_logs     WHERE emergency_id = '60000000-0000-0000-0000-000000000001' OR entity_type = 'rfid_card';
--   DELETE FROM audit_logs     WHERE performed_at > now() - interval '2 hours' AND action IN ('LOGIN','RFID_SCAN');
--   ALTER TABLE audit_logs ENABLE TRIGGER trg_audit_logs_immutable;
--   DELETE FROM treatments     WHERE emergency_id = '60000000-0000-0000-0000-000000000001';
--   DELETE FROM clinical_notes WHERE emergency_id = '60000000-0000-0000-0000-000000000001';
--   DELETE FROM vital_signs    WHERE emergency_id = '60000000-0000-0000-0000-000000000001';
--   DELETE FROM emergencies    WHERE id = '60000000-0000-0000-0000-000000000001';
--   UPDATE beds SET status = 'AVAILABLE', status_changed_at = now() WHERE id = '40000000-0000-0000-0000-000000000001';
-- COMMIT;
