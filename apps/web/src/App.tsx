import { useCallback, useEffect, useState } from "react";
import type { RfidVerifyResponse } from "@lifesos/contracts";

const API = (import.meta.env.VITE_API_BASE as string | undefined) || "http://127.0.0.1:8080";

interface DemoCard {
  uid: string;
  name: string;
  role: string;
}

interface Overview {
  emergencies: Array<{
    id: string;
    status: string;
    priority: string;
    patient: { fullName: string };
    ambulanceId?: string;
    zoneCode?: string;
  }>;
  ambulances: Array<{ id: string; code: string; status: string; plate_number: string }>;
  beds: Array<{ id: string; bed_number: string; status: string; zone_code: string }>;
}

function toneFor(status: string, priority?: string): string {
  if (priority === "CRITICAL" || status === "CRITICAL") return "tone-critical";
  if (status === "BUSY" || status === "OCCUPIED" || status === "NEEDS_CLEANING" || status === "EN_ROUTE") {
    return "tone-warning";
  }
  if (status === "AVAILABLE" || status === "COMPLETED") return "tone-stable";
  return "tone-warning";
}

export default function App() {
  const [staff, setStaff] = useState<RfidVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<DemoCard[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);

  useEffect(() => {
    void fetch(`${API}/api/rfid/demo-cards`)
      .then((res) => res.json())
      .then((rows: DemoCard[]) => setCards(rows.filter((card) => card.role === "ADMIN")))
      .catch(() => setCards([]));
  }, []);

  const verify = useCallback(async (uid: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API}/api/rfid/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, client: "WEB" }),
      });
      const body = (await res.json()) as RfidVerifyResponse & { message?: string };
      if (!res.ok) {
        throw new Error(body.message || `HTTP ${res.status}`);
      }
      setStaff(body);
    } catch (err) {
      setStaff(null);
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!staff) {
      setOverview(null);
      return;
    }
    let cancelled = false;
    const load = () => {
      void fetch(`${API}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${staff.token}` },
      })
        .then(async (res) => {
          if (res.status === 403) {
            throw new Error("This account cannot use the Command Center");
          }
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          return res.json() as Promise<Overview>;
        })
        .then((data) => {
          if (!cancelled) setOverview(data);
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load");
        });
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [staff]);

  if (!staff) {
    return (
      <div className="gate">
        <div className="gate__card">
          <p className="eyebrow">LifeSOS</p>
          <h1>Command Center</h1>
          <p className="lede">Admin access only. Scan or choose an admin card.</p>
          <div className="scan" aria-hidden>
            <span />
          </div>
          {error ? <p className="error">{error}</p> : null}
          <p className="hint">{busy ? "Verifying…" : "Doctors are rejected here with HTTP 403."}</p>
          <div className="cards">
            {cards.map((card) => (
              <button key={card.uid} type="button" className="chip" onClick={() => void verify(card.uid)}>
                {card.name}
                <span>
                  {card.role} · {card.uid}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dash">
      <header className="topbar">
        <div>
          <p className="eyebrow">LifeSOS</p>
          <h1>Command Center</h1>
        </div>
        <div className="who">
          <span className="avatar">{staff.initials ?? "AD"}</span>
          <div>
            <strong>
              {staff.name}, {staff.displayRole ?? "Admin"}
            </strong>
            <p className="hint">Live hospital board</p>
          </div>
          <button type="button" className="btn" onClick={() => setStaff(null)}>
            Log out
          </button>
        </div>
      </header>

      {error ? <p className="error" style={{ padding: "0 1.4rem" }}>{error}</p> : null}

      <div className="grid">
        <section>
          <p className="eyebrow">Emergencies</p>
          <div className="row">
            {(overview?.emergencies ?? []).map((item) => (
              <article key={item.id} className={`card ${toneFor(item.status, item.priority)}`}>
                <p className="status">{item.priority} · {item.status.replaceAll("_", " ")}</p>
                <h3>{item.patient.fullName}</h3>
                <p>
                  {item.ambulanceId ?? "No ambulance"}
                  {item.zoneCode ? ` · ${item.zoneCode}` : ""}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <p className="eyebrow">Ambulances</p>
          <div className="row">
            {(overview?.ambulances ?? []).map((item) => (
              <article key={item.id} className={`card ${toneFor(item.status)}`}>
                <p className="status">{item.status}</p>
                <h3>{item.code}</h3>
                <p>{item.plate_number}</p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <p className="eyebrow">Beds</p>
          <div className="row">
            {(overview?.beds ?? []).map((item) => (
              <article key={item.id} className={`card ${toneFor(item.status)}`}>
                <p className="status">{item.status.replaceAll("_", " ")}</p>
                <h3>
                  {item.zone_code} · {item.bed_number}
                </h3>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
