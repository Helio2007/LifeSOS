import type { CaseStatus, FloorBed, FloorCase, FloorRole } from "./types";
import { initialsOf } from "./types";

const STATUSES: CaseStatus[] = ["CREATED", "EN_ROUTE", "ARRIVED", "IN_TREATMENT", "COMPLETED"];

export function PatientPanel({
  bed,
  floorCase,
  incoming,
  role,
  assignArmed,
  canTreat,
  onConfirmAssign,
  onClean,
  onStatus,
  onClose,
}: {
  bed: FloorBed | null;
  floorCase: FloorCase | null;
  incoming: FloorCase | null;
  role: FloorRole;
  assignArmed: boolean;
  canTreat: boolean;
  onConfirmAssign: () => void;
  onClean: () => void;
  onStatus: (status: CaseStatus) => void;
  onClose: () => void;
}) {
  const admin = role === "ADMIN";
  const doctor = role === "DOCTOR" || role === "HEAD_DOCTOR";
  const patient = floorCase?.patient.fullName ?? bed?.patientName;

  return (
    <aside className="ls-panel" aria-label="Patient summary">
      <h3>Bed detail</h3>
      {!bed ? (
        <p className="ls-empty">Select a bed. Incoming cases highlight free beds when you pick one.</p>
      ) : (
        <>
          <p className="ls-legend" style={{ marginBottom: 0 }}>
            {bed.roomCode} · {bed.bedNumber}
          </p>
          <h2 style={{ margin: "0.2rem 0 0.4rem", fontSize: "1.35rem" }}>
            {patient ?? "Empty bed"}
          </h2>
          <p className="ls-empty">
            {String(bed.status).replaceAll("_", " ")}
            {bed.priority ? ` · ${bed.priority}` : ""}
            {floorCase?.assignedDoctor ? ` · Dr. ${floorCase.assignedDoctor}` : ""}
          </p>
          {patient ? (
            <p>
              {initialsOf(patient)}
              {floorCase?.patient.age != null ? ` · ${floorCase.patient.age}y` : ""}
              {floorCase?.patient.sex ? ` · ${floorCase.patient.sex}` : ""}
            </p>
          ) : null}

          {floorCase?.vitals ? (
            <div className="ls-vitals">
              <div>
                <span>HR</span>
                <b>{floorCase.vitals.heartRateBpm}</b>
              </div>
              <div>
                <span>BP</span>
                <b>
                  {floorCase.vitals.systolicMmhg}/{floorCase.vitals.diastolicMmhg}
                </b>
              </div>
              <div>
                <span>SpO2</span>
                <b>{floorCase.vitals.spo2Percent}%</b>
              </div>
            </div>
          ) : null}

          {floorCase ? (
            <p className="ls-empty">{String(floorCase.status).replaceAll("_", " ")}</p>
          ) : null}

          <div className="ls-actions">
            {admin && assignArmed && bed.status === "AVAILABLE" && incoming ? (
              <button type="button" onClick={onConfirmAssign}>
                Confirm assign {incoming.patient.fullName.split(" ")[0]} → {bed.bedNumber}
              </button>
            ) : null}
            {admin && bed.status === "NEEDS_CLEANING" ? (
              <button type="button" onClick={onClean}>
                Mark cleaned
              </button>
            ) : null}
            {doctor && canTreat && floorCase
              ? STATUSES.map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={status === floorCase.status}
                    onClick={() => onStatus(status)}
                  >
                    {status.replaceAll("_", " ")}
                  </button>
                ))
              : null}
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
