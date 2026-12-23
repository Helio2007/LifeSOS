import { useEffect, useMemo, useState } from "react";
import type { AmbulanceMarker, FloorCase } from "@lifesos/er-floor";
import { patientNameOf, priorityTone } from "@lifesos/er-floor";

const INCIDENTS = ["Car accident", "Chest pain", "Sports/fall", "Fall", "Stroke", "Assault", "Other"];

type FormState = {
  firstName: string;
  lastName: string;
  age: string;
  sex: string;
  incidentType: string;
  incidentCustom: string;
  priority: "CRITICAL" | "URGENT" | "STABLE";
  ambulanceId: string;
  etaMinutes: string;
  heartRateBpm: string;
  systolicMmhg: string;
  diastolicMmhg: string;
  spo2Percent: string;
  respiratoryRate: string;
  temperatureC: string;
  consciousness: "A" | "V" | "P" | "U";
  symptoms: string;
  paramedicNotes: string;
};

const PRESETS: Array<{ id: string; label: string; form: FormState }> = [
  {
    id: "car",
    label: "Car Accident Critical",
    form: {
      firstName: "Besart",
      lastName: "Hoxha",
      age: "34",
      sex: "M",
      incidentType: "Car accident",
      incidentCustom: "",
      priority: "CRITICAL",
      ambulanceId: "",
      etaMinutes: "2",
      heartRateBpm: "128",
      systolicMmhg: "88",
      diastolicMmhg: "54",
      spo2Percent: "91",
      respiratoryRate: "26",
      temperatureC: "36.4",
      consciousness: "P",
      symptoms: "Head laceration, chest wall pain, trapped in wreck",
      paramedicNotes: "Extricated on scene. Cervical collar. Two large-bore IVs.",
    },
  },
  {
    id: "chest",
    label: "Chest Pain Critical",
    form: {
      firstName: "Luljeta",
      lastName: "Meta",
      age: "61",
      sex: "F",
      incidentType: "Chest pain",
      incidentCustom: "",
      priority: "CRITICAL",
      ambulanceId: "",
      etaMinutes: "4",
      heartRateBpm: "118",
      systolicMmhg: "92",
      diastolicMmhg: "58",
      spo2Percent: "90",
      respiratoryRate: "24",
      temperatureC: "36.9",
      consciousness: "A",
      symptoms: "Crushing chest pain, sweating, nausea",
      paramedicNotes: "Aspirin given. STEMI suspected. Keep cath lab on standby.",
    },
  },
  {
    id: "fall",
    label: "Sports/Fall Urgent",
    form: {
      firstName: "Arion",
      lastName: "Dervishi",
      age: "19",
      sex: "M",
      incidentType: "Sports/fall",
      incidentCustom: "",
      priority: "URGENT",
      ambulanceId: "",
      etaMinutes: "4",
      heartRateBpm: "96",
      systolicMmhg: "128",
      diastolicMmhg: "78",
      spo2Percent: "98",
      respiratoryRate: "18",
      temperatureC: "36.6",
      consciousness: "V",
      symptoms: "Fall from height, left wrist deformity, dazed",
      paramedicNotes: "Splinted on scene. No loss of consciousness reported.",
    },
  },
];

const EMPTY: FormState = {
  firstName: "",
  lastName: "",
  age: "",
  sex: "M",
  incidentType: "Car accident",
  incidentCustom: "",
  priority: "CRITICAL",
  ambulanceId: "",
  etaMinutes: "4",
  heartRateBpm: "",
  systolicMmhg: "",
  diastolicMmhg: "",
  spo2Percent: "",
  respiratoryRate: "",
  temperatureC: "",
  consciousness: "A",
  symptoms: "",
  paramedicNotes: "",
};

function etaLabel(item: FloorCase): string {
  if (!item.eta) return item.etaMinutes != null ? `ETA ${item.etaMinutes} min` : "ETA —";
  const ms = new Date(item.eta).getTime() - Date.now();
  if (Number.isNaN(ms)) return "ETA —";
  if (ms <= 0) return "Arriving now";
  const total = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(total / 60);
  const sec = total % 60;
  return `ETA ${min}:${String(sec).padStart(2, "0")}`;
}

function num(value: string): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && value.trim() !== "" ? n : undefined;
}

export function DispatchDrawer({
  open,
  onClose,
  apiBase,
  token,
  ambulances,
  incoming,
  onDispatched,
  onArrived,
}: {
  open: boolean;
  onClose: () => void;
  apiBase: string;
  token: string;
  ambulances: AmbulanceMarker[];
  incoming: FloorCase[];
  onDispatched: (name: string) => void;
  onArrived: (id: string) => void;
}) {
  const [form, setForm] = useState<FormState>(PRESETS[0].form);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const available = useMemo(
    () =>
      ambulances.filter((amb) => {
        const code = String(amb.code ?? "");
        return code !== "WALK-IN" && String(amb.status ?? "").toUpperCase() === "AVAILABLE";
      }),
    [ambulances],
  );

  const set = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const incident =
      form.incidentType === "Other" ? form.incidentCustom.trim() || "Undeclared incident" : form.incidentType;
    try {
      const res = await fetch(`${apiBase}/api/admin/dispatch-incoming`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          age: num(form.age),
          sex: form.sex,
          incidentType: incident,
          priority: form.priority,
          ambulanceId: form.ambulanceId || undefined,
          etaMinutes: num(form.etaMinutes) ?? 4,
          heartRateBpm: num(form.heartRateBpm),
          systolicMmhg: num(form.systolicMmhg),
          diastolicMmhg: num(form.diastolicMmhg),
          spo2Percent: num(form.spo2Percent),
          respiratoryRate: num(form.respiratoryRate),
          temperatureC: num(form.temperatureC),
          consciousness: form.consciousness,
          symptoms: form.symptoms,
          paramedicNotes: form.paramedicNotes,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string; patient?: { fullName?: string } };
      if (!res.ok) {
        throw new Error(body.message || `HTTP ${res.status}`);
      }
      onDispatched(body.patient?.fullName || `${form.firstName} ${form.lastName}`.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="dispatch-scrim" role="dialog" aria-modal="true" aria-labelledby="dispatch-title">
      <aside className="dispatch">
        <header className="dispatch__head">
          <div>
            <p className="eyebrow">Command Center</p>
            <h2 id="dispatch-title">Dispatch Incoming Patient</h2>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="dispatch__presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn"
              onClick={() => setForm({ ...preset.form, ambulanceId: form.ambulanceId })}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form
          className="dispatch__form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label>
            First name
            <input value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} required />
          </label>
          <label>
            Last name
            <input value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} required />
          </label>
          <label>
            Age
            <input inputMode="numeric" value={form.age} onChange={(e) => set({ age: e.target.value })} />
          </label>
          <label>
            Sex
            <select value={form.sex} onChange={(e) => set({ sex: e.target.value })}>
              <option value="M">Male</option>
              <option value="F">Female</option>
              <option value="X">Other</option>
            </select>
          </label>
          <label>
            Incident type
            <select value={form.incidentType} onChange={(e) => set({ incidentType: e.target.value })}>
              {INCIDENTS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          {form.incidentType === "Other" ? (
            <label>
              Custom incident
              <input value={form.incidentCustom} onChange={(e) => set({ incidentCustom: e.target.value })} />
            </label>
          ) : null}
          <label>
            Priority
            <select
              value={form.priority}
              onChange={(e) => set({ priority: e.target.value as FormState["priority"] })}
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="URGENT">URGENT</option>
              <option value="STABLE">STABLE</option>
            </select>
          </label>
          <label>
            Ambulance
            <select value={form.ambulanceId} onChange={(e) => set({ ambulanceId: e.target.value })}>
              <option value="">Next available</option>
              {available.map((amb) => (
                <option key={amb.id} value={amb.id}>
                  {amb.code ?? amb.id}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="dispatch__etas">
            <legend>ETA</legend>
            {[1, 2, 4, 6].map((min) => (
              <button
                key={min}
                type="button"
                className={form.etaMinutes === String(min) ? "btn btn--on" : "btn"}
                onClick={() => set({ etaMinutes: String(min) })}
              >
                {min} min
              </button>
            ))}
            <input
              inputMode="numeric"
              value={form.etaMinutes}
              onChange={(e) => set({ etaMinutes: e.target.value })}
              aria-label="Custom ETA minutes"
            />
          </fieldset>
          <div className="dispatch__vitals">
            <label>
              HR
              <input inputMode="numeric" value={form.heartRateBpm} onChange={(e) => set({ heartRateBpm: e.target.value })} />
            </label>
            <label>
              SYS
              <input inputMode="numeric" value={form.systolicMmhg} onChange={(e) => set({ systolicMmhg: e.target.value })} />
            </label>
            <label>
              DIA
              <input inputMode="numeric" value={form.diastolicMmhg} onChange={(e) => set({ diastolicMmhg: e.target.value })} />
            </label>
            <label>
              SpO2
              <input inputMode="numeric" value={form.spo2Percent} onChange={(e) => set({ spo2Percent: e.target.value })} />
            </label>
            <label>
              RR
              <input
                inputMode="numeric"
                value={form.respiratoryRate}
                onChange={(e) => set({ respiratoryRate: e.target.value })}
              />
            </label>
            <label>
              Temp
              <input inputMode="decimal" value={form.temperatureC} onChange={(e) => set({ temperatureC: e.target.value })} />
            </label>
            <label>
              AVPU
              <select
                value={form.consciousness}
                onChange={(e) => set({ consciousness: e.target.value as FormState["consciousness"] })}
              >
                <option value="A">A — Alert</option>
                <option value="V">V — Voice</option>
                <option value="P">P — Pain</option>
                <option value="U">U — Unresponsive</option>
              </select>
            </label>
          </div>
          <label className="dispatch__wide">
            Symptoms
            <textarea rows={2} value={form.symptoms} onChange={(e) => set({ symptoms: e.target.value })} />
          </label>
          <label className="dispatch__wide">
            Paramedic notes
            <textarea rows={2} value={form.paramedicNotes} onChange={(e) => set({ paramedicNotes: e.target.value })} />
          </label>
          {error ? <p className="error">{error}</p> : null}
          <button type="submit" className="btn btn--cta" disabled={busy}>
            {busy ? "Sending…" : "Send Incoming Patient"}
          </button>
          <button type="button" className="btn" onClick={() => setForm(EMPTY)}>
            Clear
          </button>
        </form>

        <section className="dispatch__queue">
          <h3>Incoming</h3>
          {incoming.length === 0 ? (
            <p className="hint">No inbound ambulances.</p>
          ) : (
            incoming.map((item) => (
              <article key={item.id} className={`dispatch__item dispatch__item--${priorityTone(item.priority)}`}>
                <strong>{patientNameOf(item) || "Incoming"}</strong>
                <em>
                  {item.incidentType ? `${item.incidentType} · ` : ""}
                  {item.priority} · {item.ambulanceId ?? "Ambulance"} · {etaLabel(item)}
                </em>
                <button type="button" className="btn" onClick={() => onArrived(item.id)}>
                  Mark Arrived Now
                </button>
              </article>
            ))
          )}
        </section>
      </aside>
    </div>
  );
}
