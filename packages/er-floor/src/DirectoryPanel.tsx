import type { FloorCase } from "./types";
import { patientNameOf } from "./names";
import { priorityTone } from "./types";

export type DirectoryStaff = {
  id: string;
  name: string;
  role: string;
  status?: string;
  rfidUid?: string | null;
  rooms?: string | null;
};

export function DirectoryPanel({
  staff,
  patients,
  onSelectPatient,
}: {
  staff: DirectoryStaff[];
  patients: FloorCase[];
  onSelectPatient?: (item: FloorCase) => void;
}) {
  return (
    <div className="ls-dir">
      <section>
        <h3>Staff</h3>
        {staff.length === 0 ? (
          <p className="ls-empty">No staff loaded</p>
        ) : (
          <ul>
            {staff.map((row) => (
              <li key={row.id}>
                <strong>{row.name}</strong>
                <em>
                  {row.role.replaceAll("_", " ")}
                  {row.rooms ? ` · ${row.rooms}` : ""}
                </em>
                {row.rfidUid ? <em>RFID {row.rfidUid}</em> : <em>No active RFID</em>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>Patients</h3>
        {patients.length === 0 ? (
          <p className="ls-empty">No open patients</p>
        ) : (
          <ul>
            {patients.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onSelectPatient?.(item)}>
                  <strong>{patientNameOf(item) || item.caseNumber || "Patient"}</strong>
                  <em className={`ls-tone ls-tone--${priorityTone(item.priority)}`}>
                    {item.priority} · {String(item.status).replaceAll("_", " ")}
                    {item.bedNumber ? ` · ${item.zoneCode ?? ""} ${item.bedNumber}` : " · incoming"}
                  </em>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
