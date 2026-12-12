import { useEffect, useMemo, useState } from "react";
import {
  LiveErFloor,
  floorRoleOf,
  toFloorCases,
  toFloorRooms,
} from "@lifesos/er-floor";
import { USE_MOCK } from "../api/client";
import { useEr } from "../state/ErSession";
import { staffHeadline } from "../staff/identity";

export function ErShell() {
  const { staff, emergencies, rooms, lockDesk, updateStatus } = useEr();
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const floorRooms = useMemo(() => toFloorRooms(rooms), [rooms]);
  const floorCases = useMemo(() => toFloorCases(emergencies), [emergencies]);
  const incoming = useMemo(
    () => floorCases.filter((item) => !item.bedNumber),
    [floorCases],
  );

  return (
    <div className="shell shell--floor">
      <header className="topbar">
        <div>
          <p className="eyebrow">LifeSOS</p>
          <h1>ER Terminal</h1>
        </div>
        <div className="topbar__meta">
          <span className="clock">{clock.toLocaleTimeString()}</span>
          <span className="pill">{USE_MOCK ? "Mock API" : "Live"}</span>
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

      {staff ? (
        <LiveErFloor
          rooms={floorRooms}
          incoming={incoming}
          cases={floorCases}
          role={floorRoleOf(staff)}
          zoneCode={staff.zoneCode}
          onStatus={(emergencyId, status) => {
            void updateStatus(status, emergencyId);
          }}
        />
      ) : null}
    </div>
  );
}
