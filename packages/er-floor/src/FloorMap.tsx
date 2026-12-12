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
        </defs>
        <rect width={FLOOR_W} height={FLOOR_H} fill="url(#ls-grid)" />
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
            onHover={setHover}
          />
        ))}
      </svg>
      {hover ? <BedTooltip bed={hover} /> : null}
    </div>
  );
}
