import { useCallback, useEffect, useMemo, useState } from "react";
import type { RfidVerifyResponse } from "@lifesos/contracts";
import { WS_EVENTS } from "@lifesos/contracts";
import {
  AnnouncementBanners,
  AppNav,
  DirectoryPanel,
  FloorErrorBoundary,
  LiveErFloor,
  LiveMap,
  PatientNotesPanel,
  TeamChatPanel,
  floorRoleOf,
  toAmbulanceMarkers,
  toFloorCases,
  toFloorRooms,
  type AmbulanceMarker,
  type AnnouncementBanner,
  type AppView,
  type DirectoryStaff,
  type FloorCase,
  type FloorRole,
  type FloorRoomInput,
  type TeamMessage,
} from "@lifesos/er-floor";
import { RfidCatcher } from "./RfidCatcher";
import { DispatchDrawer } from "./DispatchDrawer";
import { connectStomp } from "./ws";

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
    bedStatus?: string | null;
    etaMinutes?: number | null;
    noBedAssigned?: boolean;
    origin?: string | null;
    incidentType?: string | null;
    patient?: { fullName?: string | null; age?: number; sex?: string } | null;
    vitals?: {
      heartRateBpm: number;
      systolicMmhg: number;
      diastolicMmhg: number;
      spo2Percent: number;
      respiratoryRate: number;
      temperatureC: number;
      consciousness?: string | null;
    } | null;
    notes?: Array<{
      id: string;
      text: string;
      authorStaffId?: string;
      authorName?: string;
      createdAt?: string;
      category?: string;
    }>;
  }>;
  ambulances: Array<{
    id: string;
    code?: string;
    vehicle_code?: string;
    status: string;
    plate_number?: string;
    latitude?: number | null;
    longitude?: number | null;
    etaMinutes?: number | null;
    trail?: Array<{ lat?: number; lng?: number }>;
  }>;
  beds: Array<{ id: string; bed_number: string; status: string; zone_code: string }>;
  hospital?: { lat: number; lng: number };
  announcements?: AnnouncementBanner[];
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
  const [reconnecting, setReconnecting] = useState(true);
  const [banners, setBanners] = useState<AnnouncementBanner[]>([]);
  const [demoCards, setDemoCards] = useState<Array<{ uid: string; name: string; role: string }>>([]);
  const [view, setView] = useState<AppView>("floor");
  const [clock, setClock] = useState(() => new Date());
  const [toast, setToast] = useState<string | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [directoryStaff, setDirectoryStaff] = useState<DirectoryStaff[]>([]);
  const [chatMessages, setChatMessages] = useState<TeamMessage[]>([]);
  const [selectedEmergencyId, setSelectedEmergencyId] = useState<string | null>(null);
  const [chatUnread, setChatUnread] = useState(0);
  const [notesUnread, setNotesUnread] = useState(0);
  const [dmUserId, setDmUserId] = useState<string | null>(null);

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
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    void fetch(`${API}/api/rfid/demo-cards`)
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: Array<{ uid: string; name: string; role: string }>) => setDemoCards(rows ?? []))
      .catch(() => setDemoCards([]));
  }, []);

  const loadOverview = useCallback(
    (token: string) => {
      void fetch(`${API}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${token}` },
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
          setOverview(data);
          setError(null);
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "Failed to load");
        });
    },
    [],
  );

  useEffect(() => {
    if (!staff) {
      setOverview(null);
      setBanners([]);
      return;
    }
    loadOverview(staff.token);
    void fetch(`${API}/api/er/directory`, { headers: { Authorization: `Bearer ${staff.token}` } })
      .then((res) => (res.ok ? res.json() : { staff: [] }))
      .then((data: { staff?: DirectoryStaff[] }) => setDirectoryStaff(data.staff ?? []))
      .catch(() => setDirectoryStaff([]));
    void fetch(`${API}/api/er/chat`, { headers: { Authorization: `Bearer ${staff.token}` } })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: TeamMessage[]) => setChatMessages(rows ?? []))
      .catch(() => setChatMessages([]));
    const timer = window.setInterval(() => loadOverview(staff.token), 4000);
    return () => window.clearInterval(timer);
  }, [loadOverview, staff]);

  useEffect(() => {
    if (!staff?.token) return;
    return connectStomp({
      httpBase: API,
      token: staff.token,
      destinations: ["/topic/command", "/topic/chat"],
      onStatus: setReconnecting,
      onReconnect: () => loadOverview(staff.token),
      onEvent: (event) => {
        const type = String(event.type ?? "");
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        if (type === WS_EVENTS.EMERGENCY_CREATED) {
          const patient = payload.patient as { fullName?: string | null } | undefined;
          const incident = payload.incidentType != null ? String(payload.incidentType) : "Incoming patient";
          setToast(`${incident} · ${patient?.fullName ?? "Inbound"} dispatched`);
        }
        if (type === WS_EVENTS.CHAT_MESSAGE) {
          const incoming: TeamMessage = {
            id: String(payload.id ?? crypto.randomUUID()),
            body: String(payload.body ?? ""),
            target: payload.target != null ? String(payload.target) : undefined,
            kind: payload.kind != null ? String(payload.kind) : undefined,
            channelId: payload.channelId != null ? String(payload.channelId) : undefined,
            author: payload.author != null ? String(payload.author) : undefined,
            authorId: payload.authorId != null ? String(payload.authorId) : undefined,
            authorRole: payload.authorRole != null ? String(payload.authorRole) : undefined,
            createdAt: payload.createdAt != null ? String(payload.createdAt) : undefined,
          };
          setChatUnread((n) => n + 1);
          setChatMessages((prev) =>
            prev.some((row) => row.id === incoming.id) ? prev : [...prev, incoming],
          );
        }
        if (type === WS_EVENTS.ANNOUNCEMENT) {
          const banner: AnnouncementBanner = {
            id: String(payload.id ?? crypto.randomUUID()),
            severity: String(payload.severity ?? "INFO"),
            body: String(payload.body ?? ""),
            target: String(payload.target ?? "ALL"),
          };
          setBanners((prev) => [banner, ...prev.filter((item) => item.id !== banner.id)]);
          if (banner.severity === "INFO") {
            window.setTimeout(() => {
              setBanners((prev) => prev.filter((item) => item.id !== banner.id));
            }, 8000);
          }
        }
        loadOverview(staff.token);
      },
    });
  }, [loadOverview, staff]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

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
            {demoCards.length > 0 ? (
              <div className="demo-cards">
                {demoCards.map((card) => (
                  <button
                    key={card.uid}
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => void verify(card.uid)}
                  >
                    {card.name}
                    <span className="hint"> · {card.role}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <>
        {toast ? <p className="ls-toast dispatch-toast">{toast}</p> : null}
        <DispatchDrawer
          open={dispatchOpen}
          onClose={() => setDispatchOpen(false)}
          apiBase={API}
          token={staff.token}
          ambulances={toAmbulanceMarkers(overview?.ambulances ?? [])}
          incoming={(overview?.emergencies ?? [])
            .filter((item) => item.status === "CREATED" || item.status === "EN_ROUTE")
            .map((item) => ({
              id: item.id,
              status: item.status,
              priority: item.priority,
              eta: item.eta,
              etaMinutes: item.etaMinutes,
              ambulanceId: item.ambulanceId,
              incidentType: item.incidentType,
              patient: item.patient,
            }))}
          onDispatched={(name) => {
            setToast(`Incoming patient sent · ${name}`);
            loadOverview(staff.token);
          }}
          onArrived={(id) => {
            void fetch(`${API}/api/admin/emergencies/${id}/arrive`, {
              method: "POST",
              headers: { Authorization: `Bearer ${staff.token}` },
            }).then(() => {
              setToast("Marked arrived");
              loadOverview(staff.token);
            });
          }}
        />
        <div className="dash dash--app">
          <header className="topbar">
            <div>
              <p className="eyebrow">LifeSOS</p>
              <h1>Command Center</h1>
            </div>
            <div className="who">
              <span className="clock">{clock.toLocaleTimeString()}</span>
              {reconnecting ? (
                <span className="ls-reconnect">Reconnecting</span>
              ) : (
                <span className="pill pill--ok">Connected</span>
              )}
              <button type="button" className="btn btn--cta" onClick={() => setDispatchOpen(true)}>
                Dispatch Patient
              </button>
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  void fetch(`${API}/api/demo/reset`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${staff.token}` },
                  }).then(() => {
                    setToast("Demo reset");
                    loadOverview(staff.token);
                  });
                }}
              >
                Reset Demo
              </button>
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
            </div>
          </header>

          <AppNav
            view={view}
            onView={(next) => {
              setView(next);
              if (next === "chat") setChatUnread(0);
              if (next === "notes") setNotesUnread(0);
            }}
            chatUnread={chatUnread}
            notesUnread={notesUnread}
            staff={{
              name: staff.name,
              role: staff.role,
              displayRole: staff.displayRole,
              rfidUid: lastUid,
              initials: staff.initials,
            }}
            onLogout={() => {
              setStaff(null);
              setPending(null);
              setError(null);
            }}
          />
          <div className="dash__main">
            <div>
              <AnnouncementBanners
                items={banners}
                onAck={(id) => setBanners((prev) => prev.filter((item) => item.id !== id))}
              />
              {error ? <p className="error" style={{ padding: "0 1.4rem" }}>{error}</p> : null}
            </div>
            <CommandFloor
              overview={overview}
              role={floorRoleOf(staff)}
              token={staff.token}
              view={view}
              onView={setView}
              selectedEmergencyId={selectedEmergencyId}
              onSelectEmergency={setSelectedEmergencyId}
              directoryStaff={directoryStaff}
              chatMessages={chatMessages}
              reconnecting={reconnecting}
              staffId={staff.staffId}
              dmUserId={dmUserId}
              onDmOpened={() => setDmUserId(null)}
              onMessageStaff={(id) => {
                setDmUserId(id);
                setView("chat");
                setChatUnread(0);
              }}
              onOpenNotes={(id) => {
                setSelectedEmergencyId(id);
                setView("notes");
                setNotesUnread(0);
              }}
              onRefresh={() => loadOverview(staff.token)}
              onDispatchOpen={() => setDispatchOpen(true)}
            />
          </div>
        </div>
        </>
      )}
    </>
  );
}

function CommandFloor({
  overview,
  role,
  token,
  onRefresh,
  view,
  onView,
  selectedEmergencyId,
  onSelectEmergency,
  directoryStaff,
  chatMessages,
  reconnecting,
  staffId,
  dmUserId,
  onDmOpened,
  onMessageStaff,
  onOpenNotes,
  onDispatchOpen,
}: {
  overview: Overview | null;
  role: FloorRole;
  token: string;
  onRefresh: () => void;
  view: AppView;
  onView: (view: AppView) => void;
  selectedEmergencyId: string | null;
  onSelectEmergency: (id: string | null) => void;
  directoryStaff: DirectoryStaff[];
  chatMessages: TeamMessage[];
  reconnecting: boolean;
  staffId: string;
  dmUserId: string | null;
  onDmOpened: () => void;
  onMessageStaff: (id: string) => void;
  onOpenNotes: (id: string) => void;
  onDispatchOpen: () => void;
}) {
  const rooms = useMemo(() => roomsFromOverview(overview), [overview]);
  const cases = useMemo(() => toFloorCases(overview?.emergencies ?? []), [overview]);
  const incoming = useMemo(
    () =>
      cases.filter((item) => {
        const status = String(item.status);
        return status === "CREATED" || status === "EN_ROUTE" || (status === "ARRIVED" && !item.bedNumber);
      }),
    [cases],
  );
  const ambulances: AmbulanceMarker[] = useMemo(
    () => toAmbulanceMarkers(overview?.ambulances ?? []),
    [overview],
  );
  const hospitalLat = Number(overview?.hospital?.lat ?? 41.3342);
  const hospitalLng = Number(overview?.hospital?.lng ?? 19.8348);

  if (view === "map") {
    return (
      <div className="command command--map">
        <div className="command__map">
          <FloorErrorBoundary name="command-map">
            <LiveMap ambulances={ambulances} hospitalLat={hospitalLat} hospitalLng={hospitalLng} />
          </FloorErrorBoundary>
        </div>
        <div className="command__panels">
          <FleetPanel ambulances={overview?.ambulances ?? []} token={token} onRefresh={onRefresh} />
          <BroadcastPanel token={token} onRefresh={onRefresh} />
          <IncomingDispatchPanel incoming={incoming} onDispatch={onDispatchOpen} />
        </div>
      </div>
    );
  }
  if (view === "directory") {
    return (
      <DirectoryPanel
        staff={directoryStaff}
        patients={cases}
        onSelectPatient={(item) => {
          onSelectEmergency(item.id);
          onView("floor");
        }}
        onOpenNotes={(item) => onOpenNotes(item.id)}
        onLocate={(item) => {
          onSelectEmergency(item.id);
          onView("floor");
        }}
        onMessage={(person) => onMessageStaff(person.id)}
      />
    );
  }
  if (view === "chat") {
    return (
      <TeamChatPanel
        apiBase={API}
        token={token}
        selfId={staffId}
        staff={directoryStaff}
        incoming={chatMessages[chatMessages.length - 1] ?? null}
        dmUserId={dmUserId}
        onDmOpened={onDmOpened}
      />
    );
  }
  if (view === "notes") {
    return (
      <PatientNotesPanel
        cases={cases}
        selectedId={selectedEmergencyId}
        onSelect={(id) => onSelectEmergency(id)}
        onAddNote={async (id, text, category) => {
          await fetch(`${API}/api/er/emergencies/${id}/notes`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ text, category }),
          });
          onRefresh();
        }}
      />
    );
  }

  return (
    <div className="command command--floor">
      <FloorErrorBoundary name="command-floor">
        <LiveErFloor
          rooms={rooms}
          incoming={incoming}
          cases={cases}
          role={role}
          selectedEmergencyId={selectedEmergencyId}
          onSelectEmergencyId={onSelectEmergency}
          showIncoming
          showLiveMap={false}
          ambulances={ambulances}
          hospitalLat={hospitalLat}
          hospitalLng={hospitalLng}
          reconnecting={reconnecting}
          onBedStatus={(bed) => {
            void fetch(`${API}/api/admin/beds/${bed.id}`, {
              method: "PATCH",
              headers: { Authorization: `Bearer ${token}` },
            }).then(onRefresh);
          }}
          onMove={async (emergencyId, bed) => {
            const res = await fetch(`${API}/api/er/moves`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ emergencyId, toBedId: bed.id }),
            });
            if (!res.ok) {
              const body = (await res.json().catch(() => ({}))) as { message?: string };
              throw new Error(body.message || `HTTP ${res.status}`);
            }
            onRefresh();
          }}
          onArrived={(emergencyId) => {
            void fetch(`${API}/api/admin/emergencies/${emergencyId}/arrive`, {
              method: "POST",
              headers: { Authorization: `Bearer ${token}` },
            }).then(onRefresh);
          }}
          canIntake
          onIntake={async (payload) => {
            const res = await fetch(`${API}/api/er/intake`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(payload),
            });
            if (!res.ok) {
              const body = (await res.json().catch(() => ({}))) as { message?: string };
              throw new Error(body.message || `HTTP ${res.status}`);
            }
            onRefresh();
          }}
          onIntakeEdit={async (id, payload) => {
            const res = await fetch(`${API}/api/er/intake/${id}`, {
              method: "PATCH",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(payload),
            });
            if (!res.ok) {
              const body = (await res.json().catch(() => ({}))) as { message?: string };
              throw new Error(body.message || `HTTP ${res.status}`);
            }
            onRefresh();
          }}
        />
      </FloorErrorBoundary>
    </div>
  );
}

function FleetPanel({
  ambulances,
  token,
  onRefresh,
}: {
  ambulances: Overview["ambulances"];
  token: string;
  onRefresh: () => void;
}) {
  return (
    <section className="card">
      <h3>Ambulances</h3>
      <div className="ls-fleet">
        {ambulances.map((amb) => (
          <label key={amb.id} className="ls-fleet__item">
            <span className={`ls-fleet__dot ls-fleet__dot--${String(amb.status).toLowerCase()}`} />
            <span>{amb.code ?? amb.vehicle_code}</span>
            <select
              value={amb.status}
              onChange={(event) => {
                void fetch(`${API}/api/admin/ambulances/${amb.id}`, {
                  method: "PATCH",
                  headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({ status: event.target.value }),
                }).then(onRefresh);
              }}
            >
              <option value="AVAILABLE">AVAILABLE</option>
              <option value="BUSY">BUSY</option>
              <option value="OFFLINE">OFFLINE</option>
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}

function BroadcastPanel({ token, onRefresh }: { token: string; onRefresh: () => void }) {
  const [severity, setSeverity] = useState("INFO");
  const [target, setTarget] = useState("ALL");
  const [body, setBody] = useState("");
  return (
    <section className="card">
      <h3>Broadcast</h3>
      <form
        className="broadcast"
        onSubmit={(event) => {
          event.preventDefault();
          if (!body.trim()) return;
          void fetch(`${API}/api/admin/announcements`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ severity, target, body }),
          }).then(() => {
            setBody("");
            onRefresh();
          });
        }}
      >
        <select value={severity} onChange={(event) => setSeverity(event.target.value)}>
          <option value="INFO">INFO</option>
          <option value="WARNING">WARNING</option>
          <option value="CRITICAL">CRITICAL</option>
        </select>
        <select value={target} onChange={(event) => setTarget(event.target.value)}>
          <option value="ALL">Everyone</option>
          <option value="ER-A">ER-A</option>
          <option value="ER-B">ER-B</option>
          <option value="TRAUMA">Trauma</option>
          <option value="ICU">ICU</option>
        </select>
        <input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Announcement…"
        />
        <button type="submit" className="btn">
          Send
        </button>
      </form>
    </section>
  );
}

function IncomingDispatchPanel({
  incoming,
  onDispatch,
}: {
  incoming: FloorCase[];
  onDispatch: () => void;
}) {
  return (
    <section className="card">
      <h3>Dispatch</h3>
      <p className="hint">
        {incoming.length === 0 ? "No inbound ambulances." : `${incoming.length} inbound`}
      </p>
      <button type="button" className="btn btn--cta" onClick={onDispatch}>
        Dispatch Patient
      </button>
    </section>
  );
}
