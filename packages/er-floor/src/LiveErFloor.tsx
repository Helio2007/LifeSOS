import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CaseStatus, FloorBed, FloorCase, FloorRoomInput, LiveErFloorProps } from "./types";
import { canAssignPatients } from "./types";
import { isPersistedBed, mergeFloor } from "./layout";
import { FloorMap } from "./FloorMap";
import { IncomingLane } from "./IncomingLane";
import { LiveMap } from "./LiveMap";
import { PatientPanel } from "./PatientPanel";
import { StatusLegend } from "./StatusLegend";
import { FloorErrorBoundary } from "./FloorErrorBoundary";
import { patientNameOf } from "./names";
import { followSelection, indexBeds, indexCases, mergeById, panelCase } from "./floorStore";

const INBOUND = new Set(["CREATED", "EN_ROUTE"]);

function inbound(cases: FloorCase[]): FloorCase[] {
  return cases.filter((item) => {
    const status = String(item.status);
    if (INBOUND.has(status)) return true;
    return status === "ARRIVED" && (item.noBedAssigned || !item.bedNumber);
  });
}

export function LiveErFloor({
  rooms: apiRooms,
  incoming: apiIncoming,
  cases: apiCases = [],
  role,
  zoneCode,
  onAssign,
  onArrived,
  onClean,
  onStatus,
  onMove,
  onBedStatus,
  onNote,
  selectedBedId: selectedBedIdProp,
  onSelectBedId,
  selectedEmergencyId: selectedEmergencyIdProp,
  onSelectEmergencyId,
  roomFilter,
  onRoomFilter,
  mineBedIds = [],
  showIncoming = true,
  showLiveMap = true,
  ambulances = [],
  hospitalLat,
  hospitalLng,
  toast = null,
  reconnecting = false,
  onIntake,
  onIntakeEdit,
  canIntake,
}: LiveErFloorProps) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [internalFilter, setInternalFilter] = useState("ALL");
  const [internalBedId, setInternalBedId] = useState<string | null>(null);
  const [internalEmergencyId, setInternalEmergencyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragEmergencyId, setDragEmergencyId] = useState<string | null>(null);
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  const dropRef = useRef<(bed: FloorBed) => void>(() => undefined);
  const filter = roomFilter ?? internalFilter;
  const selectedBedId = selectedBedIdProp !== undefined ? selectedBedIdProp : internalBedId;
  const selectedEmergencyId =
    selectedEmergencyIdProp !== undefined ? selectedEmergencyIdProp : internalEmergencyId;
  const setFilter = (code: string) => {
    onRoomFilter?.(code);
    if (roomFilter === undefined) setInternalFilter(code);
  };
  const setSelectedBedId = (id: string | null) => {
    onSelectBedId?.(id);
    if (selectedBedIdProp === undefined) setInternalBedId(id);
  };
  const setSelectedEmergencyId = (id: string | null) => {
    onSelectEmergencyId?.(id);
    if (selectedEmergencyIdProp === undefined) setInternalEmergencyId(id);
  };
  const [incomingId, setIncomingId] = useState<string | null>(null);
  const [rippleId, setRippleId] = useState<string | null>(null);
  const [sweepId, setSweepId] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Record<string, Partial<FloorBed>>>({});
  const [localCases, setLocalCases] = useState<FloorCase[]>([]);
  const [mapCollapsed, setMapCollapsed] = useState(!showLiveMap);
  const prevSig = useRef<Map<string, string>>(new Map());
  const assignOk = canAssignPatients(role);

  const pulse = useCallback((bedId: string, sweep = false) => {
    setRippleId(bedId);
    if (sweep) setSweepId(bedId);
    window.setTimeout(() => {
      setRippleId((current) => (current === bedId ? null : current));
      if (sweep) setSweepId((current) => (current === bedId ? null : current));
    }, 420);
  }, []);

  const rooms = useMemo(() => {
    const merged = mergeFloor(apiRooms, { onlyApiRooms: role === "DOCTOR" });
    return merged.map((room) => ({
      ...room,
      beds: room.beds.map((bed) => {
        const extra = overlay[bed.id] ?? overlay[bed.bedNumber];
        if (!extra) return bed;
        return { ...bed, ...extra };
      }),
    }));
  }, [apiRooms, overlay, role]);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;

  const visibleRooms = useMemo(() => {
    if (filter === "ALL") return rooms;
    return rooms.filter((room) => room.code === filter);
  }, [filter, rooms]);

  const allCases = useMemo(
    () => mergeById(localCases, apiIncoming, apiCases),
    [apiCases, apiIncoming, localCases],
  );

  useEffect(() => {
    setOverlay((current) => {
      if (Object.keys(current).length === 0) return current;
      const next = { ...current };
      for (const bed of apiRooms.flatMap((room) => room.beds)) {
        const extra = next[bed.id] ?? next[bed.bedNumber];
        if (!extra) continue;
        const caughtUp =
          extra.status &&
          bed.status === extra.status &&
          (extra.emergencyId === undefined || bed.emergencyId === extra.emergencyId);
        const arrived = extra.status === "RESERVED" && bed.status === "OCCUPIED";
        const movedOn = extra.emergencyId && bed.emergencyId && bed.emergencyId !== extra.emergencyId;
        const vacated = extra.emergencyId && !bed.emergencyId && bed.status !== extra.status;
        if (caughtUp || arrived || movedOn || vacated) {
          delete next[bed.id];
          delete next[bed.bedNumber];
        }
      }
      return next;
    });
    setLocalCases((current) => {
      if (current.length === 0) return current;
      const apiIds = new Set([...apiCases, ...apiIncoming].map((item) => item.id));
      return current.filter((item) => {
        if (!apiIds.has(item.id)) return true;
        const fresh = [...apiCases, ...apiIncoming].find((row) => row.id === item.id);
        if (!fresh) return true;
        if (item.bedNumber && fresh.bedNumber && item.bedNumber !== fresh.bedNumber) return false;
        if (item.status !== fresh.status) return false;
        if (Boolean(item.noBedAssigned) !== Boolean(fresh.noBedAssigned)) return false;
        return false;
      });
    });
  }, [apiCases, apiIncoming, apiRooms]);

  const incoming = useMemo(() => inbound(allCases), [allCases]);

  const selectedIncoming =
    incoming.find((item) => item.id === incomingId || item.id === selectedEmergencyId) ?? null;

  useEffect(() => {
    const visible = new Set(
      (filter === "ALL" ? rooms : rooms.filter((room) => room.code === filter)).map((room) => room.code),
    );
    if (role === "DOCTOR" && zoneCode) {
      visible.clear();
      visible.add(zoneCode);
    }
    const followed = followSelection(
      {
        beds: indexBeds(rooms),
        cases: indexCases(allCases),
        selectedEmergencyId,
        selectedBedId,
        dragEmergencyId,
        notice,
      },
      role === "HEAD_DOCTOR" && filter === "ALL" ? null : visible,
    );
    if (followed.notice && followed.notice !== notice) {
      setNotice(followed.notice);
    }
    if (followed.selectedEmergencyId !== selectedEmergencyId) {
      setSelectedEmergencyId(followed.selectedEmergencyId);
    }
    if (followed.selectedBedId !== selectedBedId) {
      setSelectedBedId(followed.selectedBedId);
    }
    if (followed.selectedEmergencyId && incoming.some((item) => item.id === followed.selectedEmergencyId)) {
      setIncomingId(followed.selectedEmergencyId);
    }
    // Selection is derived from the latest keyed store; avoid looping on setter identities.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCases, dragEmergencyId, filter, incoming, rooms, role, selectedBedId, selectedEmergencyId, zoneCode]);

  const snapshot = useMemo(
    () => ({
      beds: indexBeds(rooms),
      cases: indexCases(allCases),
      selectedEmergencyId,
      selectedBedId,
      dragEmergencyId,
      notice,
    }),
    [allCases, dragEmergencyId, notice, rooms, selectedBedId, selectedEmergencyId],
  );
  const selectedBed =
    (selectedBedId ? snapshot.beds[selectedBedId] : null) ??
    (selectedEmergencyId
      ? Object.values(snapshot.beds).find((bed) => bed.emergencyId === selectedEmergencyId) ?? null
      : null);
  const selectedCase = panelCase(snapshot);

  const counts = useMemo(() => {
    const beds = rooms.flatMap((room) => room.beds);
    return {
      available: beds.filter((bed) => bed.status === "AVAILABLE").length,
      occupied: beds.filter((bed) => bed.status === "OCCUPIED").length,
      cleaning: beds.filter((bed) => bed.status === "NEEDS_CLEANING").length,
      incoming: incoming.length,
    };
  }, [incoming.length, rooms]);

  useEffect(() => {
    const next = new Map<string, string>();
    for (const bed of rooms.flatMap((room) => room.beds)) {
      const sig = `${bed.status}|${bed.patientName ?? ""}|${bed.priority ?? ""}`;
      const prev = prevSig.current.get(bed.id);
      if (prev && prev !== sig) pulse(bed.id);
      next.set(bed.id, sig);
    }
    prevSig.current = next;
  }, [pulse, rooms]);

  const occupy = useCallback(
    (bed: FloorBed, floorCase: FloorCase) => {
      if (!isPersistedBed(bed)) {
        setDragEmergencyId(null);
        setNotice("That bed is not in this hospital");
        return;
      }
      const inboundCase = INBOUND.has(String(floorCase.status));
      const occupied: Partial<FloorBed> = {
        status: inboundCase ? "RESERVED" : "OCCUPIED",
        patientName: patientNameOf(floorCase) || bed.patientName,
        priority: floorCase.priority,
        emergencyId: floorCase.id,
        caseStatus: inboundCase ? floorCase.status : "IN_TREATMENT",
        statusChangedAt: new Date().toISOString(),
      };
      setOverlay((current) => {
        const next: Record<string, Partial<FloorBed>> = { ...current, [bed.id]: occupied };
        for (const [key, extra] of Object.entries(current)) {
          if (extra.emergencyId === floorCase.id && key !== bed.id && key !== bed.bedNumber) {
            next[key] = {
              status: "NEEDS_CLEANING",
              patientName: null,
              priority: null,
              emergencyId: null,
              caseStatus: null,
            };
          }
        }
        return next;
      });
      setLocalCases((current) => {
        const next: FloorCase = {
          ...floorCase,
          status: inboundCase ? floorCase.status : "IN_TREATMENT",
          bedNumber: bed.bedNumber,
          zoneCode: bed.roomCode,
          bedStatus: inboundCase ? "RESERVED" : "OCCUPIED",
          noBedAssigned: false,
        };
        return [next, ...current.filter((item) => item.id !== floorCase.id)];
      });
      setIncomingId(inboundCase ? floorCase.id : null);
      setSelectedEmergencyId(floorCase.id);
      pulse(bed.id, true);
      onAssign?.(floorCase.id, { ...bed, ...occupied } as FloorBed);
      const result = onMove?.(floorCase.id, { ...bed, ...occupied } as FloorBed);
      void Promise.resolve(result).catch((error: unknown) => {
        setDragEmergencyId(null);
        setNotice(error instanceof Error ? error.message : "Move failed");
      });
    },
    [onAssign, onMove, pulse],
  );

  const requestMove = useCallback(
    (emergencyId: string, bed: FloorBed) => {
      if (!isPersistedBed(bed)) {
        setDragEmergencyId(null);
        setNotice("That bed is not in this hospital");
        return;
      }
      setDragEmergencyId(emergencyId);
      const result = onMove?.(emergencyId, bed);
      void Promise.resolve(result)
        .then(() => {
          setSelectedEmergencyId(emergencyId);
          setDragEmergencyId(null);
          setNotice(null);
        })
        .catch((error: unknown) => {
          setDragEmergencyId(null);
          setNotice(error instanceof Error ? error.message : "Move failed");
        });
    },
    [onMove],
  );

  const onSelectBed = useCallback(
    (bed: FloorBed) => {
      const currentEmergency =
        selectedEmergencyId ??
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.id === selectedBedId)?.emergencyId ??
        null;
      const current =
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.emergencyId === currentEmergency) ??
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.id === selectedBedId) ??
        null;
      if (
        assignOk &&
        current &&
        (current.status === "OCCUPIED" || current.status === "RESERVED") &&
        current.emergencyId &&
        bed.status === "AVAILABLE" &&
        bed.id !== current.id
      ) {
        requestMove(current.emergencyId, bed);
        return;
      }
      setNotice(null);
      setSelectedBedId(bed.id);
      if (bed.emergencyId) {
        setSelectedEmergencyId(bed.emergencyId);
        setIncomingId(incoming.some((item) => item.id === bed.emergencyId) ? bed.emergencyId : null);
        return;
      }
      if (selectedIncoming || incomingId) {
        return;
      }
      setSelectedEmergencyId(null);
      setIncomingId(null);
    },
    [assignOk, incoming, requestMove, selectedBedId, selectedEmergencyId],
  );

  const onDropCase = useCallback(
    (bed: FloorBed) => {
      if (!assignOk || (bed.status !== "AVAILABLE" && bed.status !== "RESERVED")) {
        setDragEmergencyId(null);
        return;
      }
      if (selectedIncoming) {
        occupy(bed, selectedIncoming);
        setDragEmergencyId(null);
        return;
      }
      const dragged = dragEmergencyId ?? selectedEmergencyId;
      const current =
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.emergencyId === dragged) ??
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.id === selectedBedId) ??
        null;
      if (current?.emergencyId) {
        requestMove(current.emergencyId, bed);
        return;
      }
      setDragEmergencyId(null);
    },
    [assignOk, dragEmergencyId, occupy, requestMove, selectedBedId, selectedEmergencyId, selectedIncoming],
  );

  dropRef.current = onDropCase;

  const beginDrag = useCallback(
    (emergencyId: string, x: number, y: number) => {
      if (!assignOk) return;
      dragOrigin.current = { x, y };
      setDragEmergencyId(emergencyId);
      setNotice(null);
    },
    [assignOk],
  );

  useEffect(() => {
    if (!dragEmergencyId || !assignOk) return;
    const onUp = (event: PointerEvent) => {
      const origin = dragOrigin.current;
      const moved =
        origin != null && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 8;
      dragOrigin.current = null;
      if (!moved) {
        setDragEmergencyId(null);
        return;
      }
      const node = document.elementFromPoint(event.clientX, event.clientY);
      const host = node instanceof Element ? node.closest("[data-lifesos-bed]") : null;
      const bedId = host?.getAttribute("data-lifesos-bed");
      const status = host?.getAttribute("data-bed-status");
      if (bedId && status === "AVAILABLE") {
        const bed = roomsRef.current.flatMap((room) => room.beds).find((row) => row.id === bedId);
        if (bed) {
          dropRef.current(bed);
          return;
        }
      }
      setDragEmergencyId(null);
      setNotice("Could not assign — drop on a glowing available bed");
    };
    window.addEventListener("pointerup", onUp);
    return () => window.removeEventListener("pointerup", onUp);
  }, [assignOk, dragEmergencyId]);

  const confirmAssign = useCallback(() => {
    if (
      !assignOk ||
      !selectedBed ||
      (selectedBed.status !== "AVAILABLE" && selectedBed.status !== "RESERVED") ||
      !selectedIncoming
    ) {
      return;
    }
    occupy(selectedBed, selectedIncoming);
  }, [assignOk, occupy, selectedBed, selectedIncoming]);

  const markClean = useCallback(() => {
    if ((role !== "HEAD_DOCTOR" && role !== "ADMIN") || !selectedBed) return;
    setOverlay((current) => ({
      ...current,
      [selectedBed.id]: {
        status: "AVAILABLE",
        patientName: null,
        priority: null,
        emergencyId: null,
        caseStatus: null,
        statusChangedAt: new Date().toISOString(),
      },
    }));
    pulse(selectedBed.id);
    onClean?.(selectedBed);
    onBedStatus?.(selectedBed, "AVAILABLE");
  }, [onBedStatus, onClean, pulse, role, selectedBed]);

  const updateStatus = useCallback(
    (status: CaseStatus) => {
      if (role !== "HEAD_DOCTOR" || !selectedBed?.emergencyId) return;
      if (zoneCode && selectedBed.roomCode !== zoneCode) return;
      setLocalCases((current) => {
        const hit = allCases.find((item) => item.id === selectedBed.emergencyId);
        if (!hit) return current;
        return [{ ...hit, status, bedStatus: status === "COMPLETED" ? "NEEDS_CLEANING" : hit.bedStatus }, ...current.filter((item) => item.id !== hit.id)];
      });
      setOverlay((current) => ({
        ...current,
        [selectedBed.id]: {
          ...current[selectedBed.id],
          caseStatus: status,
          status: status === "COMPLETED" ? "NEEDS_CLEANING" : "OCCUPIED",
          patientName: status === "COMPLETED" ? null : selectedBed.patientName,
        },
      }));
      pulse(selectedBed.id);
      onStatus?.(selectedBed.emergencyId, status);
    },
    [allCases, onStatus, pulse, role, selectedBed, zoneCode],
  );

  const moveArmed =
    assignOk &&
    Boolean(selectedEmergencyId) &&
    (selectedBed?.status === "OCCUPIED" || selectedBed?.status === "RESERVED");
  const assignMode = assignOk && (Boolean(selectedIncoming) || moveArmed || Boolean(dragEmergencyId));
  const canTreat =
    (role === "DOCTOR" || role === "HEAD_DOCTOR") &&
    Boolean(selectedBed) &&
    (!zoneCode || role === "HEAD_DOCTOR" || selectedBed?.roomCode === zoneCode);

  return (
    <div className={`ls-floor${mapCollapsed ? " ls-floor--map-off" : ""}`} data-theme={theme}>
      {toast || notice ? <p className="ls-toast">{toast ?? notice}</p> : null}
      <header className="ls-bar">
        <div>
          <p className="ls-legend" style={{ marginBottom: 0 }}>
            Live ER floor
          </p>
          <h2>Hospital map</h2>
        </div>
        <div className="ls-counts" aria-label="Live counters">
          <div className="ls-count ls-count--available">
            <b>{counts.available}</b>
            <span>Available</span>
          </div>
          <div className="ls-count ls-count--occupied">
            <b>{counts.occupied}</b>
            <span>Occupied</span>
          </div>
          <div className="ls-count ls-count--cleaning">
            <b>{counts.cleaning}</b>
            <span>Needs cleaning</span>
          </div>
          <div className="ls-count ls-count--incoming">
            <b>{counts.incoming}</b>
            <span>Incoming</span>
          </div>
        </div>
        <div className="ls-bar__tools">
          <label>
            <span className="ls-legend" style={{ margin: 0, marginRight: "0.35rem" }}>
              Room
            </span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="ALL">All rooms</option>
              {rooms.map((room) => (
                <option key={room.code} value={room.code}>
                  {room.code}
                </option>
              ))}
            </select>
          </label>
          <button type="button" aria-pressed={theme === "light"} onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          {showLiveMap ? (
            <button type="button" aria-pressed={!mapCollapsed} onClick={() => setMapCollapsed((open) => !open)}>
              {mapCollapsed ? "Show map" : "Hide map"}
            </button>
          ) : null}
          {reconnecting ? (
            <span className="ls-reconnect">Reconnecting</span>
          ) : (
            <span className="ls-connected">Connected</span>
          )}
        </div>
        <StatusLegend />
      </header>
      <div className="ls-floor__map">
        {showLiveMap ? (
          <FloorErrorBoundary name="map">
            <LiveMap ambulances={ambulances} hospitalLat={hospitalLat} hospitalLng={hospitalLng} />
          </FloorErrorBoundary>
        ) : null}
      </div>
      <div className={`ls-body${showIncoming ? "" : " ls-body--wide"}`}>
        {showIncoming ? (
          <FloorErrorBoundary name="incoming">
            <IncomingLane
              cases={incoming}
              selectedId={incomingId ?? selectedEmergencyId}
              onSelect={(item) => {
                const next = item.id === incomingId ? null : item.id;
                setIncomingId(next);
                setSelectedEmergencyId(next);
                setSelectedBedId(null);
                setNotice(null);
              }}
              ambulances={ambulances}
              canAssign={assignOk}
              onArrived={onArrived}
              canIntake={canIntake ?? (assignOk || role === "DOCTOR")}
              onIntake={onIntake}
              onIntakeEdit={onIntakeEdit}
              onDragCase={beginDrag}
            />
          </FloorErrorBoundary>
        ) : null}
        <FloorErrorBoundary name="floor-map">
          <FloorMap
            rooms={visibleRooms}
            selectedId={selectedBedId}
            assignMode={assignMode}
            rippleId={rippleId}
            sweepId={sweepId}
            mineBedIds={mineBedIds}
            onSelect={onSelectBed}
            onDropCase={onDropCase}
            onDragEnd={() => setDragEmergencyId(null)}
            onDragOccupied={(bed, x, y) => {
              if (bed.emergencyId) beginDrag(bed.emergencyId, x, y);
            }}
          />
        </FloorErrorBoundary>
        {selectedBed || selectedIncoming ? (
        <FloorErrorBoundary name="side-panel">
          <PatientPanel
            bed={selectedBed}
            floorCase={selectedCase}
            incoming={selectedIncoming && !selectedBed ? selectedIncoming : selectedIncoming}
            role={role}
            assignArmed={Boolean(selectedIncoming) && assignOk}
            canTreat={canTreat}
            moveArmed={moveArmed}
            notice={notice}
            onConfirmAssign={confirmAssign}
            onClean={markClean}
            onStatus={updateStatus}
            onBedStatus={(status) => selectedBed && onBedStatus?.(selectedBed, status)}
            onNote={(text) =>
              (selectedEmergencyId || selectedBed?.emergencyId) &&
              onNote?.(selectedEmergencyId ?? selectedBed!.emergencyId!, text)
            }
            onClose={() => {
              setSelectedBedId(null);
              setSelectedEmergencyId(null);
              setIncomingId(null);
              setNotice(null);
            }}
          />
        </FloorErrorBoundary>
        ) : null}
      </div>
    </div>
  );
}

export function toFloorRooms(
  rooms: Array<{
    id: string;
    code: string;
    name: string;
    headDoctor?: { name: string } | string | null;
    beds: FloorRoomInput["beds"];
  }>,
): FloorRoomInput[] {
  return rooms.map((room) => ({
    id: room.id,
    code: room.code,
    name: room.name,
    headDoctor: typeof room.headDoctor === "string" ? room.headDoctor : room.headDoctor?.name ?? null,
    beds: room.beds,
  }));
}

export function toFloorCases(
  rows: Array<{
    id: string;
    caseNumber?: string;
    status: string;
    priority?: string;
    eta?: string | null;
    ambulanceId?: string | null;
    assignedDoctor?: string | null;
    assignedDoctorId?: string | null;
    zoneCode?: string | null;
    bedNumber?: string | null;
    bedStatus?: string | null;
    etaMinutes?: number | null;
    latitude?: number | null;
    longitude?: number | null;
    noBedAssigned?: boolean;
    origin?: string | null;
    patient?: { id?: string; fullName?: string | null; age?: number; sex?: string } | null;
    symptoms?: string[];
    vitals?: FloorCase["vitals"] | null;
    notes?: FloorCase["notes"];
  }>,
): FloorCase[] {
  return rows.map((row) => ({
    id: row.id,
    caseNumber: row.caseNumber,
    status: row.status,
    priority: row.priority ?? "MODERATE",
    eta: row.eta,
    etaMinutes:
      row.etaMinutes ??
      (row.eta
        ? Math.max(0, Math.round((new Date(row.eta).getTime() - Date.now()) / 60000))
        : null),
    ambulanceId: row.ambulanceId,
    assignedDoctor: row.assignedDoctor,
    assignedDoctorId: row.assignedDoctorId,
    zoneCode: row.zoneCode,
    bedNumber: row.bedNumber,
    bedStatus: row.bedStatus,
    latitude: row.latitude,
    longitude: row.longitude,
    noBedAssigned: row.noBedAssigned,
    origin: row.origin,
    patient: row.patient,
    symptoms: row.symptoms,
    vitals: row.vitals,
    notes: row.notes,
  }));
}
