import { ExternalLink, Loader2, LocateFixed, MapPinned, Search, ZoomIn } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BasemapPicker } from "../../components/map/BasemapPicker";
import { LeafletMap, type LeafletMapHandle } from "../../components/map/LeafletMap";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { Field, Panel, SaveBar, SectionIntro, TextArea, useSettingsForm } from "../../components/settings/SettingsUI";
import { BASEMAPS, thumbnailUrl } from "../../config/basemaps";
import { useSiteSettings } from "../../context/SiteSettingsContext";
import { getCurrentPosition, searchPlaces, type PlaceResult } from "../../services/geoService";
import {
  getAdminSiteSettings,
  saveLocationSettings,
  type LocationSettings,
} from "../../services/siteSettingsService";
import { getApiErrorMessage } from "../../utils/errorMessage";

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export function LocationSection() {
  const { refresh } = useSiteSettings();
  const form = useSettingsForm<LocationSettings>(
    async () => (await getAdminSiteSettings()).location,
    async (value) => {
      const saved = await saveLocationSettings(value);
      void refresh();
      return saved;
    },
  );
  const { draft, update } = form;
  const mapRef = useRef<LeafletMapHandle>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [busy, setBusy] = useState<"search" | "locate" | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  // The map is created once from the loaded values; later moves go through the ref.
  const initial = useMemo(
    () =>
      form.original
        ? {
            center: [form.original.latitude, form.original.longitude] as [number, number],
            zoom: form.original.is_pinned ? form.original.zoom : 6,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.original === null],
  );

  if (form.loadError) return <Panel><p className="text-rose-600">Couldn't load the location settings.</p></Panel>;
  if (!draft || !initial) return <LoadingSpinner label="Loading map…" />;

  function placePin(lat: number, lng: number, flyZoom?: number) {
    update({ latitude: round(lat), longitude: round(lng), is_pinned: true });
    if (flyZoom) mapRef.current?.flyTo(lat, lng, flyZoom);
    setHint(null);
  }

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    setBusy("search");
    try {
      setResults(await searchPlaces(query.trim()));
    } catch {
      setResults([]);
      setHint("Search isn't available right now - drag the pin or tap the map instead.");
    } finally {
      setBusy(null);
    }
  }

  async function locateMe() {
    setBusy("locate");
    try {
      const here = await getCurrentPosition();
      placePin(here.lat, here.lng, 18);
    } catch (error) {
      setHint((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <SectionIntro
        icon={MapPinned}
        title="Location & map"
        description="Pin the boarding house so visitors can see it on the map and get directions."
        tone="bg-teal-50 text-teal-600"
      />

      <Panel
        title="Boarding house pin"
        description={draft.is_pinned ? "Drag the pin, or tap the map to move it." : "Search for the place, use your current location, or tap the map to drop the pin."}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <form onSubmit={search} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search an address, barangay or landmark"
                aria-label="Search for a place"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
              />
            </div>
            <button type="submit" disabled={busy !== null} className="rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              {busy === "search" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
            </button>
          </form>
          <button
            type="button"
            onClick={() => void locateMe()}
            disabled={busy !== null}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {busy === "locate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            I'm here now
          </button>
        </div>
        {results && (
          <ul className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-slate-200 scroll-thin">
            {results.length === 0 && <li className="px-3.5 py-3 text-sm text-slate-500">No matches. Try a nearby landmark, then drag the pin.</li>}
            {results.map((place) => (
              <li key={`${place.lat},${place.lng}`}>
                <button
                  type="button"
                  onClick={() => {
                    placePin(place.lat, place.lng, 18);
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
        {hint && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{hint}</p>}

        <div className="relative mt-4 h-[26rem] overflow-hidden rounded-2xl border border-slate-200">
          <LeafletMap
            ref={mapRef}
            center={initial.center}
            zoom={initial.zoom}
            basemap={draft.default_basemap}
            marker={draft.is_pinned ? { lat: draft.latitude, lng: draft.longitude, label: "Boarding house" } : null}
            draggableMarker
            onMarkerMove={(lat, lng) => placePin(lat, lng)}
            onMapClick={(lat, lng) => placePin(lat, lng)}
            className="h-full w-full"
            ariaLabel="Map for placing the boarding house pin"
          />
          <div className="absolute right-3 top-3 z-[400]">
            <BasemapPicker
              value={draft.default_basemap}
              onChange={(value) => update({ default_basemap: value })}
              lat={draft.latitude}
              lng={draft.longitude}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field
            label="Latitude"
            type="number"
            step="0.000001"
            min={-90}
            max={90}
            value={draft.latitude}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (!Number.isNaN(value)) update({ latitude: value, is_pinned: true });
            }}
          />
          <Field
            label="Longitude"
            type="number"
            step="0.000001"
            min={-180}
            max={180}
            value={draft.longitude}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (!Number.isNaN(value)) update({ longitude: value, is_pinned: true });
            }}
          />
        </div>
        {draft.is_pinned && (
          <button type="button" onClick={() => update({ is_pinned: false })} className="mt-3 text-sm font-semibold text-rose-600 hover:underline">
            Remove pin (hide the location on the public map)
          </button>
        )}
      </Panel>

      <Panel title="How the public map opens" description="What visitors see first on the Location page.">
        <p className="mb-2 text-sm font-semibold text-slate-700">Default map style</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {BASEMAPS.map((def) => {
            const selected = draft.default_basemap === def.id;
            return (
              <button
                key={def.id}
                type="button"
                onClick={() => update({ default_basemap: def.id })}
                aria-pressed={selected}
                className={`rounded-xl p-1 text-left transition ${selected ? "bg-brand-50 ring-2 ring-brand-500" : "hover:bg-slate-50"}`}
              >
                <img src={thumbnailUrl(def, draft.latitude, draft.longitude)} alt="" loading="lazy" className="aspect-square w-full rounded-lg bg-slate-100 object-cover" />
                <span className={`mt-1 block px-0.5 text-xs font-semibold ${selected ? "text-brand-800" : "text-slate-700"}`}>{def.label}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1">
            <span className="mb-1.5 flex items-center justify-between text-sm font-semibold text-slate-700">
              Starting zoom <span className="font-normal text-slate-500">{draft.zoom} {draft.zoom >= 17 ? "(street level)" : draft.zoom >= 14 ? "(neighborhood)" : "(town)"}</span>
            </span>
            <input type="range" min={12} max={19} value={draft.zoom} onChange={(e) => update({ zoom: Number(e.target.value) })} className="w-full accent-brand-600" />
          </label>
          <button
            type="button"
            onClick={() => update({ zoom: Math.round(mapRef.current?.getZoom() ?? draft.zoom) })}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ZoomIn className="h-4 w-4" /> Use the map's current zoom
          </button>
        </div>
      </Panel>

      <Panel title="How to find us" description="Landmarks and tips shown next to the map.">
        <TextArea
          label="Directions notes"
          rows={4}
          maxLength={1000}
          value={draft.landmarks}
          placeholder={"e.g. Across the barangay hall, look for the blue gate.\nTricycles from the town proper take about 10 minutes."}
          onChange={(e) => update({ landmarks: e.target.value })}
        />
        <Link to="/location" target="_blank" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline">
          <ExternalLink className="h-4 w-4" /> Preview the public Location page
        </Link>
      </Panel>

      <SaveBar
        dirty={form.dirty}
        saving={form.saving}
        savedAt={form.savedAt}
        error={form.error}
        onSave={() => void form.submit((err) => getApiErrorMessage(err, "Couldn't save the location."))}
        onDiscard={() => {
          form.discard();
          if (form.original) mapRef.current?.flyTo(form.original.latitude, form.original.longitude);
        }}
      />
    </div>
  );
}
