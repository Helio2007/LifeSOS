import { useCallback, useEffect, useMemo, useState } from "react";
import type { RfidVerifyResponse } from "@lifesos/contracts";
import {
  LiveErFloor,
  floorRoleOf,
  toFloorCases,
  toFloorRooms,
  type FloorRole,
  type FloorRoomInput,
} from "@lifesos/er-floor";
import { RfidCatcher } from "./RfidCatcher";

const API = (import.meta.env.VITE_API_BASE as string | undefined) || "http://127.0.0.1:8080";

interface Overview {
  rooms?: Array<{
    id: string;
    code: string;
    name: string;
    headDoctor?: { name: string } | null;
    beds: FloorRoomInput["beds"];
  }>;
  emergencies: Array<{
    id: string;
    status: string;
    priority: string;
    eta?: string | null;
    ambulanceId?: string;
    assignedDoctor?: string | null;
    zoneCode?: string;
    bedNumber?: string | null;
    patient: { fullName: string; age?: number; sex?: string };
    vitals?: {
      heartRateBpm: number;
      systolicMmhg: number;
      diastolicMmhg: number;
      spo2Percent: number;
      respiratoryRate: number;
      temperatureC: number;
    } | null;
  }>;
  ambulances: Array<{ id: string; code: string; status: string; plate_number: string }>;
  beds: Array<{ id: string; bed_number: string; status: string; zone_code: string }>;
}

function roomsFromOverview(overview: Overview | null): FloorRoomInput[] {
  if (!overview) return [];
  if (overview.rooms?.length) return toFloorRooms(overview.rooms);
  const grouped = new Map<string, FloorRoomInput>();
  for (const bed of overview.beds ?? []) {
    const code = bed.zone_code;
    const room = grouped.get(code) ?? {
      id: code,
      code,
      name: code,
      beds: [],
    };
    room.beds.push({
      id: bed.id,
      bedNumber: bed.bed_number,
      status: bed.status,
    });
    grouped.set(code, room);
  }
  return [...grouped.values()];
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

          <CommandFloor overview={overview} role={floorRoleOf(staff)} />
        </div>
      )}
    </>
  );
}

function CommandFloor({ overview, role }: { overview: Overview | null; role: FloorRole }) {
  const rooms = useMemo(() => roomsFromOverview(overview), [overview]);
  const cases = useMemo(() => toFloorCases(overview?.emergencies ?? []), [overview]);
  const incoming = useMemo(
    () => cases.filter((item) => !item.bedNumber),
    [cases],
  );
  return (
    <LiveErFloor
      rooms={rooms}
      incoming={incoming}
      cases={cases}
      role={role}
    />
  );
}
