import type { FloorBed, FloorCase } from "./types";
import { priorityTone } from "./types";
import { LiveMap, type AmbulanceMarker } from "./LiveMap";
import { patientNameOf } from "./names";
import { FloorErrorBoundary } from "./FloorErrorBoundary";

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
  if (priority === "HIGH") return 1;
  if (priority === "MODERATE") return 2;
  return 3;
}

export function IncomingLane({
  cases,
  selectedId,
  onSelect,
  ambulances = [],
  hospitalLat,
  hospitalLng,
  freeBeds = [],
  canAssign = false,
  onAssign,
  onArrived,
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
}) {
  const sorted = [...cases].sort((a, b) => {
    const byPri = rank(String(a.priority)) - rank(String(b.priority));
    if (byPri !== 0) return byPri;
    return (a.etaMinutes ?? 99) - (b.etaMinutes ?? 99);
  });

  return (
    <aside className="ls-lane" aria-label="Incoming ambulances">
      <h3>Incoming</h3>
      {sorted.length === 0 ? (
        <p className="ls-empty">No inbound ambulances</p>
      ) : (
        sorted.map((item) => {
          const tone = priorityTone(item.priority);
          const amb = ambulances.find((row) => row.code === item.ambulanceId || row.id === item.ambulanceId);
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
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/lifesos-case", item.id);
                  event.dataTransfer.effectAllowed = "move";
                  onSelect(item);
                }}
              >
                <strong>{patientNameOf(item) || item.caseNumber || "Incoming patient"}</strong>
                <em>
                  {item.priority} · {String(item.status).replaceAll("_", " ")}
                </em>
                <em>
                  {item.ambulanceId ?? "Ambulance"}
                  {item.bedNumber ? ` · reserved ${item.bedNumber}` : ""}
                </em>
                <em>{etaLabel(item)}</em>
                {item.noBedAssigned ? <em className="ls-warn">No bed assigned</em> : null}
              </button>
              {amb ? (
                <FloorErrorBoundary name="incoming-map">
                  <LiveMap
                    compact
                    hospitalLat={hospitalLat}
                    hospitalLng={hospitalLng}
                    ambulances={amb ? [amb] : []}
                  />
                </FloorErrorBoundary>
              ) : null}
              {canAssign && freeBeds.length > 0 ? (
                <label className="ls-incoming__assign">
                  Assign
                  <select
                    defaultValue=""
                    onChange={(event) => {
                      const bed = freeBeds.find((row) => row.id === event.target.value);
                      if (bed) onAssign?.(item.id, bed);
                      event.target.value = "";
                    }}
                  >
                    <option value="" disabled>
                      Free bed…
                    </option>
                    {freeBeds.map((bed) => (
                      <option key={bed.id} value={bed.id}>
                        {bed.bedNumber} · {bed.roomCode}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {canAssign && onArrived ? (
                <button type="button" className="ls-incoming__arrive" onClick={() => onArrived(item.id)}>
                  Arrived
                </button>
              ) : null}
            </article>
          );
        })
      )}
    </aside>
  );
}
