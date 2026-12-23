-- Additive. Do not rewrite V1–V6.
-- Every rfid_cards row already has NOT NULL user_id (one user, one role via users.role).
-- V1 unique index uq_rfid_one_active_per_user already forbids two ACTIVE cards per user.
-- This migration pins Helio's physical demo UIDs and deactivates leftover ACTIVE duplicates.

-- Physical USB-reader cards (fictional staff):
--   0031363844 Elira HEAD_DOCTOR
--   0030905092 Sonila DOCTOR
--   0029528836 Arben ADMIN
INSERT INTO rfid_cards (uid, user_id, status, issued_at, expires_at)
VALUES
  ('0031363844', '10000000-0000-0000-0000-000000000002', 'ACTIVE', now() - interval '60 days', now() + interval '2 years'),
  ('0030905092', '10000000-0000-0000-0000-000000000004', 'ACTIVE', now() - interval '60 days', now() + interval '2 years'),
  ('0029528836', '10000000-0000-0000-0000-000000000001', 'ACTIVE', now() - interval '90 days', now() + interval '2 years')
ON CONFLICT (uid) DO UPDATE
  SET user_id = EXCLUDED.user_id,
      status = 'ACTIVE',
      revoked_at = NULL,
      expires_at = COALESCE(rfid_cards.expires_at, EXCLUDED.expires_at);

-- Those three people keep only the physical UID as ACTIVE.
UPDATE rfid_cards
   SET status = 'INACTIVE'
 WHERE status = 'ACTIVE'
   AND user_id IN (
        '10000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-000000000002',
        '10000000-0000-0000-0000-000000000004'
   )
   AND uid NOT IN ('0031363844', '0030905092', '0029528836');

-- Safety net: if any user still has more than one ACTIVE card, keep the newest.
WITH ranked AS (
    SELECT id,
           row_number() OVER (
               PARTITION BY user_id
               ORDER BY last_used_at DESC NULLS LAST, issued_at DESC, uid
           ) AS rn
      FROM rfid_cards
     WHERE status = 'ACTIVE'
)
UPDATE rfid_cards c
   SET status = 'INACTIVE'
  FROM ranked r
 WHERE c.id = r.id
   AND r.rn > 1;

COMMENT ON TABLE rfid_cards IS
  'One row per physical card. user_id is required (one user, one role). At most one ACTIVE card per user.';
