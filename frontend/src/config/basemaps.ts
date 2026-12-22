import type { Basemap } from "../services/siteSettingsService";

export interface TileSpec {
  url: string;
  attribution?: string;
  maxNativeZoom?: number;
  subdomains?: string;
}

export interface BasemapDef {
  id: Basemap;
  label: string;
  description: string;
  base: TileSpec;
  overlays?: TileSpec[];
  maxZoom: number;
}

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const ESRI_ATTRIBUTION =
  "Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community";

/** Free basemaps that need no API key. */
export const BASEMAPS: BasemapDef[] = [
  {
    id: "streets",
    label: "Streets",
    description: "Roads and place names",
    base: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_ATTRIBUTION, maxNativeZoom: 19 },
    maxZoom: 19,
  },
  {
    id: "satellite",
    label: "Satellite",
    description: "Aerial photos",
    base: {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution: ESRI_ATTRIBUTION,
      maxNativeZoom: 18,
    },
    maxZoom: 19,
  },
  {
    id: "hybrid",
    label: "Hybrid",
    description: "Satellite with roads & labels",
    base: {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution: ESRI_ATTRIBUTION,
      maxNativeZoom: 18,
    },
    overlays: [
      {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
        maxNativeZoom: 18,
      },
      {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        maxNativeZoom: 18,
      },
    ],
    maxZoom: 19,
  },
  {
    id: "terrain",
    label: "Terrain",
    description: "Hills and elevation",
    base: {
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      attribution: `${OSM_ATTRIBUTION}, SRTM | Style &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)`,
      maxNativeZoom: 17,
      subdomains: "abc",
    },
    maxZoom: 18,
  },
  {
    id: "light",
    label: "Light",
    description: "Clean and minimal",
    base: {
      url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
      attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>`,
      maxNativeZoom: 20,
      subdomains: "abcd",
    },
    maxZoom: 20,
  },
  {
    id: "dark",
    label: "Dark",
    description: "Easy on the eyes at night",
    base: {
      url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>`,
      maxNativeZoom: 20,
      subdomains: "abcd",
    },
    maxZoom: 20,
  },
];

export function basemapById(id: Basemap | string | undefined): BasemapDef {
  return BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[0];
}

/** URL of a single tile around a point - used for the layer thumbnails. */
export function thumbnailUrl(def: BasemapDef, lat: number, lng: number, zoom = 15): string {
  const z = Math.min(zoom, def.base.maxNativeZoom ?? zoom);
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return def.base.url
    .replace("{s}", (def.base.subdomains ?? "a")[0])
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y))
    .replace("{r}", "");
}
