import type { FloorBed } from "./types";
import { initialsOf, priorityTone } from "./types";

const BED_W = 56;
const BED_H = 40;

export function BedSeat({
  bed,
  selected,
  assignMode,
  ripple,
  sweep,
  mine,
  onSelect,
  onDropCase,
  onHover,
  onDragEnd,
}: {
  bed: FloorBed;
  selected: boolean;
  assignMode: boolean;
  ripple: boolean;
  sweep: boolean;
  mine: boolean;
  onSelect: (bed: FloorBed) => void;
  onDropCase: (bed: FloorBed) => void;
  onHover: (bed: FloorBed | null) => void;
  onDragEnd?: () => void;
}) {
  const tone = priorityTone(bed.priority);
  const status = String(bed.status);
  const statusClass =
    status === "NEEDS_CLEANING" ? "cleaning" : status === "RESERVED" ? "reserved" : status.toLowerCase();
  const stripeId = `ls-stripes-${bed.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const cls = [
    "ls-bed",
    `ls-bed--${statusClass}`,
    status === "OCCUPIED" ? `ls-bed--${tone}` : "",
    selected ? "ls-bed--selected" : "",
    ripple ? "ls-bed--ripple" : "",
    sweep ? "ls-bed--sweep" : "",
    mine ? "ls-bed--mine" : "",
    assignMode && (status === "AVAILABLE" || status === "RESERVED") ? "ls-bed--target" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const initials = initialsOf(bed.patientName);
  const label = `Bed ${bed.bedNumber}, ${bed.roomName}, ${status.toLowerCase().replaceAll("_", " ")}${
    bed.priority ? `, ${bed.priority.toLowerCase()}` : ""
  }`;
  const disabled = status === "OUT_OF_SERVICE";

  return (
    <g
      className={cls}
      transform={`translate(${bed.x} ${bed.y})`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-pressed={selected}
      aria-disabled={disabled}
      // HTML5 drag is used by Incoming / occupied-bed moves; SVG typings omit it.
      {...({ draggable: status === "OCCUPIED" || status === "RESERVED" } as object)}
      onMouseEnter={() => onHover(bed)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(bed)}
      onBlur={() => onHover(null)}
      onClick={() => {
        if (!disabled) onSelect(bed);
      }}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(bed);
        }
      }}
      onDragStart={(event) => {
        if ((status === "OCCUPIED" || status === "RESERVED") && bed.emergencyId) {
          event.dataTransfer.setData("text/lifesos-case", bed.emergencyId);
          event.dataTransfer.effectAllowed = "move";
        }
      }}
      onDragEnd={() => onDragEnd?.()}
      onDragOver={(event) => {
        if (status === "AVAILABLE") {
          event.preventDefault();
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (status === "AVAILABLE") onDropCase(bed);
      }}
    >
      <svg x={-BED_W / 2} y={-BED_H / 2} width={BED_W} height={BED_H} viewBox={`0 0 ${BED_W} ${BED_H}`} overflow="visible">
        <defs>
          <pattern
            id={stripeId}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="8" height="8" fill="#7a5a10" />
            <rect width="4" height="8" fill="#f0b429" />
          </pattern>
        </defs>
        {mine ? (
          <rect
            x="-6"
            y="-6"
            width="68"
            height="52"
            rx="10"
            fill="none"
            stroke="var(--ls-info)"
            strokeWidth="2"
            opacity="0.8"
            pointerEvents="none"
          />
        ) : null}
        <rect className="ls-bed__halo" x="-4" y="-4" width="64" height="48" rx="8" />
        <rect
          className="ls-bed__fill"
          x="1.5"
          y="8"
          width="53"
          height="30"
          rx="6"
          strokeWidth="1.8"
          fill={status === "NEEDS_CLEANING" ? `url(#${stripeId})` : undefined}
        />
        <rect className="ls-bed__pillow" x="6" y="2" width="18" height="10" rx="4" />
        {initials ? (
          <text className="ls-bed__initials" x="28" y="28" textAnchor="middle">
            {initials}
          </text>
        ) : (
          <text
            className="ls-bed__initials"
            x="28"
            y="28"
            textAnchor="middle"
            opacity={status === "NEEDS_CLEANING" ? 1 : 0.55}
          >
            {bed.bedNumber.replace(/^[A-Z]-/, "")}
          </text>
        )}
      </svg>
    </g>
  );
}
