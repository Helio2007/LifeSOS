import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Emergency,
  EmergencyStatus,
  RfidVerifyResponse,
} from "@lifesos/contracts";
import { WS_EVENTS, isErCasePayload } from "@lifesos/contracts";
import type { AnnouncementBanner, DirectoryStaff, TeamMessage } from "@lifesos/er-floor";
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
  selectedEmergencyId: string | null;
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
  selectedEmergencyId: string | null;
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
  selectEmergency: (id: string | null) => void;
  setRoomFilter: (code: string) => void;
  ackAlert: () => void;
  updateStatus: (status: EmergencyStatus, emergencyId?: string) => Promise<void>;
  addNote: (text: string, emergencyId?: string, category?: string) => Promise<void>;
  movePatient: (emergencyId: string, toBedId: string) => Promise<void>;
  setBedStatus: (bedId: string, status: string) => Promise<void>;
  setRoomStatus: (code: string, status: string) => Promise<void>;
  createIntake: (payload: unknown) => Promise<void>;
  editIntake: (id: string, payload: unknown) => Promise<void>;
  directoryStaff: DirectoryStaff[];
  chatMessages: TeamMessage[];
  sendChat: (body: string, target: string) => Promise<void>;
}

const ErContext = createContext<ErContextValue | null>(null);

async function pause(ms: number) {
  if (prefersReducedMotion()) return;
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

function patchRoomBeds(rooms: ErRoomView[], payload: Record<string, unknown>): ErRoomView[] {
  const caseLike = isErCasePayload(payload);
  const bedNumber = payload.bedNumber != null ? String(payload.bedNumber) : null;
  const assigned = payload.assignedBedId ?? payload.assigned_bed_id;
  const bedId =
    !caseLike && payload.id
      ? String(payload.id)
      : assigned != null
        ? String(assigned)
        : null;
  const emergencyId = caseLike && payload.id ? String(payload.id) : payload.emergencyId != null ? String(payload.emergencyId) : null;
  const patientName =
    payload.patientName != null
      ? String(payload.patientName)
      : payload.patient && typeof payload.patient === "object" && payload.patient !== null && "fullName" in payload.patient
        ? String((payload.patient as { fullName?: string | null }).fullName ?? "")
        : undefined;
  let found = false;
  const next = rooms.map((room) => ({
    ...room,
    beds: room.beds.map((bed) => {
      if (emergencyId && bed.emergencyId === emergencyId && (!bedId || bed.id !== bedId) && (!bedNumber || bed.bedNumber !== bedNumber)) {
        found = true;
        return {
          ...bed,
          status: bed.status === "RESERVED" ? "AVAILABLE" : "NEEDS_CLEANING",
          patientName: null,
          emergencyId: null,
          caseStatus: null,
          priority: null,
        };
      }
      const match = (bedId && bed.id === bedId) || (bedNumber && bed.bedNumber === bedNumber);
      if (!match) return bed;
      found = true;
      const status = String(
        payload.bedStatus ?? (!caseLike ? payload.status : undefined) ?? bed.status,
      );
      return {
        ...bed,
        status,
        patientName: status === "AVAILABLE" ? null : (patientName ?? bed.patientName),
        emergencyId: status === "AVAILABLE" || status === "NEEDS_CLEANING" ? null : (emergencyId ?? bed.emergencyId),
        caseStatus: caseLike && payload.status ? String(payload.status) : bed.caseStatus,
        priority: payload.priority != null ? String(payload.priority) : bed.priority,
      };
    }),
  }));
  return found ? next : rooms;
}

function patchAmbulanceMarkers(
  prev: AmbulanceMarker[],
  payload: Record<string, unknown>,
): AmbulanceMarker[] {
  const id = String(payload.ambulanceId ?? payload.id ?? "");
  if (!id) return prev;
  const lat = Number(payload.lat ?? payload.latitude);
  const lng = Number(payload.lng ?? payload.longitude);
  const hasFix = Number.isFinite(lat) && Number.isFinite(lng);
  const code = payload.code != null ? String(payload.code) : undefined;
  const status = payload.status != null ? String(payload.status) : undefined;
  const etaMinutes = payload.etaMinutes == null ? undefined : Number(payload.etaMinutes);
  const index = prev.findIndex((row) => row.id === id || (code && row.code === code));
  if (index < 0) {
    if (!hasFix) return prev;
    return [
      ...prev,
      {
        id,
        code: code ?? id,
        status: status ?? "BUSY",
        lat,
        lng,
        etaMinutes: Number.isFinite(etaMinutes) ? etaMinutes : null,
      },
    ];
  }
  const current = prev[index];
  const next = [...prev];
  next[index] = {
    ...current,
    code: code ?? current.code,
    status: status ?? current.status,
    lat: hasFix ? lat : current.lat,
    lng: hasFix ? lng : current.lng,
    etaMinutes: Number.isFinite(etaMinutes as number) ? etaMinutes : current.etaMinutes,
  };
  return next;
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
  const [selectedEmergencyId, setSelectedEmergencyId] = useState<string | null>(
    boot?.selectedEmergencyId ?? null,
  );
  const selectedBedRef = useRef(selectedBedId);
  const selectedEmergencyRef = useRef(selectedEmergencyId);
  selectedBedRef.current = selectedBedId;
  selectedEmergencyRef.current = selectedEmergencyId;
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
  const [reconnecting, setReconnecting] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [directoryStaff, setDirectoryStaff] = useState<DirectoryStaff[]>([]);
  const [chatMessages, setChatMessages] = useState<TeamMessage[]>([]);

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
    const [cases, roomRows, fleet, directory, chat] = await Promise.all([
      api.listEmergencies(token),
      api.listRooms(token).catch(() => [] as ErRoomView[]),
      api.listAmbulances(token).catch(() => [] as Record<string, unknown>[]),
      api.directory(token).catch(() => ({ staff: [] as Array<Record<string, unknown>>, patients: [] })),
      api.listChat(token).catch(() => [] as Array<Record<string, unknown>>),
    ]);
    setEmergencies(cases);
    setRooms(roomRows);
    const rows = fleet as Array<Record<string, unknown>>;
    if (rows[0]?.hospitalLat != null) setHospitalLat(Number(rows[0].hospitalLat));
    if (rows[0]?.hospitalLng != null) setHospitalLng(Number(rows[0].hospitalLng));
    setAmbulances(toAmbulanceMarkers(rows as Parameters<typeof toAmbulanceMarkers>[0]));
    setDirectoryStaff(
      (directory.staff ?? []).map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ""),
        role: String(row.role ?? ""),
        status: row.status != null ? String(row.status) : undefined,
        rfidUid: row.rfidUid != null ? String(row.rfidUid) : null,
        rooms: row.rooms != null ? String(row.rooms) : null,
      })),
    );
    setChatMessages(
      chat.map((row) => ({
        id: String(row.id),
        body: String(row.body ?? ""),
        target: row.target != null ? String(row.target) : undefined,
        author: row.author != null ? String(row.author) : undefined,
        authorRole: row.authorRole != null ? String(row.authorRole) : undefined,
        createdAt: row.createdAt != null ? String(row.createdAt) : undefined,
      })),
    );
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
    const rooms = isHead
      ? ["/topic/er"]
      : (staff.myRooms ?? (staff.zoneCode ? [staff.zoneCode] : [])).map((code) => `/topic/er/${code}`);
    const destinations = [...rooms, "/topic/chat"];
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
          if (incoming?.id) {
            setPendingAlert(incoming);
            try {
              playAlertSound();
            } catch {
              /* headless / autoplay policy — flash still shows */
            }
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
          setChatMessages((prev) =>
            prev.some((row) => row.id === incoming.id) ? prev : [...prev, incoming],
          );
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
          setAmbulances((prev) => patchAmbulanceMarkers(prev, payload));
          if (payload.hospitalLat != null) setHospitalLat(Number(payload.hospitalLat));
          if (payload.hospitalLng != null) setHospitalLng(Number(payload.hospitalLng));
          return;
        }
        if (type === WS_EVENTS.BED_UPDATED || type === WS_EVENTS.EMERGENCY_UPDATED) {
          const zone = payload.zoneCode != null ? String(payload.zoneCode) : "";
          const movedBy = payload.movedBy ? String(payload.movedBy) : "the head doctor";
          const caseLike = isErCasePayload(payload);
          const emergencyId = caseLike && payload.id ? String(payload.id) : null;
          if (
            !isHead &&
            zone &&
            staff.myRooms &&
            !staff.myRooms.includes(zone) &&
            (selectedEmergencyRef.current === emergencyId || selectedBedRef.current)
          ) {
            setToast(`Moved to ${zone} by ${movedBy}`);
            setSelectedBedId(null);
            setSelectedEmergencyId(null);
            setSelectedId(null);
          }
          if (caseLike && payload.id) {
            upsert(payload as unknown as Emergency);
          }
          setRooms((prev) => patchRoomBeds(prev, payload));
          void loadDesk(staff.token);
        }
      },
    });
  }, [loadDesk, staff, upsert]);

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
        setSelectedEmergencyId(saved.selectedEmergencyId ?? null);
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
          setSelectedEmergencyId(null);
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
      selectedEmergencyId,
      selectedId,
      roomFilter,
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  }, [staff, loggedInAt, lastUid, selectedBedId, selectedEmergencyId, selectedId, roomFilter]);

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
        setSelectedEmergencyId(null);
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
        setSelectedEmergencyId(null);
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
    setSelectedEmergencyId(null);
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

  const selectEmergency = useCallback((id: string | null) => {
    setSelectedEmergencyId(id);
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
    async (text: string, emergencyId?: string, category?: string) => {
      const id = emergencyId ?? selectedId;
      if (!id) return;
      const actor = requireStaff();
      setBusy(true);
      try {
        const updated = await api.addNote(id, text, actor, category);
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
        setSelectedEmergencyId(emergencyId);
        await loadDesk(actor.token);
      } catch (error) {
        const message = error instanceof ApiError ? error.message : "Move failed";
        setToast(message);
        throw error;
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

  const sendChat = useCallback(
    async (body: string, target: string) => {
      const actor = requireStaff();
      if (!actor.token) return;
      const row = await api.postChat(actor.token, body, target);
      const incoming: TeamMessage = {
        id: String(row.id ?? crypto.randomUUID()),
        body: String(row.body ?? body),
        target: row.target != null ? String(row.target) : target,
        kind: row.kind != null ? String(row.kind) : undefined,
        channelId: row.channelId != null ? String(row.channelId) : undefined,
        author: row.author != null ? String(row.author) : actor.name,
        authorId: row.authorId != null ? String(row.authorId) : actor.staffId,
        authorRole: row.authorRole != null ? String(row.authorRole) : undefined,
        createdAt: row.createdAt != null ? String(row.createdAt) : undefined,
      };
      setChatMessages((prev) =>
        prev.some((item) => item.id === incoming.id) ? prev : [...prev, incoming],
      );
    },
    [requireStaff],
  );

  const createIntake = useCallback(
    async (payload: unknown) => {
      const actor = requireStaff();
      if (!actor.token) return;
      const updated = await api.intake(actor.token, payload);
      upsert(updated);
      await loadDesk(actor.token);
    },
    [loadDesk, requireStaff, upsert],
  );

  const editIntake = useCallback(
    async (id: string, payload: unknown) => {
      const actor = requireStaff();
      if (!actor.token) return;
      const updated = await api.patchIntake(actor.token, id, payload);
      upsert(updated);
      await loadDesk(actor.token);
    },
    [loadDesk, requireStaff, upsert],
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
      selectedEmergencyId,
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
      selectEmergency,
      setRoomFilter,
      ackAlert,
      updateStatus,
      addNote,
      movePatient,
      setBedStatus,
      setRoomStatus,
      createIntake,
      editIntake,
      directoryStaff,
      chatMessages,
      sendChat,
    }),
    [
      staff,
      pendingStaff,
      loggedInAt,
      emergencies,
      rooms,
      selectedId,
      selectedBedId,
      selectedEmergencyId,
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
      selectEmergency,
      ackAlert,
      updateStatus,
      addNote,
      movePatient,
      setBedStatus,
      setRoomStatus,
      createIntake,
      editIntake,
      directoryStaff,
      chatMessages,
      sendChat,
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
