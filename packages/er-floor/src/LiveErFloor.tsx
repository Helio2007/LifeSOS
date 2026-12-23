import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CaseStatus, FloorBed, FloorCase, FloorRoomInput, LiveErFloorProps } from "./types";
import { mergeFloor } from "./layout";
import { FloorMap } from "./FloorMap";
import { IncomingLane } from "./IncomingLane";
import { LiveMap } from "./LiveMap";
import { PatientPanel } from "./PatientPanel";
import { StatusLegend } from "./StatusLegend";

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
  roomFilter,
  onRoomFilter,
  mineBedIds = [],
  showIncoming = true,
  ambulances = [],
  hospitalLat,
  hospitalLng,
  toast = null,
  reconnecting = false,
}: LiveErFloorProps) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [internalFilter, setInternalFilter] = useState("ALL");
  const [internalBedId, setInternalBedId] = useState<string | null>(null);
  const filter = roomFilter ?? internalFilter;
  const selectedBedId = selectedBedIdProp !== undefined ? selectedBedIdProp : internalBedId;
  const setFilter = (code: string) => {
    onRoomFilter?.(code);
    if (roomFilter === undefined) setInternalFilter(code);
  };
  const setSelectedBedId = (id: string | null) => {
    onSelectBedId?.(id);
    if (selectedBedIdProp === undefined) setInternalBedId(id);
  };
  const [incomingId, setIncomingId] = useState<string | null>(null);
  const [rippleId, setRippleId] = useState<string | null>(null);
  const [sweepId, setSweepId] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Record<string, Partial<FloorBed>>>({});
  const [localCases, setLocalCases] = useState<FloorCase[]>([]);
  const [hiddenIncoming, setHiddenIncoming] = useState<string[]>([]);
  const prevSig = useRef<Map<string, string>>(new Map());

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

  const allCases = useMemo(() => {
    const byId = new Map<string, FloorCase>();
    for (const item of [...apiCases, ...apiIncoming, ...localCases]) {
      byId.set(item.id, item);
    }
    return [...byId.values()];
  }, [apiCases, apiIncoming, localCases]);

  const incoming = useMemo(() => {
    const hidden = new Set(hiddenIncoming);
    return inbound(allCases).filter((item) => !hidden.has(item.id));
  }, [allCases, hiddenIncoming]);

  const selectedIncoming = incoming.find((item) => item.id === incomingId) ?? null;
  const selectedBed =
    rooms.flatMap((room) => room.beds).find((bed) => bed.id === selectedBedId) ?? null;
  const selectedCase =
    allCases.find((item) => item.id === selectedBed?.emergencyId) ??
    allCases.find(
      (item) =>
        Boolean(selectedBed?.bedNumber) &&
        item.bedNumber === selectedBed?.bedNumber &&
        selectedBed?.status === "OCCUPIED",
    ) ??
    (selectedBed?.patientName
      ? ({
          id: selectedBed.emergencyId ?? selectedBed.id,
          status: (selectedBed.caseStatus as CaseStatus) ?? "IN_TREATMENT",
          priority: selectedBed.priority ?? "MODERATE",
          patient: { fullName: selectedBed.patientName },
        } satisfies FloorCase)
      : null);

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
      const inboundCase = INBOUND.has(String(floorCase.status));
      const occupied: Partial<FloorBed> = {
        status: inboundCase ? "RESERVED" : "OCCUPIED",
        patientName: floorCase.patient.fullName,
        priority: floorCase.priority,
        emergencyId: floorCase.id,
        caseStatus: inboundCase ? floorCase.status : "IN_TREATMENT",
        statusChangedAt: new Date().toISOString(),
      };
      setOverlay((current) => ({ ...current, [bed.id]: occupied }));
      setLocalCases((current) => {
        const next: FloorCase = {
          ...floorCase,
          status: inboundCase ? floorCase.status : "IN_TREATMENT",
          bedNumber: bed.bedNumber,
          zoneCode: bed.roomCode,
          bedStatus: inboundCase ? "RESERVED" : "OCCUPIED",
        };
        return [next, ...current.filter((item) => item.id !== floorCase.id)];
      });
      if (!inboundCase) {
        setHiddenIncoming((current) => [...current, floorCase.id]);
      }
      setIncomingId(null);
      pulse(bed.id, true);
      onAssign?.(floorCase.id, { ...bed, ...occupied } as FloorBed);
      onMove?.(floorCase.id, { ...bed, ...occupied } as FloorBed);
    },
    [onAssign, onMove, pulse],
  );

  const onSelectBed = useCallback(
    (bed: FloorBed) => {
      const current =
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.id === selectedBedId) ?? null;
      if (
        role === "HEAD_DOCTOR" &&
        current?.status === "OCCUPIED" &&
        current.emergencyId &&
        bed.status === "AVAILABLE" &&
        bed.id !== current.id
      ) {
        onMove?.(current.emergencyId, bed);
        setSelectedBedId(bed.id);
        return;
      }
      setSelectedBedId(bed.id);
    },
    [onMove, role, selectedBedId],
  );

  const onDropCase = useCallback(
    (bed: FloorBed) => {
      if (role !== "HEAD_DOCTOR" || bed.status !== "AVAILABLE") return;
      if (selectedIncoming) {
        setSelectedBedId(bed.id);
        occupy(bed, selectedIncoming);
        return;
      }
      const current =
        roomsRef.current.flatMap((room) => room.beds).find((item) => item.id === selectedBedId) ?? null;
      if (current?.status === "OCCUPIED" && current.emergencyId) {
        onMove?.(current.emergencyId, bed);
        setSelectedBedId(bed.id);
      }
    },
    [occupy, onMove, role, selectedBedId, selectedIncoming],
  );

  const confirmAssign = useCallback(() => {
    if (role !== "HEAD_DOCTOR" || !selectedBed || selectedBed.status !== "AVAILABLE" || !selectedIncoming) {
      return;
    }
    occupy(selectedBed, selectedIncoming);
  }, [occupy, role, selectedBed, selectedIncoming]);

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
        return [{ ...hit, status }, ...current.filter((item) => item.id !== hit.id)];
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

  const moveArmed = role === "HEAD_DOCTOR" && selectedBed?.status === "OCCUPIED" && Boolean(selectedBed.emergencyId);
  const assignMode = role === "HEAD_DOCTOR" && (Boolean(selectedIncoming) || moveArmed);
  const canTreat =
    (role === "DOCTOR" || role === "HEAD_DOCTOR") &&
    Boolean(selectedBed) &&
    (!zoneCode || role === "HEAD_DOCTOR" || selectedBed?.roomCode === zoneCode);

  return (
    <div className="ls-floor" data-theme={theme}>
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
          {reconnecting ? <span className="ls-reconnect">Reconnecting…</span> : null}
        </div>
        <StatusLegend />
      </header>
      {toast ? <p className="ls-toast">{toast}</p> : null}
      {ambulances.length > 0 ? (
        <LiveMap ambulances={ambulances} hospitalLat={hospitalLat} hospitalLng={hospitalLng} />
      ) : null}
      <div className={`ls-body${showIncoming ? "" : " ls-body--wide"}`}>
        {showIncoming ? (
          <IncomingLane
            cases={incoming}
            selectedId={incomingId}
            onSelect={(item) => setIncomingId(item.id === incomingId ? null : item.id)}
            ambulances={ambulances}
            hospitalLat={hospitalLat}
            hospitalLng={hospitalLng}
            canAssign={role === "HEAD_DOCTOR"}
            freeBeds={rooms.flatMap((room) => room.beds).filter((bed) => bed.status === "AVAILABLE")}
            onAssign={(emergencyId, bed) => {
              const hit = allCases.find((item) => item.id === emergencyId);
              if (hit) occupy(bed, hit);
            }}
            onArrived={onArrived}
          />
        ) : null}
        <FloorMap
          rooms={visibleRooms}
          selectedId={selectedBedId}
          assignMode={assignMode}
          rippleId={rippleId}
          sweepId={sweepId}
          mineBedIds={mineBedIds}
          onSelect={onSelectBed}
          onDropCase={onDropCase}
        />
        <PatientPanel
          bed={selectedBed}
          floorCase={selectedCase}
          incoming={selectedIncoming}
          role={role}
          assignArmed={Boolean(selectedIncoming) && role === "HEAD_DOCTOR"}
          canTreat={canTreat}
          moveArmed={moveArmed}
          onConfirmAssign={confirmAssign}
          onClean={markClean}
          onStatus={updateStatus}
          onBedStatus={(status) => selectedBed && onBedStatus?.(selectedBed, status)}
          onNote={(text) => selectedBed?.emergencyId && onNote?.(selectedBed.emergencyId, text)}
          onClose={() => setSelectedBedId(null)}
        />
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
    patient: { id?: string; fullName: string; age?: number; sex?: string };
    symptoms?: string[];
    vitals?: FloorCase["vitals"] | null;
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
    patient: row.patient,
    symptoms: row.symptoms,
    vitals: row.vitals,
  }));
}
