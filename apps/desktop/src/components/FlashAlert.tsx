import { useEr } from "../state/ErSession";

function etaLabel(iso: string | null | undefined): string {
  if (!iso) return "ETA unknown";
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return "ETA unknown";
  if (ms <= 0) return "Arriving now";
  const minutes = Math.max(1, Math.round(ms / 60000));
  return `ETA ${minutes} min`;
}

export function FlashAlert() {
  const { pendingAlert, locked, ackAlert } = useEr();
  if (!pendingAlert) return null;

  if (locked) {
    return (
      <div className="flash flash--locked" role="alertdialog" aria-modal="true" aria-labelledby="flash-title">
        <div className="flash__pulse" />
        <div className="flash__card">
          <p className="flash__kicker">Incoming emergency</p>
          <h2 id="flash-title">
            {pendingAlert.critical ? "CRITICAL case inbound" : "New case inbound"}
          </h2>
          <p className="flash__meta">Scan your doctor card to see the patient.</p>
          <button type="button" className="btn btn--alert" onClick={ackAlert}>
            Silence alarm
          </button>
        </div>
      </div>
    );
  }

  const { patient, vitals, ambulanceId, symptoms } = pendingAlert;

  return (
    <div className="flash flash--session" role="alertdialog" aria-modal="true" aria-labelledby="flash-title">
      <div className="flash__pulse" />
      <div className="flash__card">
        <p className="flash__kicker">
          {pendingAlert.incidentType ? `${pendingAlert.incidentType} · ` : ""}
          {pendingAlert.critical ? "CRITICAL" : pendingAlert.priority ?? pendingAlert.status}
        </p>
        <h2 id="flash-title">{patient?.fullName ?? "Incoming patient"}</h2>
        <p className="flash__meta">
          {patient?.age != null ? `${patient.age}y` : ""}
          {patient?.sex ? ` · ${patient.sex}` : ""}
          {ambulanceId ? ` · ${ambulanceId}` : ""}
          {pendingAlert.etaMinutes != null ? ` · ETA ${pendingAlert.etaMinutes} min` : ` · ${etaLabel(pendingAlert.eta)}`}
          {pendingAlert.status ? ` · ${String(pendingAlert.status).replaceAll("_", " ")}` : ""}
        </p>
        {vitals ? (
          <dl className="flash__vitals">
            <div>
              <dt>HR</dt>
              <dd>{vitals.heartRateBpm}</dd>
            </div>
            <div>
              <dt>BP</dt>
              <dd>
                {vitals.systolicMmhg}/{vitals.diastolicMmhg}
              </dd>
            </div>
            <div>
              <dt>SpO2</dt>
              <dd>{vitals.spo2Percent}%</dd>
            </div>
            <div>
              <dt>Temp</dt>
              <dd>{vitals.temperatureC}°C</dd>
            </div>
            {vitals.consciousness ? (
              <div>
                <dt>AVPU</dt>
                <dd>{vitals.consciousness}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <p className="flash__symptoms">{(symptoms ?? []).join(" · ")}</p>
        <button type="button" className="btn btn--alert" onClick={ackAlert}>
          Open case
        </button>
      </div>
    </div>
  );
}
