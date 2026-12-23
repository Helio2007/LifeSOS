-- Slack-style team chat (room channels + DMs) and patient-note categories.
-- team_messages stays; GET/POST /api/er/chat still dual-writes to it.
-- V1–V10 are not edited.

ALTER TABLE clinical_notes DROP CONSTRAINT ck_cn_type;
ALTER TABLE clinical_notes
    ADD CONSTRAINT ck_cn_type CHECK (note_type IN (
        'SYMPTOMS', 'TRANSPORT', 'DOCTOR', 'OTHER',
        'OBSERVATION', 'TREATMENT', 'HANDOFF', 'URGENT'
    ));

CREATE TABLE chat_channels (
    id          uuid         PRIMARY KEY,
    kind        varchar(12)  NOT NULL,
    code        varchar(24),
    title       varchar(80)  NOT NULL,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_chat_ch_kind CHECK (kind IN ('ROOM', 'DM')),
    CONSTRAINT ck_chat_ch_room CHECK (
        (kind = 'ROOM' AND code IS NOT NULL) OR (kind = 'DM' AND code IS NULL)
    )
);

CREATE UNIQUE INDEX ux_chat_channels_room_code ON chat_channels (code) WHERE kind = 'ROOM';

CREATE TABLE chat_channel_members (
    channel_id  uuid NOT NULL REFERENCES chat_channels (id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    joined_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE chat_messages (
    id          uuid         PRIMARY KEY,
    channel_id  uuid         NOT NULL REFERENCES chat_channels (id) ON DELETE CASCADE,
    author_id   uuid         NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    body        text         NOT NULL,
    created_at  timestamptz  NOT NULL DEFAULT now()
);

CREATE INDEX ix_chat_messages_channel_created ON chat_messages (channel_id, created_at);

INSERT INTO chat_channels (id, kind, code, title) VALUES
 ('a1000000-0000-0000-0000-000000000001', 'ROOM', 'ALL',    '# All Staff'),
 ('a1000000-0000-0000-0000-000000000002', 'ROOM', 'ER-A',   '# ER-A'),
 ('a1000000-0000-0000-0000-000000000003', 'ROOM', 'ER-B',   '# ER-B'),
 ('a1000000-0000-0000-0000-000000000004', 'ROOM', 'TRAUMA', '# Trauma'),
 ('a1000000-0000-0000-0000-000000000005', 'ROOM', 'ICU',    '# ICU');

-- Copy existing team_messages into the matching room channels (fictional).
INSERT INTO chat_messages (id, channel_id, author_id, body, created_at)
SELECT
    gen_random_uuid(),
    CASE tm.target
        WHEN 'ALL'    THEN 'a1000000-0000-0000-0000-000000000001'::uuid
        WHEN 'ER-A'   THEN 'a1000000-0000-0000-0000-000000000002'::uuid
        WHEN 'ER-B'   THEN 'a1000000-0000-0000-0000-000000000003'::uuid
        WHEN 'TRAUMA' THEN 'a1000000-0000-0000-0000-000000000004'::uuid
        WHEN 'ICU'    THEN 'a1000000-0000-0000-0000-000000000005'::uuid
        ELSE 'a1000000-0000-0000-0000-000000000001'::uuid
    END,
    tm.author_id,
    tm.body,
    tm.created_at
FROM team_messages tm;

INSERT INTO chat_messages (id, channel_id, author_id, body, created_at) VALUES
 ('a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  'Handoff in 40 minutes. Flag me if Trauma needs a second pair of hands.',
  now() - interval '12 minutes'),
 ('a2000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000008',
  'B-03 is ready. I can take the next walk-in from triage.',
  now() - interval '8 minutes');

-- Elira ↔ Sonila DM (fictional).
INSERT INTO chat_channels (id, kind, title) VALUES
 ('a1000000-0000-0000-0000-000000000010', 'DM', 'Elira Hoxha · Sonila Berisha');

INSERT INTO chat_channel_members (channel_id, user_id) VALUES
 ('a1000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000002'),
 ('a1000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000004');

INSERT INTO chat_messages (id, channel_id, author_id, body, created_at) VALUES
 ('a2000000-0000-0000-0000-000000000010', 'a1000000-0000-0000-0000-000000000010',
  '10000000-0000-0000-0000-000000000002',
  'Sonila, keep ER-B on the AF case. I am covering Trauma until 22:00.',
  now() - interval '6 minutes');

INSERT INTO clinical_notes (emergency_id, author_id, note_type, raw_content) VALUES
 ('60000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-00000000000a',
  'URGENT', 'BP still 78/50 after first unit. Call theatre if the second unit does not hold.'),
 ('60000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000004',
  'OBSERVATION', 'Rate 118 after metoprolol 5 mg IV. Patient alert, no chest pain.'),
 ('60000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000004',
  'TREATMENT', 'Metoprolol 5 mg IV given. Repeat ECG in 20 minutes.'),
 ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000008',
  'HANDOFF', 'Forearm laceration closed. Observation 1 hour then discharge with clinic follow-up.');
