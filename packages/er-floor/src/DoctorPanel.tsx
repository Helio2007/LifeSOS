import { useEffect, useState } from "react";
import type { FloorCase } from "./types";
import { initialsOf, priorityTone } from "./types";
import { patientNameOf } from "./names";

export interface DoctorIdentity {
  staffId: string;
  name: string;
  initials?: string;
  displayRole?: string | null;
  specialty?: string | null;
  zoneCode?: string | null;
  zoneName?: string | null;
  photoUrl?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  myRooms?: string[] | null;
}

function formatClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function remainingLabel(endIso: string | null | undefined, now: number): string {
  if (!endIso) return "";
  const ms = new Date(endIso).getTime() - now;
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Shift ended";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} min left`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min left`;
}

export function DoctorPanel({
  doctor,
  loggedInAt,
  patients,
  selectedCaseId,
  onSelectPatient,
}: {
  doctor: DoctorIdentity;
  loggedInAt: string;
  patients: FloorCase[];
  selectedCaseId: string | null;
  onSelectPatient: (item: FloorCase) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const initials = doctor.initials || initialsOf(doctor.name) || "DR";
  const head = (doctor.displayRole ?? "").toLowerCase().includes("head");
  const myRooms = (doctor.myRooms?.filter(Boolean) ?? []).length
    ? doctor.myRooms!.filter(Boolean)
    : doctor.zoneCode
      ? [doctor.zoneCode]
      : [];
  const room = myRooms.length
    ? myRooms.join(", ")
    : doctor.zoneCode
      ? `${doctor.zoneCode}${doctor.zoneName ? ` · ${doctor.zoneName}` : ""}`
      : "Unassigned";

  return (
    <aside className="ls-doc" aria-label="Logged-in doctor">
      {head ? <p className="ls-doc__head-badge">Head Doctor</p> : null}
      <header className="ls-doc__head">
        {doctor.photoUrl ? (
          <img className="ls-doc__photo" src={doctor.photoUrl} alt="" />
        ) : (
          <span className="ls-doc__photo" aria-hidden>
            {initials}
          </span>
        )}
        <div>
          <p className="ls-legend" style={{ margin: 0 }}>
            On duty
          </p>
          <h2>{doctor.name}</h2>
          <p className="ls-doc__meta">
            {doctor.displayRole ?? "Doctor"}
            {doctor.specialty ? ` · ${doctor.specialty}` : ""}
          </p>
        </div>
      </header>

      <dl className="ls-doc__facts">
        <div>
          <dt>My rooms</dt>
          <dd>{room}</dd>
        </div>
        <div>
          <dt>Shift</dt>
          <dd>
            {formatClock(doctor.shiftStart)} – {formatClock(doctor.shiftEnd)}
            <em>{remainingLabel(doctor.shiftEnd ?? null, now)}</em>
          </dd>
        </div>
        <div>
          <dt>Patients</dt>
          <dd>{patients.length}</dd>
        </div>
      </dl>

      <p className="ls-doc__badge">
        Logged in via RFID
        <time dateTime={loggedInAt}>{formatClock(loggedInAt)}</time>
      </p>

      <h3>My patients</h3>
      {patients.length === 0 ? (
        <p className="ls-empty">No patients assigned to you right now</p>
      ) : (
        <ul className="ls-doc__patients">
          {patients.map((item) => {
            const tone = priorityTone(item.priority);
            const active = item.id === selectedCaseId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`ls-doc__patient ls-doc__patient--${tone}${active ? " ls-doc__patient--active" : ""}`}
                  onClick={() => onSelectPatient(item)}
                >
                  <strong>
                    {item.bedNumber ?? "—"} · {patientNameOf(item) || "Incoming patient"}
                  </strong>
                  <span>
                    {item.priority} · {String(item.status).replaceAll("_", " ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

export function demoSpecialty(name: string, displayRole?: string | null): string {
  switch (name) {
    case "Elira Hoxha":
      return "Emergency medicine";
    case "Genti Marku":
      return "Internal medicine";
    case "Sonila Leka":
      return "Trauma surgery";
    case "Ilir Basha":
      return "Emergency medicine";
    default:
      return (displayRole ?? "").toLowerCase().includes("head") ? "Emergency medicine" : "General medicine";
  }
}

export function demoShiftWindow(now = new Date()): { start: string; end: string } {
  const copy = new Date(now);
  const hour = copy.getHours();
  const start = new Date(copy);
  const end = new Date(copy);
  if (hour < 7) {
    start.setDate(start.getDate() - 1);
    start.setHours(19, 0, 0, 0);
    end.setHours(7, 0, 0, 0);
  } else if (hour < 19) {
    start.setHours(7, 0, 0, 0);
    end.setHours(19, 0, 0, 0);
  } else {
    start.setHours(19, 0, 0, 0);
    end.setDate(end.getDate() + 1);
    end.setHours(7, 0, 0, 0);
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

export function enrichDoctor(staff: DoctorIdentity): DoctorIdentity {
  const shift = !staff.shiftStart || !staff.shiftEnd ? demoShiftWindow() : null;
  return {
    ...staff,
    specialty: staff.specialty ?? demoSpecialty(staff.name, staff.displayRole),
    shiftStart: staff.shiftStart ?? shift?.start ?? null,
    shiftEnd: staff.shiftEnd ?? shift?.end ?? null,
  };
}

export function myPatientsOf(
  cases: FloorCase[],
  staff: {
    staffId: string;
    name: string;
    zoneCode?: string | null;
    displayRole?: string | null;
    myRooms?: string[] | null;
  },
): FloorCase[] {
  const head = (staff.displayRole ?? "").toLowerCase().includes("head");
  const rooms = new Set(staff.myRooms ?? []);
  return cases.filter((item) => {
    if (String(item.status) === "COMPLETED") return false;
    if (head) return true;
    if (item.assignedDoctorId && item.assignedDoctorId === staff.staffId) return true;
    if (item.assignedDoctor && item.assignedDoctor === staff.name) return true;
    if (item.zoneCode && (rooms.has(item.zoneCode) || item.zoneCode === staff.zoneCode)) return true;
    return false;
  });
}
