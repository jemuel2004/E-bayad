import { LeafletMap } from "../map/LeafletMap";

interface ChatMapProps {
  lat: number;
  lng: number;
  zoom: number;
  label: string;
  from?: { lat: number; lng: number } | null;
  route?: [number, number][] | null;
}

/** A still map picture for chat bubbles (loaded on demand with Leaflet). */
export default function ChatMap({ lat, lng, zoom, label, from, route }: ChatMapProps) {
  let fit: [number, number][] | null = null;
  if (route && route.length > 1) {
    const lats = route.map((p) => p[0]);
    const lngs = route.map((p) => p[1]);
    fit = [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ];
  } else if (from) {
    fit = [
      [from.lat, from.lng],
      [lat, lng],
    ];
  }
  return (
    <LeafletMap
      center={[lat, lng]}
      zoom={zoom}
      basemap="streets"
      marker={{ lat, lng, label }}
      userLocation={from ?? null}
      route={route ?? null}
      fitTo={fit}
      interactive={false}
      className="h-full w-full"
      ariaLabel={`Map showing ${label}`}
    />
  );
}
