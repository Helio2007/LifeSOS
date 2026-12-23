import { useState, type FormEvent } from "react";
import type { BedStatus, CaseStatus, FloorBed, FloorCase, FloorRole } from "./types";
import { canAssignPatients, initialsOf } from "./types";
import { patientNameOf } from "./names";

const STATUSES: CaseStatus[] = ["CREATED", "EN_ROUTE", "ARRIVED", "IN_TREATMENT", "COMPLETED"];
const BED_STATUSES: BedStatus[] = ["AVAILABLE", "NEEDS_CLEANING", "OUT_OF_SERVICE"];

function nextStatus(current: string | null | undefined): CaseStatus | null {
  const index = STATUSES.indexOf(current as CaseStatus);
  if (index < 0 || index >= STATUSES.length - 1) return null;
  return STATUSES[index + 1];
}

export function PatientPanel({
  bed,
  floorCase,
  incoming,
  role,
  assignArmed,
  canTreat,
  moveArmed,
  onConfirmAssign,
  onClean,
  onStatus,
  onBedStatus,
  onNote,
  onClose,
  notice,
}: {
  bed: FloorBed | null;
  floorCase: FloorCase | null;
  incoming: FloorCase | null;
  role: FloorRole;
  assignArmed: boolean;
  canTreat: boolean;
  moveArmed?: boolean;
  onConfirmAssign: () => void;
  onClean: () => void;
  onStatus: (status: CaseStatus) => void;
  onBedStatus?: (status: BedStatus) => void;
  onNote?: (text: string) => void;
  onClose: () => void;
  notice?: string | null;
}) {
  const [note, setNote] = useState("");
  const head = role === "HEAD_DOCTOR";
  const admin = role === "ADMIN";
  const assignOk = canAssignPatients(role);
  const doctor = role === "DOCTOR" || head;
  const patient = patientNameOf(floorCase) || bed?.patientName || "";
  const incomingName = patientNameOf(incoming);
  const upcoming = nextStatus(floorCase?.status);

  const submitNote = (event: FormEvent) => {
    event.preventDefault();
    const text = note.trim();
    if (!text || !floorCase || !onNote) return;
    onNote(text);
    setNote("");
  };

  return (
    <aside className="ls-panel" aria-label="Patient summary">
      <h3>Bed detail</h3>
      {notice ? <p className="ls-toast">{notice}</p> : null}
      {!bed && !incoming ? (
        <p className="ls-empty">
          {assignOk
            ? "Select a patient, then click a free bed to move them."
            : "Select a bed in your room."}
        </p>
      ) : !bed && incoming ? (
        <>
          <p className="ls-legend" style={{ marginBottom: 0 }}>
            Incoming
          </p>
          <h2 style={{ margin: "0.2rem 0 0.4rem", fontSize: "1.35rem" }}>
            {incomingName || "Incoming patient"}
          </h2>
          <p className="ls-empty">
            {incoming.incidentType ? `${incoming.incidentType} · ` : ""}
            {String(incoming.priority ?? "").replaceAll("_", " ")}
            {incoming.status ? ` · ${String(incoming.status).replaceAll("_", " ")}` : ""}
            {incoming.ambulanceId ? ` · ${incoming.ambulanceId}` : ""}
            {incoming.patient?.age != null ? ` · ${incoming.patient.age}y` : ""}
            {incoming.patient?.sex ? ` · ${incoming.patient.sex}` : ""}
          </p>
          {incoming.vitals ? (
            <div className="ls-vitals">
              <div>
                <span>HR</span>
                <b>{incoming.vitals.heartRateBpm}</b>
              </div>
              <div>
                <span>BP</span>
                <b>
                  {incoming.vitals.systolicMmhg}/{incoming.vitals.diastolicMmhg}
                </b>
              </div>
              <div>
                <span>SpO2</span>
                <b>{incoming.vitals.spo2Percent}%</b>
              </div>
              <div>
                <span>Temp</span>
                <b>{incoming.vitals.temperatureC}°C</b>
              </div>
              {incoming.vitals.consciousness ? (
                <div>
                  <span>AVPU</span>
                  <b>{incoming.vitals.consciousness}</b>
                </div>
              ) : null}
            </div>
          ) : null}
          {(incoming.symptoms ?? []).length > 0 ? (
            <p className="ls-empty">{incoming.symptoms?.join(" · ")}</p>
          ) : null}
          {(incoming.notes ?? []).length > 0 ? (
            <p className="ls-empty">{incoming.notes?.map((note) => note.text).join(" · ")}</p>
          ) : null}
          <p className="ls-empty">No bed assigned yet. Choose a free bed to reserve it.</p>
          <div className="ls-actions">
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : bed ? (
        <>
          <p className="ls-legend" style={{ marginBottom: 0 }}>
            {bed.roomCode} · {bed.bedNumber}
          </p>
          <h2 style={{ margin: "0.2rem 0 0.4rem", fontSize: "1.35rem" }}>
            {patient || "Empty bed"}
          </h2>
          <p className="ls-empty">
            {String(bed.status).replaceAll("_", " ")}
            {bed.priority ? ` · ${bed.priority}` : ""}
            {floorCase?.assignedDoctor ? ` · Dr. ${floorCase.assignedDoctor}` : ""}
          </p>
          {patient ? (
            <p>
              {initialsOf(patient)}
              {floorCase?.patient?.age != null ? ` · ${floorCase.patient.age}y` : ""}
              {floorCase?.patient?.sex ? ` · ${floorCase.patient.sex}` : ""}
            </p>
          ) : null}

          {floorCase?.incidentType ? (
            <p className="ls-empty">Incident · {floorCase.incidentType}</p>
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
              <div>
                <span>Temp</span>
                <b>{floorCase.vitals.temperatureC}°C</b>
              </div>
              {floorCase.vitals.consciousness ? (
                <div>
                  <span>AVPU</span>
                  <b>{floorCase.vitals.consciousness}</b>
                </div>
              ) : null}
            </div>
          ) : null}

          {(floorCase?.symptoms ?? []).length > 0 ? (
            <p className="ls-empty">{floorCase?.symptoms?.join(" · ")}</p>
          ) : null}
          {(floorCase?.notes ?? []).length > 0 ? (
            <p className="ls-empty">{floorCase?.notes?.map((note) => note.text).join(" · ")}</p>
          ) : null}

          {floorCase ? (
            <p className="ls-empty">{String(floorCase.status).replaceAll("_", " ")}</p>
          ) : null}

          {moveArmed ? (
            <p className="ls-empty">Click a free bed to move this patient.</p>
          ) : null}

          {canTreat && floorCase && onNote ? (
            <form className="ls-note" onSubmit={submitNote}>
              <textarea
                rows={2}
                value={note}
                placeholder="Add a treatment note"
                onChange={(event) => setNote(event.target.value)}
              />
              <button type="submit" disabled={!note.trim()}>
                Save note
              </button>
            </form>
          ) : null}

          <div className="ls-actions">
            {assignOk && assignArmed && bed.status === "AVAILABLE" && incoming ? (
              <button
                type="button"
                onClick={onConfirmAssign}
                aria-label={`Assign ${incomingName || "incoming patient"} to ${bed.bedNumber} (keyboard fallback)`}
              >
                Assign {(incomingName || "patient").split(" ")[0]} → {bed.bedNumber}
              </button>
            ) : null}
            {(head || admin) && bed.status === "NEEDS_CLEANING" ? (
              <button type="button" onClick={onClean}>
                Mark cleaned
              </button>
            ) : null}
            {head && canTreat && floorCase && upcoming ? (
              <button type="button" onClick={() => onStatus(upcoming)}>
                Set {upcoming.replaceAll("_", " ")}
              </button>
            ) : null}
            {head && bed.status !== "OCCUPIED" && onBedStatus
              ? BED_STATUSES.filter((status) => status !== bed.status).map((status) => (
                  <button key={status} type="button" onClick={() => onBedStatus(status)}>
                    {status.replaceAll("_", " ")}
                  </button>
                ))
              : null}
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
          {doctor && !head && floorCase ? (
            <p className="ls-empty">Status and bed moves are head doctor only.</p>
          ) : null}
        </>
      ) : null}
    </aside>
  );
}
