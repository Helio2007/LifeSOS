import type { FloorRoom } from "./types";

export function RoomZone({ room }: { room: FloorRoom }) {
  return (
    <g>
      <rect
        x={room.x}
        y={room.y}
        width={room.w}
        height={room.h}
        rx="14"
        fill="var(--ls-zone)"
        stroke="var(--ls-wall)"
        strokeWidth="2"
      />
      <text x={room.x + 16} y={room.y + 28} fill="var(--ls-muted)" fontSize="13" letterSpacing="0.14em">
        {room.code} · {room.name.toUpperCase()}
      </text>
      {room.headDoctor ? (
        <text x={room.x + 16} y={room.y + 46} fill="var(--ls-text)" fontSize="11">
          Head {room.headDoctor}
        </text>
      ) : null}
    </g>
  );
}
