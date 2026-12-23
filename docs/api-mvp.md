# LifeSOS API — MVP contracts

Shared types live in `packages/contracts` (TypeScript + JSON Schema). This page is the human copy of the same freeze. Spring Boot should implement these shapes; desktop, web, and mobile consume them and never talk to each other.

All timestamps are ISO-8601 UTC.

## Emergency status

```
CREATED → EN_ROUTE → ARRIVED → IN_TREATMENT → COMPLETED
```

| Status | Meaning (demo) |
| --- | --- |
| `CREATED` | Paramedic opened the case on the ambulance |
| `EN_ROUTE` | Ambulance is moving toward the hospital |
| `ARRIVED` | Patient is in the ER |
| `IN_TREATMENT` | Staff started treatment / notes |
| `COMPLETED` | Case closed for the demo path |

TypeScript: `EmergencyStatus` in `packages/contracts/src/emergency.ts`  
JSON: `packages/contracts/json/emergency-status.json`

The `Emergency` payload also carries patient, symptoms, vitals, and treatment notes (`packages/contracts/json/emergency.json`).

## WebSocket events

Clients subscribe to the Spring Boot broker. Event `type` is the routing key.

### `emergency.created`

Pushed when a new case is stored. The ER terminal must Flash Alert + play the demo alarm.

```json
{
  "type": "emergency.created",
  "occurredAt": "2026-11-06T18:04:00.000Z",
  "payload": { "id": "emg-…", "status": "CREATED", "patient": {}, "symptoms": [], "vitals": {}, "notes": [] }
}
```

JSON Schema: `packages/contracts/json/emergency-created.json`

### `emergency.updated`

Pushed after status or notes change (RFID-authenticated staff on the ER terminal, or other clients via REST).

```json
{
  "type": "emergency.updated",
  "occurredAt": "2026-11-06T18:12:00.000Z",
  "payload": { "id": "emg-…", "status": "IN_TREATMENT" }
}
```

JSON Schema: `packages/contracts/json/emergency-updated.json`

`payload` is the full current `Emergency` object, not a patch.

## RFID verify

USB readers are treated as HID keyboard wedges: they type the card UID and send Enter. Desktop buffers those keystrokes and POSTs them.

```
POST /api/rfid/verify
Content-Type: application/json
```

Request (`packages/contracts/json/rfid-verify-request.json`):

```json
{ "uid": "0031363844", "client": "DESKTOP" }
```

`client` is optional for older callers. Desktop sends `DESKTOP` (doctors only). Command Center sends `WEB` (admin only). Mobile sends `MOBILE` (paramedic on shift only).

Success (`packages/contracts/json/rfid-verify-response.json`):

```json
{
  "staffId": "10000000-0000-0000-0000-000000000002",
  "name": "Elira Hoxha",
  "role": "PHYSICIAN",
  "token": "eyJ…",
  "initials": "EH",
  "zoneCode": "ER-A",
  "zoneName": "Salla e Urgjencës A",
  "displayRole": "Head doctor",
  "myRooms": ["ER-A", "ER-B"]
}
```

`token` is a JWT with a `role` claim (`DOCTOR` / `HEAD_DOCTOR` / `ADMIN` / `PARAMEDIC`). Extra fields are additive. `role` stays `PHYSICIAN` for doctors so existing clients keep working.

`myRooms` is the list of `hospital_zones.code` values this staff may read **right now**. A normal `DOCTOR` gets rooms with an active `zone_shifts` row. `HEAD_DOCTOR` gets every room.

## Room access and who may do what

Spring Security still gates apps: `/api/er/**` is `DOCTOR` + `HEAD_DOCTOR`, `/api/admin/**` is `ADMIN`, `/api/mobile/**` is `PARAMEDIC`. Service-level checks then filter rooms.

| Method | Path | PARAMEDIC | DOCTOR | HEAD_DOCTOR | ADMIN |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/rfid/verify` `client=DESKTOP` | 403 | yes | yes | 403 |
| POST | `/api/rfid/verify` `client=WEB` | 403 | 403 | 403 | yes |
| POST | `/api/rfid/verify` `client=MOBILE` | yes | 403 | 403 | 403 |
| GET | `/api/er/me` | 403 | own session | own session | 403 |
| GET | `/api/er/rooms` | 403 | own rooms only | all rooms | 403 |
| GET | `/api/er/rooms/{code}` | 403 | own, else 403 | all | 403 |
| PATCH | `/api/er/rooms/{code}` | 403 | 403 | open/close | 403 |
| GET | `/api/er/emergencies` | 403 | cases in own rooms | all | 403 |
| GET | `/api/er/emergencies/{id}` | 403 | own rooms, else 403 | all | 403 |
| POST | `/api/er/emergencies/{id}/notes` | 403 | own rooms | all rooms | 403 |
| POST | `/api/er/emergencies/{id}/treatments` | 403 | own rooms | all rooms | 403 |
| PATCH | `/api/er/emergencies/{id}/status` | 403 | 403 | valid next status only | 403 |
| POST | `/api/er/emergencies/{id}/arrived` | 403 | 403 (service) | yes | 403 |
| POST | `/api/mobile/emergencies/{id}/arrived` | own ambulance | 403 | 403 | 403 |
| GET | `/api/er/ambulances` | 403 | fleet read | fleet read | 403 |
| POST | `/api/ambulances/{id}/location` | own ambulance | 403 | 403 | 403 |
| POST | `/api/mobile/ambulances/{id}/location` | own ambulance | 403 | 403 | 403 |
| POST | `/api/er/reserves` | 403 | 403 | AVAILABLE bed → RESERVED | 403 |
| POST | `/api/er/moves` | 403 | 403 | inbound = reserve; in-bed = OCCUPIED | 403 |
| PATCH | `/api/er/beds/{id}` | 403 | 403 | AVAILABLE / NEEDS_CLEANING / OUT_OF_SERVICE | 403 |
| POST | `/api/er/shifts` | 403 | 403 | assign doctor shift | 403 |
| GET | `/api/admin/overview` | 403 | 403 | 403 | yes (fleet + announcements) |
| POST | `/api/admin/announcements` | 403 | 403 | 403 | INFO / WARNING / CRITICAL |
| PATCH | `/api/admin/beds/{id}` | 403 | 403 | 403 | NEEDS_CLEANING → AVAILABLE |
| PATCH | `/api/admin/ambulances/{id}` | 403 | 403 | 403 | AVAILABLE / BUSY / OFFLINE |
| POST | `/api/demo/start` `pause` `speed` `reset` | 403 | 403 | 403 | yes |

**Admin does not move patients or change emergency status.** Those are head-doctor actions. The Command Center is overview, live map, ambulances, housekeeping, broadcasts, and the demo driver.

### Additive JSON on `Emergency` (existing fields unchanged)

`bedStatus`, `etaMinutes`, `latitude`, `longitude`, `noBedAssigned`

### WebSocket events

STOMP at `/ws`. `HEAD_DOCTOR` → `/topic/er`. `DOCTOR` → `/topic/er/{zoneCode}` for current shifts. `ADMIN` → `/topic/command`.

| `type` | Who | Meaning |
| --- | --- | --- |
| `emergency.created` | HEAD + ADMIN | Flash Alert; incoming ambulance case |
| `emergency.updated` | zone + HEAD + ADMIN | Status / notes / arrival |
| `bed.updated` | zone + HEAD + ADMIN | Reserve, occupy, clean, move |
| `incoming.assigned` | target room + HEAD + ADMIN | Doctor toast: incoming patient to bed |
| `ambulance.location` | HEAD + ADMIN | GPS point, ETA, trail |
| `announcement` | target room(s) + HEAD + ADMIN | Command Center broadcast |

WebSocket: `HEAD_DOCTOR` may subscribe `/topic/er` (everything) and `/topic/er/{zoneCode}`. `DOCTOR` may only subscribe `/topic/er/{zoneCode}` for a room they currently hold a shift in. Hospital-wide announcements are also fanned out to every room topic so doctors see them.

Unknown UID → `401` or `404` with no staff token. The ER terminal uses this response as the **session**: identity, role, and token. There is no username/password path on the desk. Until a successful verify, the UI stays on a lock screen and must not show patient/case details (Flash Alert may only say that a case arrived).

`role` values used in the prototype: `PHYSICIAN` | `NURSE` | `PARAMEDIC` | `ADMIN`.

## Desktop-only until backend exists

The ER terminal ships with an in-process mock of the routes above plus:

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/emergencies` | List open cases (rendered only after RFID unlock) |
| `PATCH` | `/api/emergencies/{id}/status` | Body `{ "status": "ARRIVED" }` |
| `POST` | `/api/emergencies/{id}/notes` | Body `{ "text": "…" }` |

Status and notes mocks emit `emergency.updated` on the in-process bus so the UI stays event-driven. When Spring Boot is up, point the desktop client at the real base URL and drop the mock.
