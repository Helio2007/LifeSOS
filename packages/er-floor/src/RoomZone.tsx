import type { FloorRoom } from "./types";

const WALL = 6;

function doorSpec(code: string, x: number, y: number, w: number, h: number) {
  if (code === "ER-A") {
    return { side: "right" as const, at: y + h * 0.42, length: 64 };
  }
  if (code === "ER-B") {
    return { side: "left" as const, at: y + h * 0.42, length: 64 };
  }
  return { side: "top" as const, at: x + w * 0.42, length: 88 };
}

export function RoomZone({ room }: { room: FloorRoom }) {
  const { x, y, w, h, code, name, headDoctor } = room;
  const door = doorSpec(code, x, y, w, h);
  const t = WALL;
  const innerX = x + t;
  const innerY = y + t;
  const innerW = w - t * 2;
  const innerH = h - t * 2;

  return (
    <g className="ls-room" data-room={code}>
      <rect className="ls-room__shadow" x={x + 4} y={y + 6} width={w} height={h} rx="16" />
      <rect className="ls-room__slab" x={x} y={y} width={w} height={h} rx="14" />
      <rect className="ls-room__fill" x={innerX} y={innerY} width={innerW} height={innerH} rx="10" />
      <rect className="ls-room__grid" x={innerX} y={innerY} width={innerW} height={innerH} rx="10" fill="url(#ls-room-grid)" />

      <rect className="ls-room__wall" x={x} y={y} width={w} height={t} rx="2" />
      <rect className="ls-room__wall" x={x} y={y + h - t} width={w} height={t} rx="2" />
      <rect className="ls-room__wall" x={x} y={y} width={t} height={h} rx="2" />
      <rect className="ls-room__wall" x={x + w - t} y={y} width={t} height={h} rx="2" />

      {door.side === "right" ? (
        <>
          <rect className="ls-room__door" x={x + w - t - 1} y={door.at} width={t + 8} height={door.length} rx="2" />
          <rect className="ls-room__door-sill" x={x + w - 2} y={door.at + 6} width="10" height={door.length - 12} rx="1" />
        </>
      ) : null}
      {door.side === "left" ? (
        <>
          <rect className="ls-room__door" x={x - 7} y={door.at} width={t + 8} height={door.length} rx="2" />
          <rect className="ls-room__door-sill" x={x - 8} y={door.at + 6} width="10" height={door.length - 12} rx="1" />
        </>
      ) : null}
      {door.side === "top" ? (
        <>
          <rect className="ls-room__door" x={door.at} y={y - 7} width={door.length} height={t + 8} rx="2" />
          <rect className="ls-room__door-sill" x={door.at + 8} y={y - 8} width={door.length - 16} height="10" rx="1" />
        </>
      ) : null}

      <rect className="ls-room__plaque" x={x + 14} y={y + 14} width={Math.min(268, w - 28)} height={headDoctor ? 44 : 30} rx="8" />
      <text className="ls-room__code" x={x + 26} y={y + 34}>
        {code}
        <tspan className="ls-room__name"> · {name.toUpperCase()}</tspan>
      </text>
      {headDoctor ? (
        <text className="ls-room__head" x={x + 26} y={y + 50}>
          Head {headDoctor}
        </text>
      ) : null}
    </g>
  );
}
