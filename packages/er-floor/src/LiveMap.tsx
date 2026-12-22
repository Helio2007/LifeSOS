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

const mapsByEl = new WeakMap<HTMLElement, L.Map>();

function dot(color: string) {
  return L.divIcon({
    className: "ls-pin",
    html: `<span style="display:block;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 2px ${color}"></span>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function addTiles(map: L.Map, compact: boolean) {
  // OSM only — no vendor API key. Dark look is a CSS filter (Carto dark_all watermarks without a key).
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: compact ? "" : "&copy; OpenStreetMap",
    maxZoom: 19,
    className: "ls-map-tiles",
  }).addTo(map);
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
        id: String(row.id),
        code: row.code ?? row.vehicle_code ?? row.ambulanceId ?? String(row.id),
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

type LeafletEl = HTMLDivElement & { _leaflet_id?: number };

function existingMap(el: LeafletEl): L.Map | null {
  const cached = mapsByEl.get(el);
  if (cached) return cached;
  return null;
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
  const hospitalMarker = useRef<L.Marker | null>(null);
  const markers = useRef<Map<string, L.Marker>>(new Map());
  const trails = useRef<Map<string, L.Polyline>>(new Map());
  const display = useRef<Map<string, { lat: number; lng: number }>>(new Map());
  const rafs = useRef<number[]>([]);
  const ambulancesRef = useRef(ambulances);
  ambulancesRef.current = ambulances;

  useEffect(() => {
    const el = ref.current as LeafletEl | null;
    if (!el) return;

    let map = mapRef.current ?? existingMap(el);
    if (map && el._leaflet_id) {
      mapRef.current = map;
    } else {
      if (el._leaflet_id) {
        delete el._leaflet_id;
      }
      map = L.map(el, {
        zoomControl: !compact,
        attributionControl: !compact,
        dragging: !compact,
        scrollWheelZoom: !compact,
      }).setView([hospitalLat, hospitalLng], 13);
      addTiles(map, compact);
      mapsByEl.set(el, map);
    }
    mapRef.current = map;
    if (!hospitalMarker.current) {
      hospitalMarker.current = L.marker([hospitalLat, hospitalLng], {
        icon: dot("#7ad3ff"),
        title: "Hospital",
      }).addTo(map);
    }
    const ready = requestAnimationFrame(() => map.invalidateSize());
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(ready);
      for (const id of rafs.current) cancelAnimationFrame(id);
      rafs.current = [];
      markers.current.forEach((marker) => marker.remove());
      markers.current.clear();
      trails.current.forEach((line) => line.remove());
      trails.current.clear();
      display.current.clear();
      hospitalMarker.current?.remove();
      hospitalMarker.current = null;
      map.remove();
      mapsByEl.delete(el);
      mapRef.current = null;
    };
    // Map container must be created once. Center and markers update in later effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    hospitalMarker.current?.setLatLng([hospitalLat, hospitalLng]);
    mapRef.current?.invalidateSize();
  }, [hospitalLat, hospitalLng]);

  const signature = ambulances
    .map((amb) => `${amb.id}:${amb.lat}:${amb.lng}:${amb.status}:${amb.etaMinutes ?? ""}:${amb.trail?.length ?? 0}`)
    .join("|");

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const id of rafs.current) cancelAnimationFrame(id);
    rafs.current = [];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = new Set<string>();
    for (const amb of ambulancesRef.current) {
      if (amb.lat == null || amb.lng == null) continue;
      seen.add(amb.id);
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
          const targetLat = amb.lat;
          const targetLng = amb.lng;
          const live = marker;
          const tick = (now: number) => {
            if (!mapRef.current) return;
            const t = Math.min(1, (now - start) / 380);
            const lat = origin.lat + (targetLat - origin.lat) * t;
            const lng = origin.lng + (targetLng - origin.lng) * t;
            live.setLatLng([lat, lng]);
            display.current.set(amb.id, { lat, lng });
            if (t < 1) {
              const frame = requestAnimationFrame(tick);
              rafs.current.push(frame);
            }
          };
          const frame = requestAnimationFrame(tick);
          rafs.current.push(frame);
        }
      }
      marker.bindTooltip(`${amb.code} · ${amb.status}${amb.etaMinutes ? ` · ETA ${amb.etaMinutes} min` : ""}`);
      if (amb.trail && amb.trail.length > 1) {
        const line = trails.current.get(amb.id);
        const latlngs = amb.trail.map((point) => [point.lat, point.lng] as [number, number]);
        if (line) line.setLatLngs(latlngs);
        else trails.current.set(amb.id, L.polyline(latlngs, { color, weight: 3, opacity: 0.7 }).addTo(map));
      }
    }
    for (const [id, marker] of [...markers.current.entries()]) {
      if (seen.has(id)) continue;
      marker.remove();
      markers.current.delete(id);
      trails.current.get(id)?.remove();
      trails.current.delete(id);
      display.current.delete(id);
    }
    map.invalidateSize();
  }, [signature]);

  return (
    <div
      ref={ref}
      className={compact ? "ls-mini-map" : "ls-live-map"}
      data-map={compact ? "compact" : "full"}
    />
  );
}
