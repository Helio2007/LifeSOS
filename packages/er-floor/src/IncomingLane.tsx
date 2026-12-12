import type { FloorCase } from "./types";
import { priorityTone } from "./types";

function etaLabel(iso: string | null | undefined): string {
  if (!iso) return "ETA —";
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return "ETA —";
  if (ms <= 0) return "Arriving now";
  return `ETA ${Math.max(1, Math.round(ms / 60000))} min`;
}

export function IncomingLane({
  cases,
  selectedId,
  onSelect,
}: {
  cases: FloorCase[];
  selectedId: string | null;
  onSelect: (item: FloorCase) => void;
}) {
  return (
    <aside className="ls-lane" aria-label="Incoming ambulances">
      <h3>Incoming</h3>
      {cases.length === 0 ? (
        <p className="ls-empty">No inbound ambulances</p>
      ) : (
        cases.map((item) => {
          const tone = priorityTone(item.priority);
          return (
            <button
              key={item.id}
              type="button"
              draggable
              className={`ls-card ls-card--${tone}${item.id === selectedId ? " ls-card--active" : ""}`}
              onClick={() => onSelect(item)}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/lifesos-case", item.id);
                onSelect(item);
              }}
            >
              <strong>{item.patient.fullName}</strong>
              <em>
                {item.priority} · {String(item.status).replaceAll("_", " ")}
              </em>
              <em>
                {item.ambulanceId ?? "Ambulance"}
              </em>
              <em>{etaLabel(item.eta)}</em>
            </button>
          );
        })
      )}
    </aside>
  );
}
