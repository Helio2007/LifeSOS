import { useMemo, useState } from "react";
import type { FloorCase, Priority } from "./types";
import { initialsOf, priorityTone } from "./types";
import { patientNameOf } from "./names";

export type DirectoryStaff = {
  id: string;
  name: string;
  role: string;
  status?: string;
  rfidUid?: string | null;
  rfidActive?: boolean | null;
  rooms?: string[] | string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
};

const PRIORITIES: Priority[] = ["CRITICAL", "HIGH", "URGENT", "MODERATE", "LOW", "STABLE"];
const ROOMS = ["ER-A", "ER-B", "TRAUMA", "ICU"];

function roomsOf(person: DirectoryStaff): string[] {
  if (Array.isArray(person.rooms)) {
    return person.rooms.map(String).filter(Boolean);
  }
  if (typeof person.rooms === "string" && person.rooms.trim()) {
    return person.rooms.split(/[,\s]+/).filter(Boolean);
  }
  return [];
}

function roleLabel(role: string): string {
  switch (role) {
    case "HEAD_DOCTOR":
      return "Head doctor";
    case "DOCTOR":
      return "Doctor";
    case "PARAMEDIC":
      return "Paramedic";
    case "ADMIN":
      return "Admin";
    default:
      return role;
  }
}

function clockOf(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function shiftProgress(start?: string | null, end?: string | null, now = Date.now()): number {
  if (!start || !end) return 0;
  const a = new Date(start).getTime();
  const b = new Date(end).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return Math.min(1, Math.max(0, (now - a) / (b - a)));
}

function onShift(person: DirectoryStaff, now = Date.now()): boolean {
  if (person.role === "ADMIN" || person.role === "HEAD_DOCTOR") return true;
  if (!person.shiftStart || !person.shiftEnd) return person.status === "ACTIVE";
  const a = new Date(person.shiftStart).getTime();
  const b = new Date(person.shiftEnd).getTime();
  return Number.isFinite(a) && Number.isFinite(b) && a <= now && now < b;
}

function vitalsStrip(item: FloorCase): string {
  const v = item.vitals;
  if (!v) return "No vitals";
  return `${v.heartRateBpm} bpm · ${v.systolicMmhg}/${v.diastolicMmhg} · SpO₂ ${v.spo2Percent}%`;
}

function matchesQuery(haystack: string, query: string): boolean {
  if (!query) return true;
  return haystack.toLowerCase().includes(query.toLowerCase());
}

export function DirectoryPanel({
  staff,
  patients,
  onSelectPatient,
  onOpenNotes,
  onLocate,
  onMessage,
}: {
  staff: DirectoryStaff[];
  patients: FloorCase[];
  onSelectPatient: (item: FloorCase) => void;
  onOpenNotes?: (item: FloorCase) => void;
  onLocate?: (item: FloorCase) => void;
  onMessage?: (person: DirectoryStaff) => void;
}) {
  const [segment, setSegment] = useState<"patients" | "staff">("patients");
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState<string | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const now = Date.now();

  const filteredPatients = useMemo(() => {
    return patients.filter((item) => {
      if (String(item.status) === "COMPLETED") return false;
      if (priority && String(item.priority) !== priority) return false;
      if (room && item.zoneCode !== room) return false;
      const name = patientNameOf(item);
      const loc = [item.zoneCode, item.bedNumber, item.assignedDoctor].filter(Boolean).join(" ");
      return matchesQuery(`${name} ${item.caseNumber ?? ""} ${loc}`, query);
    });
  }, [patients, priority, query, room]);

  const filteredStaff = useMemo(() => {
    return staff.filter((person) => {
      const rooms = roomsOf(person);
      if (room && !rooms.includes(room) && person.role !== "ADMIN" && person.role !== "HEAD_DOCTOR") {
        return false;
      }
      return matchesQuery(`${person.name} ${person.role} ${rooms.join(" ")} ${person.rfidUid ?? ""}`, query);
    });
  }, [query, room, staff]);

  return (
    <div className="ls-board">
      <header className="ls-board__bar">
        <div className="ls-seg" role="tablist" aria-label="Directory">
          <button
            type="button"
            role="tab"
            aria-selected={segment === "patients"}
            className={segment === "patients" ? "ls-seg__btn ls-seg__btn--on" : "ls-seg__btn"}
            onClick={() => setSegment("patients")}
          >
            Patients
            <em>{filteredPatients.length}</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={segment === "staff"}
            className={segment === "staff" ? "ls-seg__btn ls-seg__btn--on" : "ls-seg__btn"}
            onClick={() => setSegment("staff")}
          >
            Staff on Shift
            <em>{filteredStaff.length}</em>
          </button>
        </div>
        <input
          className="ls-board__search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={segment === "patients" ? "Search patients, beds, doctors" : "Search staff, rooms, RFID"}
        />
        <div className="ls-pills">
          {PRIORITIES.map((item) => (
            <button
              key={item}
              type="button"
              className={priority === item ? `ls-pill ls-pill--on ls-pill--${priorityTone(item)}` : "ls-pill"}
              onClick={() => setPriority((prev) => (prev === item ? null : item))}
            >
              {item}
            </button>
          ))}
          {ROOMS.map((code) => (
            <button
              key={code}
              type="button"
              className={room === code ? "ls-pill ls-pill--on" : "ls-pill"}
              onClick={() => setRoom((prev) => (prev === code ? null : code))}
            >
              {code}
            </button>
          ))}
        </div>
      </header>

      {segment === "patients" ? (
        <div className="ls-table-wrap">
          <table className="ls-table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Priority</th>
                <th>Location</th>
                <th>Vitals</th>
                <th>Doctor</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPatients.map((item) => {
                const name = patientNameOf(item) || "Unknown patient";
                const loc = [item.zoneCode, item.bedNumber].filter(Boolean).join(" · ") || "Unassigned";
                const age = item.patient?.age ? `${item.patient.age}y` : "Age —";
                const complaint = item.symptoms?.[0] ?? item.caseNumber ?? String(item.status);
                return (
                  <tr key={item.id}>
                    <td>
                      <button type="button" className="ls-who" onClick={() => onSelectPatient(item)}>
                        <span className="ls-who__av">{initialsOf(name)}</span>
                        <span>
                          <strong>{name}</strong>
                          <em>
                            {age} · {complaint}
                          </em>
                        </span>
                      </button>
                    </td>
                    <td>
                      <span className={`ls-pri ls-pri--${priorityTone(String(item.priority))}`}>
                        {item.priority}
                      </span>
                    </td>
                    <td>{loc}</td>
                    <td className="ls-table__vitals">{vitalsStrip(item)}</td>
                    <td>{item.assignedDoctor || "Unassigned"}</td>
                    <td>
                      <div className="ls-table__acts">
                        <button type="button" onClick={() => (onOpenNotes ?? onSelectPatient)(item)}>
                          Open Notes
                        </button>
                        <button type="button" onClick={() => (onLocate ?? onSelectPatient)(item)}>
                          Locate
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredPatients.length === 0 ? <p className="ls-empty">No patients match these filters.</p> : null}
        </div>
      ) : (
        <div className="ls-staff-grid">
          {filteredStaff.map((person) => {
            const rooms = roomsOf(person);
            const live = onShift(person, now);
            const progress = shiftProgress(person.shiftStart, person.shiftEnd, now);
            return (
              <article key={person.id} className="ls-staff">
                <header>
                  <span className={live ? "ls-dot ls-dot--on" : "ls-dot"} title={live ? "On shift" : "Off shift"} />
                  <span className="ls-who__av">{initialsOf(person.name)}</span>
                  <div>
                    <strong>{person.name}</strong>
                    <span className="ls-role">{roleLabel(person.role)}</span>
                  </div>
                </header>
                <p className="ls-staff__rooms">{rooms.length ? rooms.join(" · ") : "Hospital-wide"}</p>
                <div className="ls-shift">
                  <span>
                    {clockOf(person.shiftStart)} – {clockOf(person.shiftEnd)}
                  </span>
                  <span className="ls-shift__bar" aria-hidden>
                    <i style={{ width: `${Math.round(progress * 100)}%` }} />
                  </span>
                </div>
                <footer>
                  <em className={person.rfidUid || person.rfidActive ? "ls-rfid ls-rfid--on" : "ls-rfid"}>
                    {person.rfidUid ? `RFID Active · ${person.rfidUid}` : "RFID inactive"}
                  </em>
                  {onMessage && person.role !== "PARAMEDIC" ? (
                    <button type="button" onClick={() => onMessage(person)}>
                      Message
                    </button>
                  ) : null}
                </footer>
              </article>
            );
          })}
          {filteredStaff.length === 0 ? <p className="ls-empty">No staff match these filters.</p> : null}
        </div>
      )}
    </div>
  );
}
