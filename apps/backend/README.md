# LifeSOS backend

Spring Boot 4.2 (Java 21) that connects to PostgreSQL and applies the official **Databaza** schema with Flyway.

Clients talk only to this service — never to PostgreSQL. RFID verify issues a JWT with a `role` claim. Doctor endpoints live under `/api/er/**`; admin under `/api/admin/**`. AI is not in this cut.

Source of truth: Notion page [Databaza](https://app.notion.com/p/41bd10d846da8014b654f83682d5481e).

## How to run locally

Needs Docker (for Postgres) and JDK 21. Maven Wrapper is included.

```bash
cd apps/backend
docker compose up -d
./mvnw spring-boot:run
```

Flyway runs on startup:

| Migration | Notion file | What it does |
| --- | --- | --- |
| `V1__lifesos_01_schema.sql` | `lifesos_01_schema.sql` | DDL (12 tables, constraints, triggers) |
| `V2__lifesos_02_seed_base.sql` | `lifesos_02_seed_base.sql` | Fictional staff, fleet, beds, RFID, patients |
| `V3__lifesos_03_seed_demo_case.sql` | `lifesos_03_seed_demo_case.sql` | Optional CRITICAL chest-pain case (`IN_TREATMENT`) |
| `V4__er_rooms_staff_physical_rfid.sql` | (additive, tell Johan) | `zone_staff`, ER-B head doctor, physical RFID UIDs, extra demo cases |

Then:

- App: http://127.0.0.1:8080
- DB ping + row counts: http://127.0.0.1:8080/api/db/status
- Actuator: http://127.0.0.1:8080/actuator/health
- RFID verify: `POST /api/rfid/verify` `{ "uid": "0031363844", "client": "DESKTOP" }`
- ER rooms (doctor JWT): `GET /api/er/rooms`
- Command Center (admin JWT): `GET /api/admin/overview`

USB readers are keyboard wedges: the ER terminal buffers UID+Enter and posts that path. Unknown physical cards can be bound with `POST /api/rfid/bind` `{ "uid": "…", "username": "dr.elira.hoxha" }` (school prototype only).

Postgres defaults (override with env vars from `.env.example`):

| | |
| --- | --- |
| Host / port | `localhost:5432` |
| Database | `lifesos` |
| User / password | `lifesos` / `lifesos` |

To seed with `psql` instead of Flyway (empty database, official files as on Notion):

```bash
psql -v ON_ERROR_STOP=1 -d lifesos -f db/lifesos_01_schema.sql
psql -v ON_ERROR_STOP=1 -d lifesos -f db/lifesos_02_seed_base.sql
psql -v ON_ERROR_STOP=1 -d lifesos -f db/lifesos_03_seed_demo_case.sql
```

Do **not** mix that with Flyway on the same database.

Skip the pre-built demo case (Notion: for a live ambulance→ER demo, create the case from Mobile instead): start with `spring.flyway.target=2`.

## Schema map to Notion Databaza

Canonical files (byte-identical to the Databaza attachments) live in `db/`:

| File | Role |
| --- | --- |
| `lifesos_schema.dbml` | ER diagram for dbdiagram.io |
| `lifesos_01_schema.sql` | PostgreSQL 14+ DDL. PKs are UUID except `audit_logs` (bigint identity). Enums are `VARCHAR + CHECK`. |
| `lifesos_02_seed_base.sql` | Initial demo state. All users: password `Demo@2026` (BCrypt). |
| `lifesos_03_seed_demo_case.sql` | Pre-built CRITICAL case + vitals/notes/treatments/audit. Commented reset block at the end. |
| `lifesos_db_logic.txt` | Compact relationship / rule notes for implementers. |
| `verify.sql` | Row-count check for this UUID model after V1–V3. |

Tables (from `lifesos_db_logic.txt`): `users`, `ambulances`, `hospital_zones`, `beds`, `work_schedules`, `rfid_cards`, `patients`, `emergencies`, `vital_signs`, `clinical_notes`, `treatments`, `audit_logs`.

Emergency status: `CREATED → EN_ROUTE → ARRIVED → IN_TREATMENT → COMPLETED` (forward only). Roles: `PARAMEDIC | DOCTOR | HEAD_DOCTOR | ADMIN`.

### Second draft on the same Notion page (not applied)

`db/notion-alternate-bigserial/` keeps `V1__init.sql`, `V2__seed_demo.sql`, and `verify.sql` from Databaza. That model uses BIGSERIAL ids, `departments`/`rooms`/`shifts`, and different enums. Flyway **does not** run it.

## Demo RFID (after V4)

Physical USB-reader UIDs Helio scanned, plus leftover seed cards. Send any new card UID to bind it to one person.

| UID | Person | Role | App |
| --- | --- | --- | --- |
| `0031363844` | Dr. Elira Hoxha | HEAD_DOCTOR | ER desktop (ER-A) |
| `04E5F6A7B8` | Dr. Genti Marku | DOCTOR | ER desktop (ER-A) — seed UID until a physical card is given |
| `0030905092` | Dr. Sonila Leka | DOCTOR | ER desktop (ER-B) |
| `04A0B1C2D3` | Dr. Ilir Basha | HEAD_DOCTOR | ER desktop (ER-B) |
| `0029528836` | Arben Kola | ADMIN | Command Center **only** (403 on desktop) |
| `04BBB00002` | Ardit Dervishi | PARAMEDIC | Mobile, on shift |
| `04AAA00001` | Genti (inactive) | — | rejected |
| `04DEADBEEF` | Sonila (revoked) | — | rejected |
| `04FFFFFFFF` | unknown | — | rejected |

Password for every demo user (not RFID): `Demo@2026` (BCrypt in the database).

## Layout

```
apps/backend
  db/                          official Notion files
  docker-compose.yml           PostgreSQL 16
  src/main/resources/db/migration/   Flyway copies of 01/02/03
  src/main/java/al/lifesos/    Spring Boot (connect + health)
```
