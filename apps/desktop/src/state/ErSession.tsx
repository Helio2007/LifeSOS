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
import { api, USE_MOCK } from "../api/client";
import type { BindTarget, DemoCard } from "../api/http";
import type { ErRoomView } from "../api/rooms";
import { ApiError, DEMO_RFID_CARDS } from "../mock/inProcessApi";
import { playAlertSound, stopAlertSound, unlockAudio } from "../audio/alertSound";
import { prefersReducedMotion } from "../staff/identity";

interface ErContextValue {
  staff: RfidVerifyResponse | null;
  pendingStaff: RfidVerifyResponse | null;
  locked: boolean;
  emergencies: Emergency[];
  rooms: ErRoomView[];
  selectedId: string | null;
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
  ackAlert: () => void;
  updateStatus: (status: EmergencyStatus) => Promise<void>;
  addNote: (text: string) => Promise<void>;
  simulateIncoming: () => Promise<void>;
}

const ErContext = createContext<ErContextValue | null>(null);

async function pause(ms: number) {
  if (prefersReducedMotion()) return;
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function ErProvider({ children }: { children: ReactNode }) {
  const [staff, setStaff] = useState<RfidVerifyResponse | null>(null);
  const [pendingStaff, setPendingStaff] = useState<RfidVerifyResponse | null>(null);
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [rooms, setRooms] = useState<ErRoomView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingAlert, setPendingAlert] = useState<Emergency | null>(null);
  const [rfidError, setRfidError] = useState<string | null>(null);
  const [rfidBusy, setRfidBusy] = useState(false);
  const [lastUid, setLastUid] = useState<string | null>(null);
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
    const unsubscribe = api.subscribe((event) => {
      upsert(event.payload);
      if (event.type === WS_EVENTS.EMERGENCY_CREATED) {
        setPendingAlert(event.payload);
        setSelectedId(event.payload.id);
        playAlertSound();
      }
    });
    return () => unsubscribe();
  }, [upsert]);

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
    const incoming = cases.find((item) => item.status === "CREATED" || item.status === "EN_ROUTE");
    if (incoming) {
      setPendingAlert((current) => current ?? incoming);
      setSelectedId((current) => current ?? incoming.id);
    }
  }, []);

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
    setStaff(null);
    setPendingStaff(null);
    setRfidError(null);
    setUnknownUid(null);
    setRooms([]);
  }, []);

  const selectCase = useCallback((id: string) => {
    setSelectedId(id);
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
    async (status: EmergencyStatus) => {
      if (!selectedId) return;
      const actor = requireStaff();
      setBusy(true);
      try {
        const updated = await api.updateStatus(selectedId, status, actor);
        upsert(updated);
      } finally {
        setBusy(false);
      }
    },
    [requireStaff, selectedId, upsert],
  );

  const addNote = useCallback(
    async (text: string) => {
      if (!selectedId) return;
      const actor = requireStaff();
      setBusy(true);
      try {
        const updated = await api.addNote(selectedId, text, actor);
        upsert(updated);
      } finally {
        setBusy(false);
      }
    },
    [requireStaff, selectedId, upsert],
  );

  const simulateIncoming = useCallback(async () => {
    await unlockAudio();
    await api.simulateAmbulanceReport();
  }, []);

  const selected = useMemo(
    () => emergencies.find((item) => item.id === selectedId) ?? null,
    [emergencies, selectedId],
  );

  const value = useMemo<ErContextValue>(
    () => ({
      staff,
      pendingStaff,
      locked: !staff,
      emergencies,
      rooms,
      selectedId,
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
      ackAlert,
      updateStatus,
      addNote,
      simulateIncoming,
    }),
    [
      staff,
      pendingStaff,
      emergencies,
      rooms,
      selectedId,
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
      ackAlert,
      updateStatus,
      addNote,
      simulateIncoming,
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
