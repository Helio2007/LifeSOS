import { useEffect, useState, type FormEvent } from "react";
import type { FloorBed, FloorCase, IntakePayload } from "./types";
import { priorityTone } from "./types";
import type { AmbulanceMarker } from "./LiveMap";
import { patientNameOf } from "./names";

function etaLabel(item: FloorCase): string {
  if (item.etaMinutes != null) return `ETA ${item.etaMinutes} min`;
  if (!item.eta) return "ETA —";
  const ms = new Date(item.eta).getTime() - Date.now();
  if (Number.isNaN(ms)) return "ETA —";
  if (ms <= 0) return "Arriving now";
  return `ETA ${Math.max(1, Math.round(ms / 60000))} min`;
}

function rank(priority: string | undefined): number {
  if (priority === "CRITICAL") return 0;
  if (priority === "URGENT" || priority === "HIGH") return 1;
  if (priority === "MODERATE") return 2;
  return 3;
}

export function IncomingLane({
  cases,
  selectedId,
  onSelect,
  ambulances = [],
  canAssign = false,
  onArrived,
  canIntake = false,
  onIntake,
  onIntakeEdit,
  onDragCase,
}: {
  cases: FloorCase[];
  selectedId: string | null;
  onSelect: (item: FloorCase) => void;
  ambulances?: AmbulanceMarker[];
  hospitalLat?: number;
  hospitalLng?: number;
  freeBeds?: FloorBed[];
  canAssign?: boolean;
  onAssign?: (emergencyId: string, bed: FloorBed) => void;
  onArrived?: (emergencyId: string) => void;
  canIntake?: boolean;
  onIntake?: (payload: IntakePayload) => void | Promise<void>;
  onIntakeEdit?: (emergencyId: string, payload: IntakePayload) => void | Promise<void>;
  onDragCase?: (emergencyId: string, x: number, y: number) => void;
}) {
  const sorted = [...cases].sort((a, b) => {
    const byPri = rank(String(a.priority)) - rank(String(b.priority));
    if (byPri !== 0) return byPri;
    return (a.etaMinutes ?? 99) - (b.etaMinutes ?? 99);
  });

  const selected = cases.find((item) => item.id === selectedId) ?? null;
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <aside className="ls-lane" aria-label="Incoming and triage">
      <h3>Incoming &amp; triage</h3>
      {canIntake && onIntake ? <TriageForm ambulances={ambulances} onSubmit={onIntake} /> : null}
      {canIntake && selected && onIntakeEdit ? (
        <TriageForm
          key={selected.id}
          ambulances={ambulances}
          existing={selected}
          onSubmit={(payload) => onIntakeEdit(selected.id, payload)}
        />
      ) : null}
      {sorted.length === 0 ? (
        <p className="ls-empty">No incoming patients</p>
      ) : (
        sorted.map((item) => {
          const tone = priorityTone(item.priority);
          return (
            <article
              key={item.id}
              className={`ls-card ls-card--${tone}${item.id === selectedId ? " ls-card--active" : ""}${item.noBedAssigned ? " ls-card--warn" : ""}`}
            >
              <button
                type="button"
                draggable={canAssign}
                className="ls-card__hit"
                onClick={() => onSelect(item)}
                onPointerDown={(event) => {
                  if (!canAssign) return;
                  onSelect(item);
                  onDragCase?.(item.id, event.clientX, event.clientY);
                }}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/lifesos-case", item.id);
                  event.dataTransfer.effectAllowed = "move";
                  onSelect(item);
                  onDragCase?.(item.id, event.clientX, event.clientY);
                }}
              >
                <strong>{patientNameOf(item) || item.caseNumber || "Incoming patient"}</strong>
                <span className="ls-card__badges">
                  <em className={`ls-pri ls-pri--${tone}`}>{item.priority}</em>
                  {item.incidentType ? <em className="ls-badge">{item.incidentType}</em> : null}
                  <em className="ls-badge">{String(item.status).replaceAll("_", " ")}</em>
                  {item.vitals?.consciousness ? (
                    <em className="ls-badge">AVPU {item.vitals.consciousness}</em>
                  ) : null}
                </span>
                <em>
                  {item.origin === "WALK_IN" ? "Walk-in" : item.ambulanceId ?? "Ambulance"}
                  {item.bedNumber ? ` · reserved ${item.bedNumber}` : ""}
                  {item.patient?.age != null ? ` · ${item.patient.age}y` : ""}
                  {item.patient?.sex ? ` · ${item.patient.sex}` : ""}
                </em>
                {item.vitals ? (
                  <em>
                    HR {item.vitals.heartRateBpm} · BP {item.vitals.systolicMmhg}/{item.vitals.diastolicMmhg} · SpO2{" "}
                    {item.vitals.spo2Percent}%
                    {item.vitals.temperatureC ? ` · ${item.vitals.temperatureC}°C` : ""}
                  </em>
                ) : null}
                <em>{etaLabel(item)}</em>
                {item.noBedAssigned ? <em className="ls-warn">No bed assigned</em> : null}
              </button>
              {canAssign && onArrived ? (
                <button type="button" className="ls-incoming__arrive" onClick={() => onArrived(item.id)}>
                  Mark Arrived Now
                </button>
              ) : null}
            </article>
          );
        })
      )}
    </aside>
  );
}

function TriageForm({
  ambulances,
  existing,
  onSubmit,
}: {
  ambulances: AmbulanceMarker[];
  existing?: FloorCase;
  onSubmit: (payload: IntakePayload) => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = (existing ? patientNameOf(existing) : "").split(" ");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const origin = String(data.get("origin") || "WALK_IN") as IntakePayload["origin"];
    const firstName = String(data.get("firstName") || "").trim();
    const lastName = String(data.get("lastName") || "").trim();
    const symptoms = String(data.get("symptoms") || "")
      .split(/[;\n,]/)
      .map((part) => part.trim())
      .filter(Boolean);
    const ageRaw = String(data.get("age") || "").trim();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        origin,
        ambulanceId: origin === "AMBULANCE" ? String(data.get("ambulanceId") || "") : undefined,
        priority: String(data.get("priority") || "URGENT"),
        chiefComplaint: String(data.get("symptoms") || "") || undefined,
        patient: {
          firstName: firstName || undefined,
          lastName: lastName || undefined,
          age: ageRaw ? Number(ageRaw) : undefined,
          sex: String(data.get("sex") || "UNKNOWN"),
          unidentified: !firstName || !lastName,
        },
        symptoms,
        etaMinutes: origin === "AMBULANCE" ? Number(data.get("etaMinutes") || 0) || undefined : undefined,
        vitals: {
          heartRateBpm: num(data.get("hr")),
          systolicMmhg: num(data.get("sys")),
          diastolicMmhg: num(data.get("dia")),
          spo2Percent: num(data.get("spo2")),
          respiratoryRate: num(data.get("rr")),
          temperatureC: num(data.get("temp")),
        },
      });
      if (!existing) event.currentTarget.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Intake failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ls-triage" onSubmit={(event) => void submit(event)}>
      <p className="ls-legend">{existing ? "Edit intake" : "New intake"}</p>
      <select name="origin" defaultValue={existing?.origin === "AMBULANCE" ? "AMBULANCE" : "WALK_IN"}>
        <option value="WALK_IN">Walk-in</option>
        <option value="AMBULANCE">Ambulance</option>
      </select>
      <select name="priority" defaultValue={existing?.priority === "CRITICAL" || existing?.priority === "STABLE" ? existing.priority : "URGENT"}>
        <option value="CRITICAL">CRITICAL</option>
        <option value="URGENT">URGENT</option>
        <option value="STABLE">STABLE</option>
      </select>
      <input name="firstName" placeholder="First name" defaultValue={names[0] && names[0] !== "UNK" ? names[0] : ""} />
      <input name="lastName" placeholder="Last name" defaultValue={names.slice(1).join(" ")} />
      <input name="age" placeholder="Age" inputMode="numeric" defaultValue={existing?.patient?.age ?? ""} />
      <select name="sex" defaultValue={existing?.patient?.sex ?? "UNKNOWN"}>
        <option value="UNKNOWN">Sex</option>
        <option value="M">M</option>
        <option value="F">F</option>
      </select>
      <textarea name="symptoms" rows={2} placeholder="Symptoms / chief complaint" defaultValue={(existing?.symptoms ?? []).join("; ")} />
      <div className="ls-triage__vitals">
        <input name="hr" placeholder="HR" inputMode="numeric" defaultValue={existing?.vitals?.heartRateBpm || ""} />
        <input name="sys" placeholder="SYS" inputMode="numeric" defaultValue={existing?.vitals?.systolicMmhg || ""} />
        <input name="dia" placeholder="DIA" inputMode="numeric" defaultValue={existing?.vitals?.diastolicMmhg || ""} />
        <input name="spo2" placeholder="SpO2" inputMode="numeric" defaultValue={existing?.vitals?.spo2Percent || ""} />
        <input name="rr" placeholder="RR" inputMode="numeric" defaultValue={existing?.vitals?.respiratoryRate || ""} />
        <input name="temp" placeholder="°C" inputMode="decimal" defaultValue={existing?.vitals?.temperatureC || ""} />
      </div>
      <select name="ambulanceId" defaultValue="">
        <option value="">Ambulance…</option>
        {ambulances
          .filter((amb) => amb.code !== "WALK-IN")
          .map((amb) => (
          <option key={amb.id ?? amb.code} value={amb.id}>
            {amb.code ?? amb.id}
          </option>
        ))}
      </select>
      <input name="etaMinutes" placeholder="ETA min" inputMode="numeric" />
      {error ? <p className="ls-warn">{error}</p> : null}
      <button type="submit" disabled={busy}>
        {existing ? "Save" : "Add to incoming"}
      </button>
    </form>
  );
}

function num(value: FormDataEntryValue | null): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
