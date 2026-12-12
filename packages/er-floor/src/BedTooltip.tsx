import type { FloorBed } from "./types";
import { initialsOf } from "./types";
import { FLOOR_H, FLOOR_W } from "./layout";

function timeInBed(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

export function BedTooltip({ bed }: { bed: FloorBed }) {
  return (
    <div
      className="ls-tip"
      role="tooltip"
      style={{ left: `${(bed.x / FLOOR_W) * 100 + 3}%`, top: `${(bed.y / FLOOR_H) * 100 - 8}%` }}
    >
      <b>
        {bed.bedNumber} · {bed.roomCode}
      </b>
      <span>{String(bed.status).replaceAll("_", " ")}</span>
      {bed.patientName ? (
        <span>
          {initialsOf(bed.patientName)} · {bed.patientName}
        </span>
      ) : null}
      {bed.priority ? <span>{bed.priority}</span> : null}
      <span>Time in bed {timeInBed(bed.statusChangedAt)}</span>
    </div>
  );
}
