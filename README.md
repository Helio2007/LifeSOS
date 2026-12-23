# LifeSOS

School diploma prototype that puts ambulance, ER, and hospital admin on one real-time emergency case — from the first paramedic report to treatment at the desk.

LifeSOS is a demonstrator for SMP “Hermann Gmeiner” Tiranë (Informatikë Softwaresh, 2026–2027). Fictional patient data only; not a certified clinical system.

## Stack

| Layer | App | Tech |
| --- | --- | --- |
| Desktop ER terminal | `apps/desktop` | Electron + React |
| Backend | `apps/backend` | Java + Spring Boot + Flyway + PostgreSQL |
| Command Center | `apps/web` | React |
| Paramedic | `apps/mobile` | React Native |
| Shared contracts | `packages/contracts` | TypeScript + JSON Schema |
| Database | (backend) | PostgreSQL |
| Hardware | desktop | USB RFID reader (keyboard wedge) |

## How the apps talk

Mobile, desktop, and web talk **only** to the Spring Boot backend. They do not call each other, and they do not open PostgreSQL.

```
paramedic (mobile)  --REST/JWT-->  Spring Boot  --PostgreSQL
ER terminal (desktop) --REST/JWT-->  Spring Boot
Command Center (web)  --REST/JWT-->  Spring Boot
Spring Boot --WebSocket--> desktop + web
USB RFID --UID keystrokes--> desktop --POST /api/rfid/verify--> Spring Boot
```

MVP event names, emergency statuses, and the RFID verify body live in `packages/contracts` and are described in [`docs/api-mvp.md`](docs/api-mvp.md).

RFID verify, JWT role checks, ER rooms, and the Command Center talk to Spring Boot. The desktop still has an in-process mock for the **Simulate ambulance** button if you need a fake inbound case.

## Repository layout

```
apps/desktop   Electron + React ER terminal (implemented)
apps/backend   Spring Boot + official PostgreSQL schema (Flyway)
apps/web       React Command Center (admin RFID)
apps/mobile    React Native paramedic app — placeholder
packages/contracts   Shared MVP types
docs/          API notes
```

## Run PostgreSQL + backend locally

From `apps/backend` (JDK 21 + Docker):

```bash
cd apps/backend
docker compose up -d
./mvnw spring-boot:run
```

That applies the Notion Databaza schema (V1–V3) plus additive V4 (rooms staff + physical RFID). Details: [`apps/backend/README.md`](apps/backend/README.md).

## Run the ER terminal locally

Requires Node.js 20+.

```bash
npm install
npm run desktop
```

That starts the Vite/React UI at [http://127.0.0.1:5173](http://127.0.0.1:5173) (browser is enough for UI + mock RFID). For the Electron window:

```bash
npm run desktop:electron
```

Sign-in is RFID-only. With Spring Boot up, tap a USB reader card (keyboard wedge). Doctor card `0031363844` (Elira, ER-A) unlocks the desk. Admin card `0029528836` is **rejected** on this terminal. Unknown cards show an error and log no one in.

Command Center (admin): `npm run web` → http://127.0.0.1:5174 with the admin card.

While the desk is locked, patient/case details are not shown. After login, ER-A / ER-B show the head doctor, doctors, paramedics, beds, and patients. **Log out** locks the desk again.
