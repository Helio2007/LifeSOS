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
import { api, USE_MOCK } from "../api/client";
import type { BindTarget, DemoCard } from "../api/http";
import type { ErRoomView } from "../api/rooms";
import { ApiError, DEMO_RFID_CARDS } from "../mock/inProcessApi";
import { stopAlertSound, unlockAudio } from "../audio/alertSound";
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
    const [cases, roomRows] = await Promise.all([
      api.listEmergencies(token),
      api.listRooms(token).catch(() => [] as ErRoomView[]),
    ]);
    setEmergencies(cases);
    setRooms(roomRows);
  }, []);

  useEffect(() => {
    if (!staff?.token) return;
    const timer = window.setInterval(() => {
      void loadDesk(staff.token);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [loadDesk, staff]);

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
