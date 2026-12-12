# Alternate BIGSERIAL draft (not applied)

These three files were also attached to the Notion **Databaza** page:

- `V1__init.sql`
- `V2__seed_demo.sql`
- `verify.sql`

They describe a **different** model (BIGSERIAL PKs, `departments` / `rooms` / `shifts`, roles `PARAMEDIC | DOCTOR | HOSPITAL_ADMIN`). Flyway in this app **does not** run them.

Canonical schema for LifeSOS is the UUID model in `../lifesos_01_schema.sql` (see `../lifesos_db_logic.txt`).
