import { useEffect, useMemo, useState } from "react";
import {
  AnnouncementBanners,
  AppNav,
  ChatNotesPanel,
  DirectoryPanel,
  FloorErrorBoundary,
  LiveErFloor,
  LiveMap,
  floorRoleOf,
  myPatientsOf,
  toFloorCases,
  toFloorRooms,
  type AppView,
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
    directoryStaff,
    chatMessages,
    sendChat,
  } = useEr();
  const [clock, setClock] = useState(() => new Date());
  const [view, setView] = useState<AppView>("floor");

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
  const mineBedIds = useMemo(() => {
    if (!staff || staff.role === "ADMIN") return [];
    return myPatientsOf(floorCases, staff)
      .map((item) => item.bedNumber)
      .filter((value): value is string => Boolean(value));
  }, [floorCases, staff]);

  return (
    <div className="shell shell--app">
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

      <AppNav
        view={view}
        onView={(next) => {
          setView(next);
        }}
      />

      {staff ? (
        <div className="shell__stage">
          <AnnouncementBanners items={announcements} onAck={ackAnnouncement} />
          {view === "floor" ? (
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
                showIncoming
                showLiveMap={false}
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
          ) : null}
          {view === "map" ? (
            <FloorErrorBoundary name="live-map">
              <div className="ls-view">
                <LiveMap ambulances={ambulances} hospitalLat={hospitalLat} hospitalLng={hospitalLng} />
              </div>
            </FloorErrorBoundary>
          ) : null}
          {view === "directory" ? (
            <DirectoryPanel
              staff={directoryStaff}
              patients={floorCases}
              onSelectPatient={(item) => {
                selectEmergency(item.id);
                setView("floor");
              }}
            />
          ) : null}
          {view === "chat" ? (
            <ChatNotesPanel
              cases={floorCases}
              selectedId={selectedEmergencyId}
              onSelect={selectEmergency}
              messages={chatMessages}
              onSendChat={sendChat}
              onAddNote={(id, text) => addNote(text, id)}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
