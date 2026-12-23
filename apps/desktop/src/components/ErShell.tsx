import { useEffect, useMemo, useState } from "react";
import {
  AnnouncementBanners,
  DoctorPanel,
  FloorErrorBoundary,
  IncomingLane,
  LiveErFloor,
  enrichDoctor,
  floorRoleOf,
  myPatientsOf,
  toFloorCases,
  toFloorRooms,
} from "@lifesos/er-floor";
import { USE_MOCK } from "../api/client";
import { useEr } from "../state/ErSession";
import { staffHeadline } from "../staff/identity";

export function ErShell() {
  const {
    staff,
    emergencies,
    rooms,
    lockDesk,
    updateStatus,
    addNote,
    movePatient,
    setBedStatus,
    loggedInAt,
    selectedBedId,
    selectBed,
    selectedEmergencyId,
    selectEmergency,
    roomFilter,
    setRoomFilter,
    ambulances,
    hospitalLat,
    hospitalLng,
    announcements,
    ackAnnouncement,
    reconnecting,
    toast,
    markArrived,
    createIntake,
    editIntake,
  } = useEr();
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const floorRooms = useMemo(() => toFloorRooms(rooms), [rooms]);
  const floorCases = useMemo(() => toFloorCases(emergencies), [emergencies]);
  const incoming = useMemo(
    () =>
      floorCases.filter((item) => {
        const status = String(item.status);
        return status === "CREATED" || status === "EN_ROUTE" || (status === "ARRIVED" && !item.bedNumber);
      }),
    [floorCases],
  );
  const role = staff ? floorRoleOf(staff) : "DOCTOR";
  const isHead = role === "HEAD_DOCTOR";
  const doctor = staff && staff.role !== "ADMIN" ? enrichDoctor(staff) : null;
  const myPatients = useMemo(
    () => (doctor ? myPatientsOf(floorCases, doctor) : []),
    [doctor, floorCases],
  );
  const mineBedIds = useMemo(
    () => myPatients.map((item) => item.bedNumber).filter((value): value is string => Boolean(value)),
    [myPatients],
  );
  const selectedCaseId =
    selectedEmergencyId ??
    floorCases.find(
      (item) =>
        item.bedNumber &&
        floorRooms.some((room) =>
          room.beds.some((bed) => bed.id === selectedBedId && bed.bedNumber === item.bedNumber),
        ),
    )?.id ??
    null;

  return (
    <div className={doctor ? "shell shell--floor shell--doctor" : "shell shell--floor"}>
      <header className="topbar">
        <div>
          <p className="eyebrow">LifeSOS</p>
          <h1>ER Terminal</h1>
        </div>
        <div className="topbar__meta">
          <span className="clock">{clock.toLocaleTimeString()}</span>
          {USE_MOCK ? (
            <span className="pill">Mock API</span>
          ) : reconnecting ? (
            <span className="pill pill--warn">Reconnecting</span>
          ) : (
            <span className="pill pill--ok">Connected</span>
          )}
          {staff ? (
            <span className="who">
              <span className="avatar">{staff.initials ?? staff.name.slice(0, 2)}</span>
              <span>
                <strong>{staffHeadline(staff)}</strong>
              </span>
            </span>
          ) : null}
          <button type="button" className="btn btn--ghost" onClick={lockDesk}>
            Log out
          </button>
        </div>
      </header>

      {doctor ? (
        <div className="ls-doc-rail">
          <DoctorPanel
            doctor={doctor}
            loggedInAt={loggedInAt ?? new Date().toISOString()}
            patients={myPatients}
            selectedCaseId={selectedCaseId}
            onSelectPatient={(item) => {
              selectEmergency(item.id);
              const bed = rooms
                .flatMap((room) => room.beds)
                .find((row) => row.bedNumber && row.bedNumber === item.bedNumber);
              selectBed(bed?.id ?? null);
              if (roomFilter !== "ALL" && item.zoneCode && roomFilter !== item.zoneCode) {
                setRoomFilter(item.zoneCode);
              }
            }}
          />
          {!isHead ? (
            <IncomingLane
              cases={incoming}
              selectedId={selectedEmergencyId}
              onSelect={(item) => selectEmergency(item.id)}
              canIntake
              onIntake={(payload) => createIntake(payload)}
              onIntakeEdit={(id, payload) => editIntake(id, payload)}
            />
          ) : null}
        </div>
      ) : null}

      {staff ? (
        <div className="shell__main">
        <AnnouncementBanners items={announcements} onAck={ackAnnouncement} />
        <FloorErrorBoundary name="er-floor">
        <LiveErFloor
          rooms={floorRooms}
          incoming={incoming}
          cases={floorCases}
          role={role}
          zoneCode={staff.zoneCode}
          selectedBedId={selectedBedId}
          onSelectBedId={selectBed}
          selectedEmergencyId={selectedEmergencyId}
          onSelectEmergencyId={selectEmergency}
          roomFilter={roomFilter}
          onRoomFilter={setRoomFilter}
          mineBedIds={mineBedIds}
          showIncoming={isHead}
          ambulances={ambulances}
          hospitalLat={hospitalLat}
          hospitalLng={hospitalLng}
          toast={toast}
          reconnecting={reconnecting}
          onArrived={(emergencyId) => {
            void markArrived(emergencyId);
          }}
          onStatus={(emergencyId, status) => {
            void updateStatus(status, emergencyId);
          }}
          onMove={(emergencyId, bed) => movePatient(emergencyId, bed.id)}
          onBedStatus={(bed, status) => {
            void setBedStatus(bed.id, status);
          }}
          onNote={(emergencyId, text) => {
            void addNote(text, emergencyId);
          }}
          onIntake={(payload) => createIntake(payload)}
          onIntakeEdit={(id, payload) => editIntake(id, payload)}
        />
        </FloorErrorBoundary>
        </div>
      ) : null}
    </div>
  );
}
