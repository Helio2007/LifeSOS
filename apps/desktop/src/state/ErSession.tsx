import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  Emergency,
  EmergencyStatus,
  RfidVerifyResponse,
} from "@lifesos/contracts";
import { WS_EVENTS } from "@lifesos/contracts";
import type { AnnouncementBanner } from "@lifesos/er-floor";
import { toAmbulanceMarkers, type AmbulanceMarker } from "@lifesos/er-floor";
import { api, USE_MOCK } from "../api/client";
import { API_BASE } from "../api/http";
import type { BindTarget, DemoCard } from "../api/http";
import type { ErRoomView } from "../api/rooms";
import { connectStomp } from "../api/ws";
import { ApiError, DEMO_RFID_CARDS } from "../mock/inProcessApi";
import { playAlertSound, stopAlertSound, unlockAudio } from "../audio/alertSound";
import { prefersReducedMotion } from "../staff/identity";

const SESSION_KEY = "lifesos.er.session.v1";

interface PersistedSession {
  token: string;
  staff: RfidVerifyResponse;
  loggedInAt: string;
  lastUid: string | null;
  selectedBedId: string | null;
  selectedId: string | null;
  roomFilter: string;
}

interface ErContextValue {
  staff: RfidVerifyResponse | null;
  pendingStaff: RfidVerifyResponse | null;
  locked: boolean;
  loggedInAt: string | null;
  emergencies: Emergency[];
  rooms: ErRoomView[];
  selectedId: string | null;
  selectedBedId: string | null;
  roomFilter: string;
  pendingAlert: Emergency | null;
  rfidError: string | null;
  rfidBusy: boolean;
  lastUid: string | null;
  unknownUid: string | null;
  usingBackend: boolean;
  demoCards: Array<{ uid: string; name: string; role: string }>;
  bindTargets: BindTarget[];
  busy: boolean;
  selected: Emergency | null;
  ambulances: AmbulanceMarker[];
  hospitalLat: number;
  hospitalLng: number;
  announcements: AnnouncementBanner[];
  reconnecting: boolean;
  toast: string | null;
  ackAnnouncement: (id: string) => void;
  markArrived: (emergencyId: string) => Promise<void>;
  verifyRfid: (uid: string) => Promise<void>;
  bindRfid: (username: string) => Promise<void>;
  lockDesk: () => void;
  selectCase: (id: string) => void;
  selectBed: (id: string | null) => void;
  setRoomFilter: (code: string) => void;
  ackAlert: () => void;
  updateStatus: (status: EmergencyStatus, emergencyId?: string) => Promise<void>;
  addNote: (text: string, emergencyId?: string) => Promise<void>;
  movePatient: (emergencyId: string, toBedId: string) => Promise<void>;
  setBedStatus: (bedId: string, status: string) => Promise<void>;
  setRoomStatus: (code: string, status: string) => Promise<void>;
}

const ErContext = createContext<ErContextValue | null>(null);

async function pause(ms: number) {
  if (prefersReducedMotion()) return;
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

function readSession(): PersistedSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedSession;
  } catch {
    return null;
  }
}

export function ErProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(readSession);
  const [staff, setStaff] = useState<RfidVerifyResponse | null>(boot?.staff ?? null);
  const [pendingStaff, setPendingStaff] = useState<RfidVerifyResponse | null>(null);
  const [loggedInAt, setLoggedInAt] = useState<string | null>(boot?.loggedInAt ?? null);
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [rooms, setRooms] = useState<ErRoomView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(boot?.selectedId ?? null);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(boot?.selectedBedId ?? null);
  const [roomFilter, setRoomFilter] = useState(boot?.roomFilter || "ALL");
  const [pendingAlert, setPendingAlert] = useState<Emergency | null>(null);
  const [rfidError, setRfidError] = useState<string | null>(null);
  const [rfidBusy, setRfidBusy] = useState(false);
  const [lastUid, setLastUid] = useState<string | null>(boot?.lastUid ?? null);
  const [unknownUid, setUnknownUid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoCards, setDemoCards] = useState(DEMO_RFID_CARDS);
  const [bindTargets, setBindTargets] = useState<BindTarget[]>([]);
  const [usingBackend, setUsingBackend] = useState(!USE_MOCK);
  const [ambulances, setAmbulances] = useState<AmbulanceMarker[]>([]);
  const [hospitalLat, setHospitalLat] = useState(41.3342);
  const [hospitalLng, setHospitalLng] = useState(19.8348);
  const [announcements, setAnnouncements] = useState<AnnouncementBanner[]>([]);
  const [reconnecting, setReconnecting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const upsert = useCallback((incoming: Emergency) => {
    setEmergencies((prev) => {
      const without = prev.filter((item) => item.id !== incoming.id);
      return [incoming, ...without].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    });
  }, []);

  useEffect(() => {
    if (USE_MOCK) {
      return;
    }
    void Promise.all([api.demoCards(), api.bindTargets()])
      .then(([cards, targets]: [DemoCard[], BindTarget[]]) => {
        setUsingBackend(true);
        setDemoCards(cards);
        setBindTargets(targets);
      })
      .catch(() => {
        setUsingBackend(false);
      });
  }, []);

  const loadDesk = useCallback(async (token: string) => {
    const [cases, roomRows, fleet] = await Promise.all([
      api.listEmergencies(token),
      api.listRooms(token).catch(() => [] as ErRoomView[]),
      api.listAmbulances(token).catch(() => [] as Record<string, unknown>[]),
    ]);
    setEmergencies(cases);
    setRooms(roomRows);
    const rows = fleet as Array<Record<string, unknown>>;
    if (rows[0]?.hospitalLat != null) setHospitalLat(Number(rows[0].hospitalLat));
    if (rows[0]?.hospitalLng != null) setHospitalLng(Number(rows[0].hospitalLng));
    setAmbulances(toAmbulanceMarkers(rows as Parameters<typeof toAmbulanceMarkers>[0]));
  }, []);

  useEffect(() => {
    if (!staff?.token) return;
    const timer = window.setInterval(() => {
      void loadDesk(staff.token);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [loadDesk, staff]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!staff?.token || USE_MOCK) return;
    const isHead = (staff.displayRole ?? "").toLowerCase().includes("head");
    const destinations = isHead
      ? ["/topic/er"]
      : (staff.myRooms ?? (staff.zoneCode ? [staff.zoneCode] : [])).map((code) => `/topic/er/${code}`);
    if (destinations.length === 0) return;
    return connectStomp({
      httpBase: API_BASE,
      token: staff.token,
      destinations,
      onStatus: setReconnecting,
      onReconnect: () => {
        void loadDesk(staff.token);
      },
      onEvent: (event) => {
        const type = String(event.type ?? "");
        const payload = (event.payload ?? {}) as Record<string, unknown>;
        if (type === WS_EVENTS.EMERGENCY_CREATED && isHead) {
          const incoming = payload as unknown as Emergency;
          if (incoming?.id && incoming.patient) {
            setPendingAlert(incoming);
            playAlertSound();
          }
          void loadDesk(staff.token);
          return;
        }
        if (type === WS_EVENTS.INCOMING_ASSIGNED && !isHead) {
          const eta = payload.eta ? String(payload.eta) : "";
          setToast(String(payload.message ?? "Incoming patient") + (eta ? ` · ${eta}` : ""));
          playAlertSound();
          void loadDesk(staff.token);
          return;
        }
        if (type === WS_EVENTS.ANNOUNCEMENT) {
          const banner: AnnouncementBanner = {
            id: String(payload.id ?? crypto.randomUUID()),
            severity: String(payload.severity ?? "INFO"),
            body: String(payload.body ?? ""),
            target: String(payload.target ?? "ALL"),
          };
          setAnnouncements((prev) => [banner, ...prev.filter((item) => item.id !== banner.id)]);
          if (banner.severity === "INFO") {
            window.setTimeout(() => {
              setAnnouncements((prev) => prev.filter((item) => item.id !== banner.id));
            }, 8000);
          }
          return;
        }
        if (type === WS_EVENTS.AMBULANCE_LOCATION) {
          void loadDesk(staff.token);
          return;
        }
        if (type === WS_EVENTS.BED_UPDATED || type === WS_EVENTS.EMERGENCY_UPDATED) {
          const zone = String(payload.zoneCode ?? "");
          const movedBy = payload.movedBy ? String(payload.movedBy) : "the head doctor";
          if (!isHead && zone && staff.myRooms && !staff.myRooms.includes(zone) && selectedBedId) {
            setToast(`Moved to ${zone} by ${movedBy}`);
            setSelectedBedId(null);
            setSelectedId(null);
          }
          void loadDesk(staff.token);
        }
      },
    });
  }, [loadDesk, selectedBedId, staff]);

  useEffect(() => {
    let cancelled = false;
    const saved = readSession();
    if (!saved?.token) return;
    void (async () => {
      try {
        let next = saved.staff;
        try {
          next = await api.sessionMe(saved.token);
        } catch {
          await api.listRooms(saved.token);
          next = { ...saved.staff, token: saved.token };
        }
        if (cancelled) return;
        setStaff(next);
        setLoggedInAt(saved.loggedInAt);
        setSelectedBedId(saved.selectedBedId);
        setSelectedId(saved.selectedId);
        setRoomFilter(saved.roomFilter || "ALL");
        setLastUid(saved.lastUid);
        await loadDesk(next.token);
      } catch {
        if (!cancelled) {
          sessionStorage.removeItem(SESSION_KEY);
          setStaff(null);
          setLoggedInAt(null);
          setSelectedBedId(null);
          setSelectedId(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDesk]);

  useEffect(() => {
    if (!staff) {
      sessionStorage.removeItem(SESSION_KEY);
      return;
    }
    const payload: PersistedSession = {
      token: staff.token,
      staff,
      loggedInAt: loggedInAt ?? new Date().toISOString(),
      lastUid,
      selectedBedId,
      selectedId,
      roomFilter,
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  }, [staff, loggedInAt, lastUid, selectedBedId, selectedId, roomFilter]);

  const verifyRfid = useCallback(
    async (uid: string) => {
      setLastUid(uid);
      setUnknownUid(null);
      setRfidBusy(true);
      setRfidError(null);
      setPendingStaff(null);
      try {
        await unlockAudio();
        const next = await api.verifyRfid({ uid, client: "DESKTOP" });
        setPendingStaff(next);
        await pause(700);
        setStaff(next);
        setLoggedInAt(new Date().toISOString());
        setSelectedBedId(null);
        setSelectedId(null);
        setUnknownUid(null);
        await loadDesk(next.token);
      } catch (error) {
        setStaff(null);
        setPendingStaff(null);
        const apiError = error instanceof ApiError ? error : null;
        const message = apiError?.message ?? "RFID verify failed";
        setRfidError(message);
        if (apiError?.details.error === "UNKNOWN_UID" && apiError.details.uid) {
          setUnknownUid(apiError.details.uid);
        }
      } finally {
        setRfidBusy(false);
      }
    },
    [loadDesk],
  );

  const bindRfid = useCallback(
    async (username: string) => {
      if (!unknownUid) return;
      setRfidBusy(true);
      setRfidError(null);
      try {
        await unlockAudio();
        const next = await api.bindRfid(unknownUid, username);
        setPendingStaff(next);
        await pause(700);
        setStaff(next);
        setLoggedInAt(new Date().toISOString());
        setSelectedBedId(null);
        setSelectedId(null);
        setUnknownUid(null);
        const cards = await api.demoCards();
        setDemoCards(cards);
        await loadDesk(next.token);
      } catch (error) {
        const message = error instanceof ApiError ? error.message : "RFID bind failed";
        setRfidError(message);
      } finally {
        setRfidBusy(false);
      }
    },
    [loadDesk, unknownUid],
  );

  const lockDesk = useCallback(() => {
    stopAlertSound();
    sessionStorage.removeItem(SESSION_KEY);
    setStaff(null);
    setPendingStaff(null);
    setLoggedInAt(null);
    setRfidError(null);
    setUnknownUid(null);
    setRooms([]);
    setEmergencies([]);
    setSelectedId(null);
    setSelectedBedId(null);
    setRoomFilter("ALL");
    setPendingAlert(null);
    setAmbulances([]);
    setAnnouncements([]);
    setToast(null);
    setReconnecting(false);
  }, []);

  const selectCase = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  const selectBed = useCallback((id: string | null) => {
    setSelectedBedId(id);
  }, []);

  const ackAlert = useCallback(() => {
    stopAlertSound();
    setPendingAlert(null);
  }, []);

  const requireStaff = useCallback(() => {
    if (!staff) {
      throw new ApiError(403, "Scan an RFID card to unlock the terminal");
    }
    return staff;
  }, [staff]);

  const updateStatus = useCallback(
    async (status: EmergencyStatus, emergencyId?: string) => {
      const id = emergencyId ?? selectedId;
      if (!id) return;
      const actor = requireStaff();
      setBusy(true);
      try {
        const updated = await api.updateStatus(id, status, actor);
        upsert(updated);
        setSelectedId(id);
        if (actor.token) await loadDesk(actor.token);
      } finally {
        setBusy(false);
      }
    },
    [loadDesk, requireStaff, selectedId, upsert],
  );

  const addNote = useCallback(
    async (text: string, emergencyId?: string) => {
      const id = emergencyId ?? selectedId;
      if (!id) return;
      const actor = requireStaff();
      setBusy(true);
      try {
        const updated = await api.addNote(id, text, actor);
        upsert(updated);
        setSelectedId(id);
      } finally {
        setBusy(false);
      }
    },
    [requireStaff, selectedId, upsert],
  );

  const movePatient = useCallback(
    async (emergencyId: string, toBedId: string) => {
      const actor = requireStaff();
      if (!actor.token) return;
      setBusy(true);
      try {
        const updated = await api.movePatient(actor.token, emergencyId, toBedId);
        upsert(updated);
        await loadDesk(actor.token);
      } finally {
        setBusy(false);
      }
    },
    [loadDesk, requireStaff, upsert],
  );

  const setBedStatus = useCallback(
    async (bedId: string, status: string) => {
      const actor = requireStaff();
      if (!actor.token) return;
      setBusy(true);
      try {
        await api.setBedStatus(actor.token, bedId, status);
        await loadDesk(actor.token);
      } finally {
        setBusy(false);
      }
    },
    [loadDesk, requireStaff],
  );

  const markArrived = useCallback(
    async (emergencyId: string) => {
      const actor = requireStaff();
      if (!actor.token) return;
      setBusy(true);
      try {
        const updated = await api.arrive(actor.token, emergencyId);
        upsert(updated);
        await loadDesk(actor.token);
      } finally {
        setBusy(false);
      }
    },
    [loadDesk, requireStaff, upsert],
  );

  const ackAnnouncement = useCallback((id: string) => {
    setAnnouncements((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setRoomStatus = useCallback(
    async (code: string, status: string) => {
      const actor = requireStaff();
      if (!actor.token) return;
      setBusy(true);
      try {
        await api.setRoomStatus(actor.token, code, status);
        await loadDesk(actor.token);
      } finally {
        setBusy(false);
      }
    },
    [loadDesk, requireStaff],
  );

  const selected = useMemo(
    () => emergencies.find((item) => item.id === selectedId) ?? null,
    [emergencies, selectedId],
  );

  const value = useMemo<ErContextValue>(
    () => ({
      staff,
      pendingStaff,
      locked: !staff,
      loggedInAt,
      emergencies,
      rooms,
      selectedId,
      selectedBedId,
      roomFilter,
      pendingAlert,
      rfidError,
      rfidBusy,
      lastUid,
      unknownUid,
      usingBackend,
      demoCards,
      bindTargets,
      busy,
      selected,
      ambulances,
      hospitalLat,
      hospitalLng,
      announcements,
      reconnecting,
      toast,
      ackAnnouncement,
      markArrived,
      verifyRfid,
      bindRfid,
      lockDesk,
      selectCase,
      selectBed,
      setRoomFilter,
      ackAlert,
      updateStatus,
      addNote,
      movePatient,
      setBedStatus,
      setRoomStatus,
    }),
    [
      staff,
      pendingStaff,
      loggedInAt,
      emergencies,
      rooms,
      selectedId,
      selectedBedId,
      roomFilter,
      pendingAlert,
      rfidError,
      rfidBusy,
      lastUid,
      unknownUid,
      usingBackend,
      demoCards,
      bindTargets,
      busy,
      selected,
      ambulances,
      hospitalLat,
      hospitalLng,
      announcements,
      reconnecting,
      toast,
      ackAnnouncement,
      markArrived,
      verifyRfid,
      bindRfid,
      lockDesk,
      selectCase,
      selectBed,
      ackAlert,
      updateStatus,
      addNote,
      movePatient,
      setBedStatus,
      setRoomStatus,
    ],
  );

  return <ErContext.Provider value={value}>{children}</ErContext.Provider>;
}

export function useEr(): ErContextValue {
  const value = useContext(ErContext);
  if (!value) {
    throw new Error("useEr must be used inside ErProvider");
  }
  return value;
}
