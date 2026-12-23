import type { FloorBed } from "./types";
import { initialsOf, priorityTone } from "./types";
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
  const tone = bed.priority ? priorityTone(bed.priority) : "neutral";
  const status = String(bed.status).replaceAll("_", " ");
  return (
    <div
      className={`ls-tip ls-tip--${tone}`}
      role="tooltip"
      style={{ left: `${(bed.x / FLOOR_W) * 100 + 3}%`, top: `${(bed.y / FLOOR_H) * 100 - 8}%` }}
    >
      <b>
        {bed.bedNumber} · {bed.roomCode}
      </b>
      <span>{status}</span>
      {bed.patientName ? (
        <span>
          {initialsOf(bed.patientName)} · {bed.patientName}
        </span>
      ) : null}
      {bed.priority ? <span className={`ls-tip__pri ls-tip__pri--${tone}`}>{bed.priority}</span> : null}
      <span>Time in bed {timeInBed(bed.statusChangedAt)}</span>
    </div>
  );
}
