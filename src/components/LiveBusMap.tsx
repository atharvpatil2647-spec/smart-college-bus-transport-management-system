import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { LiveBusMarker } from '../types.ts';
import { formatTripStatus } from '../types.ts';

interface LiveBusMapProps {
  buses: LiveBusMarker[];
  heightClass?: string;
  selectedBusId?: number | null;
  onSelectBus?: (busId: number) => void;
}

const GARGOTI_CENTER: [number, number] = [16.365, 74.165];

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function LiveBusMap({
  buses,
  heightClass = 'h-[420px]',
  selectedBusId = null,
  onSelectBus,
}: LiveBusMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: GARGOTI_CENTER,
      zoom: 10,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Campus destination pin
    const campusIcon = L.divIcon({
      className: 'custom-campus-marker',
      html: `<div style="background:#0f172a;color:#fff;font-weight:700;font-size:11px;padding:4px 8px;border-radius:6px;border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.3);white-space:nowrap;">Campus · Gargoti</div>`,
      iconSize: [110, 28],
      iconAnchor: [55, 14],
    });
    L.marker([16.3228, 74.1422], { icon: campusIcon }).addTo(group);

    const bounds: L.LatLngExpression[] = [[16.3228, 74.1422]];

    for (const bus of buses) {
      const isSelected = selectedBusId === bus.busId;

      if (bus.stops && bus.stops.length > 1) {
        const linePoints: [number, number][] = [];
        for (const st of bus.stops) {
          if (typeof st.lat === 'number' && typeof st.lng === 'number') {
            linePoints.push([st.lat, st.lng]);
            bounds.push([st.lat, st.lng]);
          }
        }
        if (linePoints.length > 1) {
          L.polyline(linePoints, {
            color: isSelected ? '#1d4ed8' : bus.tripStatus === 'breakdown' ? '#dc2626' : '#60a5fa',
            weight: isSelected ? 4 : 2,
            opacity: isSelected ? 0.95 : 0.45,
          }).addTo(group);
        }
      }

      if (typeof bus.lat !== 'number' || typeof bus.lng !== 'number') continue;
      bounds.push([bus.lat, bus.lng]);

      const markerBg =
        bus.tripStatus === 'breakdown'
          ? '#dc2626'
          : bus.tripStatus === 'delayed'
            ? '#d97706'
            : bus.tripStatus === 'on_route'
              ? '#16a34a'
              : '#1d4ed8';

      const icon = L.divIcon({
        className: 'custom-bus-marker',
        html: `<div style="background:${markerBg};color:#fff;font-family:JetBrains Mono,monospace;font-weight:700;font-size:11px;width:${isSelected ? 34 : 28}px;height:${isSelected ? 34 : 28}px;display:flex;align-items:center;justify-content:center;border-radius:8px;border:2px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.35);">${escapeHtml(bus.busNumber)}</div>`,
        iconSize: [isSelected ? 34 : 28, isSelected ? 34 : 28],
        iconAnchor: [isSelected ? 17 : 14, isSelected ? 17 : 14],
      });

      const marker = L.marker([bus.lat, bus.lng], { icon }).addTo(group);
      const safeRoute = escapeHtml(bus.routeName);
      const safeBus = escapeHtml(bus.busNumber);
      const safeStatus = escapeHtml(formatTripStatus(bus.tripStatus));
      const safeDriver = escapeHtml(bus.driverName ?? 'Unassigned');
      const safePhone = escapeHtml(bus.driverPhone ?? '—');

      marker.bindPopup(
        `<div style="font-family:DM Sans,sans-serif;min-width:160px;">
          <div style="font-weight:700;color:#0f172a;font-size:13px;">Bus ${safeBus} — ${safeRoute}</div>
          <div style="color:#475569;font-size:12px;margin-top:4px;">Status: <strong>${safeStatus}</strong></div>
          <div style="color:#475569;font-size:12px;">Driver: ${safeDriver}</div>
          <div style="color:#64748b;font-size:11px;">Contact: ${safePhone}</div>
        </div>`,
      );

      if (onSelectBus) {
        marker.on('click', () => onSelectBus(bus.busId));
      }
    }

    if (selectedBusId) {
      const target = buses.find((b) => b.busId === selectedBusId);
      if (target) {
        map.setView([target.lat, target.lng], 11, { animate: true });
        return;
      }
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds as L.LatLngBoundsExpression, { padding: [32, 32], maxZoom: 12 });
    }
  }, [buses, selectedBusId, onSelectBus]);

  return (
    <div className={`w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
