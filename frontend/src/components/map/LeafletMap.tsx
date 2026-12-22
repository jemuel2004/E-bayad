import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { basemapById } from "../../config/basemaps";
import type { Basemap } from "../../services/siteSettingsService";

export interface LeafletMapHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitPoints: (points: [number, number][]) => void;
  getZoom: () => number;
  getCenter: () => { lat: number; lng: number };
  invalidate: () => void;
}

interface LeafletMapProps {
  center: [number, number];
  zoom: number;
  basemap: Basemap;
  marker?: { lat: number; lng: number; label?: string } | null;
  draggableMarker?: boolean;
  onMarkerMove?: (lat: number, lng: number) => void;
  onMapClick?: (lat: number, lng: number) => void;
  userLocation?: { lat: number; lng: number } | null;
  route?: [number, number][] | null;
  /** Keep these points in view (e.g. a route's start and end). */
  fitTo?: [number, number][] | null;
  /** false = a still picture of the map (no drag/zoom), e.g. inside a chat bubble. */
  interactive?: boolean;
  className?: string;
  ariaLabel?: string;
}

const PIN_SVG = `
<svg class="pin-body" width="44" height="54" viewBox="0 0 44 54" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M22 53c-1.3 0-2.4-.7-3-1.8C12.6 40.6 2 31.6 2 21 2 10 11 1 22 1s20 9 20 20c0 10.6-10.6 19.6-17 30.2-.6 1.1-1.7 1.8-3 1.8z" fill="#0f766e" stroke="#ffffff" stroke-width="2"/>
  <circle cx="22" cy="21" r="12" fill="#ffffff"/>
  <path d="M15.5 21.6 22 16l6.5 5.6" fill="none" stroke="#0f766e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M17.5 20.3v6.4h9v-6.4" fill="none" stroke="#0f766e" stroke-width="2.2" stroke-linejoin="round"/>
</svg>`;

const pinIcon = L.divIcon({
  className: "ebayad-pin",
  html: PIN_SVG,
  iconSize: [44, 54],
  iconAnchor: [22, 52],
  popupAnchor: [0, -46],
});

const meIcon = L.divIcon({
  className: "ebayad-me",
  html: '<div class="me-dot"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

export const LeafletMap = forwardRef<LeafletMapHandle, LeafletMapProps>(function LeafletMap(
  {
    center,
    zoom,
    basemap,
    marker,
    draggableMarker = false,
    onMarkerMove,
    onMapClick,
    userLocation,
    route,
    fitTo,
    interactive = true,
    className = "",
    ariaLabel = "Map",
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayers = useRef<L.TileLayer[]>([]);
  const markerRef = useRef<L.Marker | null>(null);
  const meRef = useRef<L.Marker | null>(null);
  const routeRef = useRef<L.Layer | null>(null);
  const handlers = useRef({ onMarkerMove, onMapClick });
  handlers.current = { onMarkerMove, onMapClick };

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: interactive,
      dragging: interactive,
      touchZoom: interactive,
      doubleClickZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
    });
    if (interactive) L.control.zoom({ position: "bottomright" }).addTo(map);
    map.attributionControl.setPrefix(false);
    map.on("click", (event: L.LeafletMouseEvent) => {
      handlers.current.onMapClick?.(event.latlng.lat, event.latlng.lng);
    });
    mapRef.current = map;
    // The container may still be animating in (PageFade) - recompute size.
    const id = window.setTimeout(() => map.invalidateSize(), 250);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(containerRef.current);
    return () => {
      window.clearTimeout(id);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      meRef.current = null;
      routeRef.current = null;
      tileLayers.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Basemap layers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    tileLayers.current.forEach((layer) => layer.remove());
    const def = basemapById(basemap);
    const make = (spec: typeof def.base) =>
      L.tileLayer(spec.url, {
        attribution: spec.attribution,
        maxZoom: def.maxZoom,
        maxNativeZoom: spec.maxNativeZoom,
        subdomains: spec.subdomains ?? "abc",
      });
    tileLayers.current = [make(def.base), ...(def.overlays ?? []).map(make)];
    tileLayers.current.forEach((layer) => layer.addTo(map));
    map.setMaxZoom(def.maxZoom);
  }, [basemap]);

  // Boarding house pin.
  const markerLat = marker?.lat;
  const markerLng = marker?.lng;
  const markerLabel = marker?.label;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markerLat === undefined || markerLng === undefined) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const m = L.marker([markerLat, markerLng], {
        icon: pinIcon,
        draggable: draggableMarker,
        keyboard: true,
        title: markerLabel ?? "Boarding house",
        alt: markerLabel ?? "Boarding house",
        autoPan: true,
      });
      m.on("dragend", () => {
        const pos = m.getLatLng();
        handlers.current.onMarkerMove?.(pos.lat, pos.lng);
      });
      m.addTo(map);
      markerRef.current = m;
    } else {
      markerRef.current.setLatLng([markerLat, markerLng]);
      if (draggableMarker) markerRef.current.dragging?.enable();
      else markerRef.current.dragging?.disable();
    }
    markerRef.current.unbindTooltip();
    if (markerLabel) {
      markerRef.current.bindTooltip(markerLabel, { direction: "top", offset: [0, -48] });
    }
  }, [markerLat, markerLng, markerLabel, draggableMarker]);

  // "You are here" dot.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!userLocation) {
      meRef.current?.remove();
      meRef.current = null;
      return;
    }
    if (!meRef.current) {
      meRef.current = L.marker([userLocation.lat, userLocation.lng], { icon: meIcon, title: "Your location", keyboard: false }).addTo(map);
    } else {
      meRef.current.setLatLng([userLocation.lat, userLocation.lng]);
    }
  }, [userLocation]);

  // Route line.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    routeRef.current?.remove();
    routeRef.current = null;
    if (route && route.length > 1) {
      // Wide white casing under a teal line - readable on every basemap.
      const casing = L.polyline(route, { color: "#ffffff", weight: 9, opacity: 0.9 });
      const line = L.polyline(route, { color: "#0d9488", weight: 5, opacity: 0.95 });
      const group = L.featureGroup([casing, line]);
      group.addTo(map);
      routeRef.current = group;
    }
  }, [route]);

  // Fit the given points (route ends, pin + you) once they're known.
  const fitKey = fitTo?.map((p) => p.join(",")).join(";") ?? "";
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitTo || fitTo.length === 0) return;
    if (fitTo.length === 1) map.setView(fitTo[0], map.getZoom());
    else map.fitBounds(L.latLngBounds(fitTo), { padding: [28, 28], maxZoom: 17 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (lat, lng, z) => mapRef.current?.flyTo([lat, lng], z ?? mapRef.current.getZoom(), { duration: 0.8 }),
      fitPoints: (points) => {
        if (mapRef.current && points.length) {
          mapRef.current.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 17 });
        }
      },
      getZoom: () => mapRef.current?.getZoom() ?? zoom,
      getCenter: () => {
        const c = mapRef.current?.getCenter();
        return { lat: c?.lat ?? center[0], lng: c?.lng ?? center[1] };
      },
      invalidate: () => mapRef.current?.invalidateSize(),
    }),
    [center, zoom],
  );

  return <div ref={containerRef} className={`z-0 ${className}`} role="region" aria-label={ariaLabel} />;
});
