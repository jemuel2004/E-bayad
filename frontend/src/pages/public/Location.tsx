import {
  Bike,
  Car,
  Copy,
  Crosshair,
  ExternalLink,
  Footprints,
  Loader2,
  LocateFixed,
  Mail,
  MapPin,
  MapPinned,
  Navigation,
  Phone,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BasemapPicker } from "../../components/map/BasemapPicker";
import { LeafletMap, type LeafletMapHandle } from "../../components/map/LeafletMap";
import { useBusinessName, useSiteSettings } from "../../context/SiteSettingsContext";
import {
  formatDistance,
  formatDuration,
  getCurrentPosition,
  getRoute,
  googleDirectionsUrl,
  searchPlaces,
  type LatLng,
  type PlaceResult,
  type RouteResult,
  type TravelMode,
} from "../../services/geoService";
import { phoneHref, type Basemap } from "../../services/siteSettingsService";

const MODES: { id: TravelMode; label: string; icon: typeof Car }[] = [
  { id: "car", label: "Drive", icon: Car },
  { id: "bike", label: "Bike", icon: Bike },
  { id: "foot", label: "Walk", icon: Footprints },
];

export function Location() {
  const { settings, isLoading } = useSiteSettings();
  const businessName = useBusinessName();
  const contact = settings?.contact;
  const location = settings?.location;
  const pinned = Boolean(location?.is_pinned);
  const destination: LatLng | null = pinned && location ? { lat: location.latitude, lng: location.longitude } : null;

  const [basemap, setBasemap] = useState<Basemap>("streets");
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<TravelMode>(() => {
    const m = searchParams.get("mode");
    return m === "foot" || m === "bike" || m === "car" ? m : "car";
  });
  // Opened from the assistant's "Open full directions": start from the same point.
  const [origin, setOrigin] = useState<(LatLng & { label: string }) | null>(() => {
    const [lat, lng] = (searchParams.get("from") ?? "").split(",").map(Number);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng, label: "Your location" } : null;
  });
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [copied, setCopied] = useState(false);
  const mapRef = useRef<LeafletMapHandle>(null);

  useEffect(() => {
    if (location) setBasemap(location.default_basemap);
  }, [location]);

  // Route whenever the start point or travel mode changes.
  useEffect(() => {
    if (!origin || !destination) {
      setRoute(null);
      return;
    }
    const controller = new AbortController();
    setRouting(true);
    setRouteError(null);
    getRoute(origin, destination, mode, controller.signal)
      .then((result) => {
        setRoute(result);
        mapRef.current?.fitPoints(result.path);
      })
      .catch((error) => {
        if ((error as Error).name === "AbortError") return;
        setRoute(null);
        setRouteError("Couldn't draw a route right now. Use “Open in Google Maps” for turn-by-turn navigation.");
        mapRef.current?.fitPoints([
          [origin.lat, origin.lng],
          [destination.lat, destination.lng],
        ]);
      })
      .finally(() => setRouting(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin, mode, destination?.lat, destination?.lng]);

  const center = useMemo<[number, number]>(
    () => (location ? [location.latitude, location.longitude] : [12.8797, 121.774]),
    [location],
  );
  const zoom = pinned ? location?.zoom ?? 17 : 6;

  async function locateMe() {
    setRouteError(null);
    setLocating(true);
    try {
      const here = await getCurrentPosition();
      setOrigin({ ...here, label: "Your location" });
    } catch (error) {
      setRouteError((error as Error).message);
    } finally {
      setLocating(false);
    }
  }

  async function runSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setRouteError(null);
    try {
      const found = await searchPlaces(query.trim());
      setResults(found);
    } catch {
      setResults([]);
      setRouteError("Search isn't available right now. Try “Use my location” or tap the map.");
    } finally {
      setSearching(false);
    }
  }

  function copyAddress() {
    if (!contact?.address) return;
    navigator.clipboard
      ?.writeText(contact.address)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => undefined);
  }

  if (isLoading && !settings) {
    return <div className="py-24 text-center text-slate-500">Loading map…</div>;
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">Find us</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Location &amp; directions
          </h1>
          <p className="mt-2 max-w-2xl text-lg text-slate-600">
            See exactly where {businessName} is and get directions from wherever you are.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_25rem]">
        {/* Map */}
        <div className="relative h-[58vh] min-h-[22rem] overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-sm lg:h-[calc(100vh-14rem)] lg:min-h-[34rem]">
          <LeafletMap
            ref={mapRef}
            center={center}
            zoom={zoom}
            basemap={basemap}
            marker={destination ? { ...destination, label: businessName } : null}
            userLocation={origin}
            route={route?.path ?? null}
            onMapClick={(lat, lng) => {
              if (picking) {
                setOrigin({ lat, lng, label: "Point on the map" });
                setPicking(false);
              }
            }}
            className="h-full w-full"
            ariaLabel={`Map showing ${businessName}`}
          />

          <div className="pointer-events-none absolute inset-x-3 top-3 z-[400] flex items-start justify-between gap-2">
            <div className="pointer-events-auto flex flex-col gap-2">
              {destination && (
                <button
                  type="button"
                  onClick={() => mapRef.current?.flyTo(destination.lat, destination.lng, location?.zoom ?? 17)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 text-sm font-semibold text-ink shadow-lg ring-1 ring-black/5 backdrop-blur hover:bg-white"
                >
                  <MapPinned className="h-4 w-4 text-brand-700" /> Boarding house
                </button>
              )}
              {origin && (
                <button
                  type="button"
                  onClick={() => mapRef.current?.flyTo(origin.lat, origin.lng, 16)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-2 text-sm font-semibold text-ink shadow-lg ring-1 ring-black/5 backdrop-blur hover:bg-white"
                >
                  <LocateFixed className="h-4 w-4 text-blue-600" /> Start point
                </button>
              )}
            </div>
            <BasemapPicker
              className="pointer-events-auto"
              value={basemap}
              onChange={setBasemap}
              lat={center[0]}
              lng={center[1]}
            />
          </div>

          {picking && (
            <div className="absolute inset-x-3 bottom-3 z-[400] flex items-center justify-between gap-3 rounded-2xl bg-ink/90 px-4 py-3 text-sm text-white shadow-xl backdrop-blur">
              <span className="flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-brand-300" /> Tap the map where you're starting from.
              </span>
              <button type="button" onClick={() => setPicking(false)} className="font-semibold text-brand-200 hover:text-white">
                Cancel
              </button>
            </div>
          )}

          {!pinned && (
            <div className="absolute inset-x-3 bottom-3 z-[400] rounded-2xl bg-white/95 p-4 text-sm shadow-xl ring-1 ring-black/5 backdrop-blur">
              <p className="font-semibold text-ink">The exact spot hasn't been pinned yet.</p>
              <p className="mt-1 text-slate-600">
                {contact?.address ? `We're at ${contact.address}.` : "Please contact us for directions."}
                {contact?.maps_url && (
                  <>
                    {" "}
                    <a href={contact.maps_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
                      Open in Google Maps
                    </a>
                  </>
                )}
              </p>
            </div>
          )}
        </div>

        {/* Panel */}
        <div className="space-y-4">
          <section className="rounded-3xl border border-brand-100 bg-white p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <MapPin className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-ink">{businessName}</h2>
                {contact?.address ? (
                  <p className="mt-0.5 text-[0.95rem] text-slate-600">{contact.address}</p>
                ) : (
                  <p className="mt-0.5 text-[0.95rem] text-slate-400">Address not set yet.</p>
                )}
                {contact?.address && (
                  <button type="button" onClick={copyAddress} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
                    <Copy className="h-3.5 w-3.5" /> {copied ? "Copied!" : "Copy address"}
                  </button>
                )}
              </div>
            </div>
            {location?.landmarks && (
              <div className="mt-4 rounded-2xl bg-amber-50/70 px-4 py-3 text-[0.95rem] text-amber-900">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-amber-700">How to find us</p>
                <p className="whitespace-pre-line">{location.landmarks}</p>
              </div>
            )}
            {(contact?.phone || contact?.email || contact?.facebook_url) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {contact?.phone && (
                  <a href={phoneHref(contact.phone)} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200">
                    <Phone className="h-4 w-4" /> Call
                  </a>
                )}
                {contact?.email && (
                  <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200">
                    <Mail className="h-4 w-4" /> Email
                  </a>
                )}
                {contact?.facebook_url && (
                  <a href={contact.facebook_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200">
                    <ExternalLink className="h-4 w-4" /> Facebook
                  </a>
                )}
              </div>
            )}
          </section>

          {destination && (
            <section className="rounded-3xl border border-brand-100 bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <Navigation className="h-5 w-5 text-brand-700" /> Get directions
              </h2>

              <p className="mt-4 text-sm font-semibold text-slate-700">Starting point</p>
              {origin ? (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-blue-50 px-3.5 py-2.5 text-[0.95rem] text-blue-900">
                  <span className="flex min-w-0 items-center gap-2">
                    <LocateFixed className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate">{origin.label}</span>
                  </span>
                  <button type="button" onClick={() => { setOrigin(null); setRoute(null); setResults(null); }} aria-label="Clear starting point" className="text-blue-700 hover:text-blue-900">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void locateMe()}
                      disabled={locating}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
                    >
                      {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                      My location
                    </button>
                    <button
                      type="button"
                      onClick={() => setPicking(true)}
                      className={`inline-flex items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-semibold ${picking ? "border-brand-500 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                    >
                      <Crosshair className="h-4 w-4" /> Pick on map
                    </button>
                  </div>
                  <form onSubmit={runSearch} className="mt-2 flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search a place or barangay"
                        aria-label="Search a starting place"
                        className="w-full rounded-2xl border border-slate-300 py-2.5 pl-9 pr-3 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
                      />
                    </div>
                    <button type="submit" disabled={searching} className="rounded-2xl border border-slate-300 px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                      {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
                    </button>
                  </form>
                  {results && (
                    <ul className="mt-2 max-h-56 overflow-y-auto rounded-2xl border border-slate-200 scroll-thin">
                      {results.length === 0 && <li className="px-3.5 py-3 text-sm text-slate-500">No places found. Try a nearby landmark.</li>}
                      {results.map((place) => (
                        <li key={`${place.lat},${place.lng}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setOrigin({ lat: place.lat, lng: place.lng, label: place.name.split(",").slice(0, 2).join(",") });
                              setResults(null);
                            }}
                            className="block w-full px-3.5 py-2.5 text-left text-sm text-slate-700 hover:bg-brand-50"
                          >
                            {place.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              <div className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1" role="radiogroup" aria-label="Travel mode">
                {MODES.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={mode === id}
                    onClick={() => setMode(id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition ${
                      mode === id ? "bg-white text-brand-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon className="h-4 w-4" /> {label}
                  </button>
                ))}
              </div>

              {routing && (
                <p className="mt-4 flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Finding the best route…
                </p>
              )}
              {route && !routing && (
                <div className="mt-4 rounded-2xl bg-brand-50 px-4 py-3">
                  <p className="font-display text-2xl font-bold text-brand-900">{formatDuration(route.duration)}</p>
                  <p className="text-sm text-brand-800">{formatDistance(route.distance)} · estimated</p>
                  {route.steps.length > 0 && (
                    <button type="button" onClick={() => setShowSteps((v) => !v)} className="mt-2 text-sm font-semibold text-brand-700 hover:underline">
                      {showSteps ? "Hide steps" : `Show ${route.steps.length} steps`}
                    </button>
                  )}
                </div>
              )}
              {route && showSteps && (
                <ol className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1 scroll-thin">
                  {route.steps.map((step, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <span className="mt-0.5 inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                        {i + 1}
                      </span>
                      <span className="flex-1 text-slate-700">
                        {step.instruction}
                        {step.distance > 0 && <span className="text-slate-400"> · {formatDistance(step.distance)}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {routeError && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{routeError}</p>}

              <a
                href={googleDirectionsUrl(destination, mode, origin)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <ExternalLink className="h-4 w-4" /> Open in Google Maps
              </a>
              <p className="mt-2 text-center text-xs text-slate-400">Routes by OpenStreetMap. Times are estimates.</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
