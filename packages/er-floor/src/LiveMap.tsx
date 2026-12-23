import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface AmbulanceMarker {
  id: string;
  code: string;
  status: string;
  lat: number;
  lng: number;
  etaMinutes?: number | null;
  trail?: Array<{ lat: number; lng: number }>;
}

const COLORS: Record<string, string> = {
  AVAILABLE: "#3dd68c",
  BUSY: "#f0b429",
  OFFLINE: "#8b9bb4",
  CRITICAL: "#ff5d5d",
};

function dot(color: string) {
  return L.divIcon({
    className: "ls-pin",
    html: `<span style="display:block;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 2px ${color}"></span>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

export function toAmbulanceMarkers(
  rows: Array<{
    id: string;
    code?: string;
    vehicle_code?: string;
    ambulanceId?: string;
    status?: string;
    lat?: number | null;
    lng?: number | null;
    latitude?: number | null;
    longitude?: number | null;
    etaMinutes?: number | null;
    trail?: Array<{ lat?: number; lng?: number; latitude?: number; longitude?: number }>;
  }>,
): AmbulanceMarker[] {
  return rows
    .map((row) => {
      const lat = Number(row.lat ?? row.latitude);
      const lng = Number(row.lng ?? row.longitude);
      return {
        id: row.id,
        code: row.code ?? row.vehicle_code ?? row.ambulanceId ?? row.id,
        status: row.status ?? "OFFLINE",
        lat,
        lng,
        etaMinutes: row.etaMinutes ?? null,
        trail: (row.trail ?? [])
          .map((point) => ({ lat: Number(point.lat ?? point.latitude), lng: Number(point.lng ?? point.longitude) }))
          .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng)),
      };
    })
    .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lng));
}

export function LiveMap({
  hospitalLat = 41.3342,
  hospitalLng = 19.8348,
  ambulances,
  compact = false,
}: {
  hospitalLat?: number;
  hospitalLng?: number;
  ambulances: AmbulanceMarker[];
  compact?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const trails = useRef<Map<string, L.Polyline>>(new Map());
  const display = useRef<Map<string, { lat: number; lng: number }>>(new Map());

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, {
      zoomControl: !compact,
      attributionControl: !compact,
      dragging: !compact,
      scrollWheelZoom: !compact,
    }).setView([hospitalLat, hospitalLng], compact ? 13 : 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: compact ? "" : "&copy; OpenStreetMap",
    }).addTo(map);
    L.marker([hospitalLat, hospitalLng], { icon: dot("#7ad3ff"), title: "Hospital" }).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [compact, hospitalLat, hospitalLng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const amb of ambulances) {
      if (amb.lat == null || amb.lng == null) continue;
      const color = COLORS[amb.status] ?? COLORS.BUSY;
      let marker = markers.current.get(amb.id);
      if (!marker) {
        marker = L.marker([amb.lat, amb.lng], { icon: dot(color), title: amb.code }).addTo(map);
        markers.current.set(amb.id, marker);
        display.current.set(amb.id, { lat: amb.lat, lng: amb.lng });
      } else {
        marker.setIcon(dot(color));
        const from = display.current.get(amb.id) ?? { lat: amb.lat, lng: amb.lng };
        if (reduced) {
          marker.setLatLng([amb.lat, amb.lng]);
          display.current.set(amb.id, { lat: amb.lat, lng: amb.lng });
        } else {
          const start = performance.now();
          const origin = { ...from };
          const tick = (now: number) => {
            const t = Math.min(1, (now - start) / 380);
            const lat = origin.lat + (amb.lat - origin.lat) * t;
            const lng = origin.lng + (amb.lng - origin.lng) * t;
            marker!.setLatLng([lat, lng]);
            display.current.set(amb.id, { lat, lng });
            if (t < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }
      }
      marker.bindTooltip(
        `${amb.code} · ${amb.status}${amb.etaMinutes ? ` · ETA ${amb.etaMinutes} min` : ""}`,
      );
      if (amb.trail && amb.trail.length > 1) {
        const line = trails.current.get(amb.id);
        const latlngs = amb.trail.map((p) => [p.lat, p.lng] as [number, number]);
        if (line) line.setLatLngs(latlngs);
        else trails.current.set(amb.id, L.polyline(latlngs, { color, weight: 3, opacity: 0.7 }).addTo(map));
      }
    }
  }, [ambulances]);

  return <div ref={ref} className={compact ? "ls-mini-map" : "ls-live-map"} />;
}
