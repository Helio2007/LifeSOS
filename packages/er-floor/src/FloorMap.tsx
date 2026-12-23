import { useState } from "react";
import type { FloorBed, FloorRoom } from "./types";
import { FLOOR_H, FLOOR_W } from "./layout";
import { BedSeat } from "./BedSeat";
import { BedTooltip } from "./BedTooltip";
import { RoomZone } from "./RoomZone";

export function FloorMap({
  rooms,
  selectedId,
  assignMode,
  rippleId,
  sweepId,
  mineBedIds = [],
  onSelect,
  onDropCase,
  onDragEnd,
  onDragOccupied,
}: {
  rooms: FloorRoom[];
  selectedId: string | null;
  assignMode: boolean;
  rippleId: string | null;
  sweepId: string | null;
  mineBedIds?: string[];
  onSelect: (bed: FloorBed) => void;
  onDropCase: (bed: FloorBed) => void;
  onDragEnd?: () => void;
  onDragOccupied?: (bed: FloorBed, x: number, y: number) => void;
}) {
  const [hover, setHover] = useState<FloorBed | null>(null);
  const beds = rooms.flatMap((room) => room.beds);

  return (
    <div className="ls-map-wrap" role="group" aria-label="ER bed map">
      <svg
        className={`ls-map${assignMode ? " ls-map--assign" : ""}`}
        viewBox={`0 0 ${FLOOR_W} ${FLOOR_H}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <pattern id="ls-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke="var(--ls-grid)" strokeWidth="1" />
          </pattern>
          <pattern id="ls-room-grid" width="22" height="22" patternUnits="userSpaceOnUse">
            <path d="M 22 0 L 0 0 0 22" fill="none" stroke="var(--ls-grid)" strokeWidth="1" />
          </pattern>
          <radialGradient id="ls-floor-vignette" cx="50%" cy="46%" r="72%">
            <stop offset="55%" stopColor="#000000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.38" />
          </radialGradient>
        </defs>
        <rect className="ls-floor-base" width={FLOOR_W} height={FLOOR_H} />
        <rect width={FLOOR_W} height={FLOOR_H} fill="url(#ls-grid)" />
        <rect className="ls-corridor" x="308" y="36" width="24" height="648" rx="4" />
        <rect className="ls-corridor" x="792" y="36" width="24" height="648" rx="4" />
        <rect className="ls-corridor" x="332" y="348" width="460" height="24" rx="3" />
        <text className="ls-corridor__label" x="320" y="360" transform="rotate(-90 320 360)">
          CORRIDOR
        </text>
        {rooms.map((room) => (
          <RoomZone key={room.code} room={room} />
        ))}
        {beds.map((bed) => (
          <BedSeat
            key={bed.id}
            bed={bed}
            selected={bed.id === selectedId}
            assignMode={assignMode}
            ripple={rippleId === bed.id}
            sweep={sweepId === bed.id}
            mine={mineBedIds.includes(bed.id) || mineBedIds.includes(bed.bedNumber)}
            onSelect={onSelect}
            onDropCase={onDropCase}
            onDragEnd={onDragEnd}
            onDragOccupied={onDragOccupied}
            onHover={setHover}
          />
        ))}
        <rect width={FLOOR_W} height={FLOOR_H} fill="url(#ls-floor-vignette)" pointerEvents="none" />
      </svg>
      {hover ? <BedTooltip bed={hover} /> : null}
    </div>
  );
}
