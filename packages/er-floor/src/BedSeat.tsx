import type { FloorBed } from "./types";
import { initialsOf, priorityTone } from "./types";

const BED_W = 76;
const BED_H = 52;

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
  onDragOccupied,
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
  onDragOccupied?: (bed: FloorBed, x: number, y: number) => void;
}) {
  const tone = priorityTone(bed.priority);
  const status = String(bed.status);
  const statusClass =
    status === "NEEDS_CLEANING" ? "cleaning" : status === "RESERVED" ? "reserved" : status.toLowerCase();
  const uid = bed.id.replace(/[^a-zA-Z0-9_-]/g, "");
  const stripeId = `ls-stripes-${uid}`;
  const glowId = `ls-glow-${uid}`;
  const sheenId = `ls-sheen-${uid}`;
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
  const shortNo = bed.bedNumber.replace(/^[A-Z]-/, "");

  return (
    <g
      className={cls}
      transform={`translate(${bed.x} ${bed.y})`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-pressed={selected}
      aria-disabled={disabled}
      data-lifesos-bed={bed.id}
      data-bed-status={status}
      style={{ cursor: status === "OCCUPIED" || status === "RESERVED" ? "grab" : undefined }}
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
      onPointerDown={(event) => {
        if ((status === "OCCUPIED" || status === "RESERVED") && bed.emergencyId) {
          onDragOccupied?.(bed, event.clientX, event.clientY);
        }
      }}
      onDragStart={(event) => {
        if ((status === "OCCUPIED" || status === "RESERVED") && bed.emergencyId) {
          event.dataTransfer.setData("text/lifesos-case", bed.emergencyId);
          event.dataTransfer.effectAllowed = "move";
          onDragOccupied?.(bed, event.clientX, event.clientY);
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
          <radialGradient id={glowId} cx="50%" cy="60%" r="68%">
            <stop offset="0%" stopColor="var(--ls-available)" stopOpacity="0.62" />
            <stop offset="62%" stopColor="var(--ls-available)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--ls-available)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.2" />
            <stop offset="40%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.28" />
          </linearGradient>
          <pattern
            id={stripeId}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(38)"
          >
            <rect width="8" height="8" fill="#7a5a10" />
            <rect width="4" height="8" fill="#f0b429" />
          </pattern>
        </defs>

        {status === "AVAILABLE" ? (
          <ellipse className="ls-bed__glow" cx="38" cy="28" rx="40" ry="26" fill={`url(#${glowId})`} pointerEvents="none" />
        ) : null}

        <rect className="ls-bed__halo" x="-8" y="-8" width="92" height="68" rx="12" />

        {mine ? (
          <rect
            className="ls-bed__mine"
            x="-10"
            y="-10"
            width="96"
            height="72"
            rx="14"
            fill="none"
            stroke="var(--ls-info)"
            strokeWidth="2"
            opacity="0.85"
            pointerEvents="none"
          />
        ) : null}

        <ellipse className="ls-bed__caster" cx="11" cy="10" rx="3.6" ry="2.4" />
        <ellipse className="ls-bed__caster" cx="65" cy="10" rx="3.6" ry="2.4" />
        <ellipse className="ls-bed__caster" cx="11" cy="44" rx="3.6" ry="2.4" />
        <ellipse className="ls-bed__caster" cx="65" cy="44" rx="3.6" ry="2.4" />

        <rect className="ls-bed__shadow" x="8" y="16" width="62" height="32" rx="8" />
        <rect className="ls-bed__frame" x="7" y="9" width="62" height="36" rx="8" />
        <rect className="ls-bed__headboard" x="14" y="2" width="48" height="8" rx="3" />
        <rect className="ls-bed__rail" x="5" y="16" width="5" height="22" rx="1.6" />
        <rect className="ls-bed__rail" x="66" y="16" width="5" height="22" rx="1.6" />
        <rect className="ls-bed__footboard" x="18" y="42" width="40" height="5.5" rx="1.6" />

        <rect className="ls-bed__fill" x="12" y="13" width="52" height="28" rx="7" strokeWidth="1.7" />
        <rect className="ls-bed__sheen" x="12" y="13" width="52" height="28" rx="7" fill={`url(#${sheenId})`} pointerEvents="none" />

        <ellipse className="ls-bed__pillow" cx="38" cy="12" rx="18" ry="7.2" />
        <ellipse className="ls-bed__pillow-crease" cx="38" cy="13" rx="11" ry="2.4" />

        {status === "NEEDS_CLEANING" ? (
          <rect className="ls-bed__stripe" x="12" y="22" width="52" height="10" fill={`url(#${stripeId})`} pointerEvents="none" />
        ) : null}

        {status === "RESERVED" ? (
          <rect
            className="ls-bed__reserve"
            x="2"
            y="0"
            width="72"
            height="52"
            rx="10"
            fill="none"
            stroke="var(--ls-reserved)"
            strokeWidth="2.1"
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        ) : null}

        {initials ? (
          <text className="ls-bed__initials" x="38" y="33" textAnchor="middle">
            {initials}
          </text>
        ) : (
          <text
            className="ls-bed__initials ls-bed__initials--number"
            x="38"
            y="33"
            textAnchor="middle"
            opacity={status === "NEEDS_CLEANING" ? 1 : 0.72}
          >
            {shortNo}
          </text>
        )}
      </svg>
    </g>
  );
}
