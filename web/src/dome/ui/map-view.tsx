// SPDX-License-Identifier: GPL-3.0-or-later

// The map, loaded only after "Show on a map" (docs/web/dome-generator-v1.md#privacy-and-the-one-outside-request):
// Leaflet with OpenStreetMap's tiles, the page's one outside request. A click or a drag of the marker moves the point;
// the marker also moves with the arrow keys.

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

const icon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  shadowSize: [41, 41],
});

export function MapView({
  point,
  onPick,
}: {
  point: [number, number] | null;
  onPick: (latitude: number, longitude: number) => void;
}) {
  const { t } = useTranslation("dome");
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });
  const markerLabel = t("place.marker");

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { worldCopyJump: true }).setView(point ?? [20, 0], point ? 9 : 2);
    L.tileLayer(TILES, {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.on("click", (event: L.LeafletMouseEvent) => {
      const p = event.latlng.wrap();
      pick.current(p.lat, p.lng);
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // The map is made once; the point follows below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || point === null) return;
    if (marker.current === null) {
      const mk = L.marker(point, { icon, draggable: true, keyboard: true, title: markerLabel, alt: markerLabel });
      mk.on("dragend", () => {
        const p = mk.getLatLng().wrap();
        pick.current(p.lat, p.lng);
      });
      mk.addTo(m);
      const element = mk.getElement();
      element?.addEventListener("keydown", (event) => {
        const step = 360 / 2 ** (m.getZoom() + 8);
        const moves: Record<string, [number, number]> = {
          ArrowUp: [step, 0],
          ArrowDown: [-step, 0],
          ArrowLeft: [0, -step],
          ArrowRight: [0, step],
        };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        event.stopPropagation();
        const p = mk.getLatLng();
        const next = L.latLng(Math.max(-90, Math.min(90, p.lat + move[0])), p.lng + move[1]).wrap();
        mk.setLatLng(next);
        pick.current(next.lat, next.lng);
      });
      marker.current = mk;
      m.setView(point, Math.max(m.getZoom(), 9));
    } else {
      marker.current.setLatLng(point);
      if (!m.getBounds().contains(point)) m.panTo(point);
    }
  }, [point, markerLabel]);

  return (
    <div
      ref={box}
      data-testid="map"
      aria-label={t("place.mapLabel")}
      className="h-72 w-full overflow-hidden rounded-2xl border border-border"
    />
  );
}
