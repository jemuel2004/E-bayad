/**
 * Free, key-less geo services:
 * - Place search: OpenStreetMap Nominatim (light use only - we call it on
 *   explicit search, never per keystroke).
 * - Routing: OSRM servers run by FOSSGIS for openstreetmap.org (car, bike,
 *   foot profiles).
 * Both are community services, so everything here degrades gracefully and
 * the UI always offers "Open in Google Maps" as a fallback.
 */

export type TravelMode = "car" | "bike" | "foot";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface PlaceResult {
  name: string;
  lat: number;
  lng: number;
}

export interface RouteStep {
  instruction: string;
  distance: number; // meters
}

export interface RouteResult {
  distance: number; // meters
  duration: number; // seconds
  path: [number, number][]; // [lat, lng]
  steps: RouteStep[];
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  url.searchParams.set("countrycodes", "ph");
  const response = await fetch(url, { signal, headers: { "Accept-Language": "en" } });
  if (!response.ok) throw new Error("search failed");
  const data = (await response.json()) as { display_name: string; lat: string; lon: string }[];
  return data.map((item) => ({ name: item.display_name, lat: Number(item.lat), lng: Number(item.lon) }));
}

const ROUTER: Record<TravelMode, string> = {
  car: "https://routing.openstreetmap.de/routed-car/route/v1/driving",
  bike: "https://routing.openstreetmap.de/routed-bike/route/v1/driving",
  foot: "https://routing.openstreetmap.de/routed-foot/route/v1/driving",
};

interface OsrmStep {
  distance: number;
  name: string;
  maneuver: { type: string; modifier?: string; exit?: number };
}

function describe(step: OsrmStep): string {
  const road = step.name ? ` onto ${step.name}` : "";
  const { type, modifier, exit } = step.maneuver;
  const dir = modifier ? modifier.replace("sharp ", "sharp ").replace("slight ", "slight ") : "";
  switch (type) {
    case "depart":
      return `Head ${modifier ? `${dir} ` : "out "}${step.name ? `on ${step.name}` : ""}`.trim();
    case "arrive":
      return "You have arrived at the boarding house";
    case "turn":
    case "end of road":
      return dir === "straight" ? `Continue straight${road}` : `Turn ${dir}${road}`;
    case "continue":
    case "new name":
      return `Continue${dir && dir !== "straight" ? ` ${dir}` : ""}${road}`;
    case "merge":
      return `Merge ${dir}${road}`.replace("  ", " ");
    case "fork":
      return `Keep ${dir} at the fork${road}`;
    case "on ramp":
      return `Take the ramp ${dir}${road}`;
    case "off ramp":
      return `Take the exit ${dir}${road}`;
    case "roundabout":
    case "rotary":
      return `At the roundabout, take exit ${exit ?? 1}${road}`;
    case "exit roundabout":
    case "exit rotary":
      return `Exit the roundabout${road}`;
    default:
      return `${dir ? `Go ${dir}` : "Continue"}${road}`;
  }
}

export async function getRoute(
  from: LatLng,
  to: LatLng,
  mode: TravelMode,
  signal?: AbortSignal,
): Promise<RouteResult> {
  const url = `${ROUTER[mode]}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("route failed");
  const data = await response.json();
  const route = data?.routes?.[0];
  if (!route) throw new Error("no route");
  const steps: RouteStep[] = (route.legs?.[0]?.steps ?? []).map((step: OsrmStep) => ({
    instruction: describe(step),
    distance: step.distance,
  }));
  return {
    distance: route.distance,
    duration: route.duration,
    path: (route.geometry.coordinates as [number, number][]).map(([lng, lat]) => [lat, lng]),
    steps,
  };
}

export function formatDistance(meters: number): string {
  if (meters < 950) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

const GOOGLE_MODE: Record<TravelMode, string> = { car: "driving", bike: "bicycling", foot: "walking" };

export function googleDirectionsUrl(to: LatLng, mode: TravelMode, from?: LatLng | null): string {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("destination", `${to.lat},${to.lng}`);
  url.searchParams.set("travelmode", GOOGLE_MODE[mode]);
  if (from) url.searchParams.set("origin", `${from.lat},${from.lng}`);
  return url.toString();
}

export function getCurrentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Your browser can't share your location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (error) =>
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? "Location access is blocked. Allow it in your browser, or search for your starting point instead."
              : window.isSecureContext
                ? "Couldn't find your location. Try again, or search for your starting point."
                : "Your location needs a secure connection (https://). Search for your starting point instead.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  });
}
