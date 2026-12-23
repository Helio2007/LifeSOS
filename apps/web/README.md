# LifeSOS web (Command Center)

React admin dashboard. **Admin cards only.** A doctor token is rejected with HTTP 403 by Spring Security (`/api/admin/**`).

Talks **only** to Spring Boot (`VITE_API_BASE`, default `http://127.0.0.1:8080`). Never to PostgreSQL.

```bash
# from repo root, with backend already running
npm install
npm run web
```

Open http://127.0.0.1:5174 and **scan an admin RFID card** on the USB reader (same wedge as the ER terminal). Doctor cards are rejected with 403. Live cards: emergencies, ambulances (`AVAILABLE` / `BUSY` / `OFFLINE`), beds (`AVAILABLE` / `OCCUPIED` / `NEEDS_CLEANING`).

Design tokens are shared with the ER terminal (`packages/design-tokens`). Patient page is not in this cut.
