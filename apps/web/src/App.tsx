import { useCallback, useEffect, useState } from "react";
import type { RfidVerifyResponse } from "@lifesos/contracts";
import { RfidCatcher } from "./RfidCatcher";

const API = (import.meta.env.VITE_API_BASE as string | undefined) || "http://127.0.0.1:8080";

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

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function App() {
  const [staff, setStaff] = useState<RfidVerifyResponse | null>(null);
  const [pending, setPending] = useState<RfidVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastUid, setLastUid] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);

  const verify = useCallback(async (uid: string) => {
    setLastUid(uid);
    setBusy(true);
    setError(null);
    setPending(null);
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
      setPending(body);
      if (!prefersReducedMotion()) {
        await new Promise((resolve) => window.setTimeout(resolve, 700));
      }
      setStaff(body);
    } catch (err) {
      setPending(null);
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

  const phase = pending ? "ok" : error ? "err" : busy ? "scan" : "idle";

  return (
    <>
      <RfidCatcher onUid={(uid) => void verify(uid)} />
      {!staff ? (
        <div className={`gate gate--${phase}`}>
          <div className="gate__card">
            <p className="eyebrow">LifeSOS · Command Center</p>
            <div className="scan" aria-hidden>
              <span className={phase === "scan" ? "scan__ring scan__ring--live" : "scan__ring"} />
              <em>RFID</em>
            </div>
            {pending ? (
              <>
                <p className="kicker kicker--ok">Signed in</p>
                <h1>
                  {pending.name}, {pending.displayRole ?? "Admin"}
                </h1>
                <p className="lede">Opening the hospital board…</p>
              </>
            ) : error ? (
              <>
                <p className="kicker kicker--err">Access denied</p>
                <h1>Card not accepted</h1>
                <p className="error">{error}</p>
                <p className="lede">Nobody was signed in. Scan an admin card for this console.</p>
              </>
            ) : (
              <>
                <h1>Scan your card</h1>
                <p className="lede">
                  Hold the RFID card to the reader. Only an admin card can open Command Center.
                  Doctor cards are rejected here.
                </p>
              </>
            )}
            <p className="hint">
              USB reader types the UID
              {lastUid ? ` · last ${lastUid.toUpperCase()}` : ""}
              {busy ? " · verifying…" : ""}
            </p>
          </div>
        </div>
      ) : (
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
                <p className="hint">
                  Scan another card to switch
                  {lastUid ? ` · last ${lastUid.toUpperCase()}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setStaff(null);
                  setPending(null);
                  setError(null);
                }}
              >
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
                    <p className="status">
                      {item.priority} · {item.status.replaceAll("_", " ")}
                    </p>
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
      )}
    </>
  );
}
