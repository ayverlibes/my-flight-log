import type { ExpressionSpecification, GeoJSONSource, LayerSpecification, Map as MlMap, StyleSpecification } from 'maplibre-gl';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

/**
 * A vector "drawn map" look (outlines, roads, labels — no aerial photos), in two themes.
 *
 * - Country outlines come from Natural Earth (bundled), so the globe always renders.
 * - Detail (water, parks, roads, runways, place names) streams from OpenFreeMap vector tiles
 *   (OpenStreetMap data, OpenMapTiles schema, free, no API key).
 */

export type Theme = 'map' | 'satellite' | 'radar';

export const THEMES: { key: Theme; label: string }[] = [
  { key: 'map', label: 'Map' },
  { key: 'satellite', label: 'Satellite' },
  { key: 'radar', label: 'Radar' },
];

interface Palette {
  water: string;
  land: string;
  park: string;
  ice: string;
  coast: string;
  border: string;
  stateBorder: string;
  road: string;
  roadCase: string;
  highway: string;
  highwayCase: string;
  runway: string;
  label: string;
  labelHalo: string;
  waterLabel: string;
  route: string;
  routeGlow: string;
  routeGlowOpacity: number;
  airport: string;
  airportStroke: string;
  pulse: string;
}

export const PALETTES: Record<Theme, Palette> = {
  // Google-Maps-like light vector style
  map: {
    water: '#aadaff',
    land: '#f4f3ee',
    park: '#cfe8c6',
    ice: '#ffffff',
    coast: '#8fc3ea',
    border: '#8a8f98',
    stateBorder: '#b7bcc4',
    road: '#ffffff',
    roadCase: '#d6d9de',
    highway: '#fde293',
    highwayCase: '#efb43c',
    runway: '#c9ccd3',
    label: '#3c4043',
    labelHalo: '#ffffff',
    waterLabel: '#3f7fbf',
    route: '#1a56db',
    routeGlow: '#3b82f6',
    routeGlowOpacity: 0.22,
    airport: '#ffffff',
    airportStroke: '#1a56db',
    pulse: '#2563eb',
  },
  // aerial imagery with light outlines and white labels (Google-Earth-like)
  satellite: {
    water: '#0b2342',
    land: '#26332a',
    park: '#26332a',
    ice: '#dfe7ef',
    coast: '#ffffff',
    border: '#ffffff',
    stateBorder: '#d1d5db',
    road: '#ffffff',
    roadCase: '#000000',
    highway: '#fde293',
    highwayCase: '#000000',
    runway: '#ffffff',
    label: '#ffffff',
    labelHalo: '#111827',
    waterLabel: '#bfdbfe',
    route: '#5eead4',
    routeGlow: '#22d3ee',
    routeGlowOpacity: 0.45,
    airport: '#ffffff',
    airportStroke: '#0b1226',
    pulse: '#5eead4',
  },
  // dark night-radar style with glowing outlines
  radar: {
    water: '#040a17',
    land: '#0c1729',
    park: '#0f1f30',
    ice: '#1a2a40',
    coast: '#5eead4',
    border: '#3d7393',
    stateBorder: '#24465e',
    road: '#1a2f4a',
    roadCase: '#0c1729',
    highway: '#2a5070',
    highwayCase: '#0c1729',
    runway: '#2f5576',
    label: '#a9c2dd',
    labelHalo: '#040a17',
    waterLabel: '#3f6c8f',
    route: '#5eead4',
    routeGlow: '#22d3ee',
    routeGlowOpacity: 0.35,
    airport: '#e0f2fe',
    airportStroke: '#0b1226',
    pulse: '#38bdf8',
  },
};

/** Which paint property of which layer takes which palette colour. */
const THEMED: [layer: string, prop: string, key: keyof Palette][] = [
  ['background', 'background-color', 'water'],
  ['ne-land', 'fill-color', 'land'],
  ['ne-coast-glow', 'line-color', 'coast'],
  ['ne-coast', 'line-color', 'coast'],
  ['ne-borders', 'line-color', 'border'],
  ['omt-ocean', 'fill-color', 'water'],
  ['omt-water', 'fill-color', 'water'],
  ['omt-park', 'fill-color', 'park'],
  ['omt-wood', 'fill-color', 'park'],
  ['omt-ice', 'fill-color', 'ice'],
  ['omt-waterway', 'line-color', 'water'],
  ['omt-runway', 'line-color', 'runway'],
  ['omt-state', 'line-color', 'stateBorder'],
  ['omt-country', 'line-color', 'border'],
  ['omt-road-case', 'line-color', 'roadCase'],
  ['omt-road', 'line-color', 'road'],
  ['omt-highway-case', 'line-color', 'highwayCase'],
  ['omt-highway', 'line-color', 'highway'],
  ['label-water', 'text-color', 'waterLabel'],
  ['label-water', 'text-halo-color', 'labelHalo'],
  ['label-country', 'text-color', 'label'],
  ['label-country', 'text-halo-color', 'labelHalo'],
  ['label-state', 'text-color', 'label'],
  ['label-state', 'text-halo-color', 'labelHalo'],
  ['label-city', 'text-color', 'label'],
  ['label-city', 'text-halo-color', 'labelHalo'],
  ['routes-glow', 'line-color', 'routeGlow'],
  ['routes-glow', 'line-opacity', 'routeGlowOpacity'],
  ['routes', 'line-color', 'route'],
  ['routes-upcoming', 'line-color', 'route'],
  ['airports-pulse', 'circle-color', 'pulse'],
  ['airports', 'circle-stroke-color', 'airportStroke'],
];

/** Zoom where the detailed OpenStreetMap coastline takes over from the bundled outlines. */
export const DETAIL_ZOOM = 4.5;

/** Zoomed out: water with the bundled land outlines on it. Zoomed in: land, with OpenStreetMap's exact sea on it. */
const backgroundColor = (p: Palette, outlinesOnly: boolean): string | ExpressionSpecification =>
  outlinesOnly ? p.water : ['step', ['zoom'], p.water, DETAIL_ZOOM, p.land];

/**
 * @param outlinesOnly true only if OpenFreeMap can't be reached at all: then the bundled outlines
 *   draw the land at every zoom instead of OpenStreetMap's coastline.
 */
export function applyTheme(map: MlMap, theme: Theme, outlinesOnly = false) {
  const p = PALETTES[theme];
  for (const [layer, prop, key] of THEMED) {
    if (!map.getLayer(layer)) continue;
    map.setPaintProperty(layer, prop, p[key]);
  }
  map.setPaintProperty('background', 'background-color', backgroundColor(p, outlinesOnly));
  // airports keep the "selected" highlight
  if (map.getLayer('airports')) {
    map.setPaintProperty('airports', 'circle-color', ['case', ['==', ['get', 'selected'], 1], '#f59e0b', p.airport]);
  }
  const show = (layer: string, on: boolean) => map.getLayer(layer) && map.setLayoutProperty(layer, 'visibility', on ? 'visible' : 'none');
  show('ne-coast-glow', theme === 'radar'); // only the radar theme gets the neon coastline glow
  show('satellite', theme === 'satellite');
  // on imagery the outlines stay faint so the photo shows through
  if (map.getLayer('ne-coast')) map.setPaintProperty('ne-coast', 'line-opacity', theme === 'satellite' ? fade(0.35) : fade(1));
  if (map.getLayer('ne-borders')) map.setPaintProperty('ne-borders', 'line-opacity', theme === 'satellite' ? fade(0.45) : fade(0.9));
  map.setSky({
    'sky-color': '#0b1a3d',
    'horizon-color': theme === 'map' ? '#9cc9ff' : theme === 'satellite' ? '#6fa8ff' : '#2f6fb8',
    'fog-color': '#0b1226',
    'atmosphere-blend': ATMOSPHERE,
  });
}

const ATMOSPHERE: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 8, 0];
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']];
// Natural Earth outlines fade out once the detailed OpenStreetMap layers take over
const fade = (max: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 3.8, max, 4.5, 0];

function layers(p: Palette): LayerSpecification[] {
  const omt = { source: 'omt' } as const;
  return [
    { id: 'background', type: 'background', paint: { 'background-color': backgroundColor(p, false) } },
    // the bundled outlines only draw land while zoomed out (zoomed in, land is the background)

    // --- always-available outlines (Natural Earth) ---
    { id: 'ne-land', type: 'fill', source: 'ne-land', paint: { 'fill-color': p.land, 'fill-antialias': true } },

    // --- OpenStreetMap detail ---
    { id: 'omt-wood', type: 'fill', ...omt, 'source-layer': 'landcover', minzoom: 4,
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
      paint: { 'fill-color': p.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0, 7, 0.6] } },
    { id: 'omt-ice', type: 'fill', ...omt, 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'ice'],
      paint: { 'fill-color': p.ice, 'fill-opacity': 0.8 } },
    { id: 'omt-park', type: 'fill', ...omt, 'source-layer': 'park', minzoom: 6, paint: { 'fill-color': p.park } },
    // open sea: only when zoomed in, where it gives the exact coastline (the bundled outlines draw it further out;
    // drawing both made islands and coasts disagree)
    { id: 'omt-ocean', type: 'fill', ...omt, 'source-layer': 'water', minzoom: DETAIL_ZOOM,
      filter: ['==', ['get', 'class'], 'ocean'], paint: { 'fill-color': p.water } },
    // lakes, rivers and bays at every zoom
    { id: 'omt-water', type: 'fill', ...omt, 'source-layer': 'water',
      filter: ['!=', ['get', 'class'], 'ocean'], paint: { 'fill-color': p.water } },
    // shaded relief, shown with 3D terrain
    { id: 'hillshade', type: 'hillshade', source: 'terrain', layout: { visibility: 'none' },
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': 'rgba(0,0,0,0.35)', 'hillshade-highlight-color': 'rgba(255,255,255,0.25)' } },
    { id: 'omt-waterway', type: 'line', ...omt, 'source-layer': 'waterway', minzoom: 8,
      paint: { 'line-color': p.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 3] } },
    { id: 'omt-runway', type: 'line', ...omt, 'source-layer': 'aeroway', minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['runway', 'taxiway']]],
      paint: { 'line-color': p.runway, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 10, 1, 16, 40] } },
    { id: 'omt-state', type: 'line', ...omt, 'source-layer': 'boundary', minzoom: 3,
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.stateBorder, 'line-width': 0.8, 'line-dasharray': [3, 2] } },
    { id: 'omt-road-case', type: 'line', ...omt, 'source-layer': 'transportation', minzoom: 8,
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.roadCase, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 8, 1.5, 16, 14] } },
    { id: 'omt-road', type: 'line', ...omt, 'source-layer': 'transportation', minzoom: 8,
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.road, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 8, 0.8, 16, 11] } },
    { id: 'omt-highway-case', type: 'line', ...omt, 'source-layer': 'transportation', minzoom: 5,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.highwayCase, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 1, 16, 18] } },
    { id: 'omt-highway', type: 'line', ...omt, 'source-layer': 'transportation', minzoom: 5,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.highway, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 5, 0.5, 16, 14] } },
    { id: 'omt-country', type: 'line', ...omt, 'source-layer': 'boundary', minzoom: DETAIL_ZOOM,
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 12, 2.5] } },

    // --- aerial imagery (Satellite theme only) ---
    { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' },
      paint: { 'raster-fade-duration': 200 } },

    // --- outlines drawn on top at globe scale ---
    { id: 'ne-coast-glow', type: 'line', source: 'ne-coast', layout: { 'line-join': 'round', visibility: 'none' },
      paint: { 'line-color': p.coast, 'line-width': 4, 'line-blur': 4, 'line-opacity': fade(0.35) } },
    { id: 'ne-coast', type: 'line', source: 'ne-coast', layout: { 'line-join': 'round' },
      paint: { 'line-color': p.coast, 'line-width': 0.9, 'line-opacity': fade(1) } },
    { id: 'ne-borders', type: 'line', source: 'ne-borders', layout: { 'line-join': 'round' },
      paint: { 'line-color': p.border, 'line-width': 0.7, 'line-opacity': fade(0.9) } },

    // --- labels ---
    { id: 'label-water', type: 'symbol', ...omt, 'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': 12, 'text-letter-spacing': 0.15, 'text-max-width': 6 },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.labelHalo, 'text-halo-width': 1 } },
    { id: 'label-country', type: 'symbol', ...omt, 'source-layer': 'place', maxzoom: 7,
      filter: ['==', ['get', 'class'], 'country'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 15],
        'text-transform': 'uppercase', 'text-letter-spacing': 0.08, 'text-max-width': 7 },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.2 } },
    { id: 'label-state', type: 'symbol', ...omt, 'source-layer': 'place', minzoom: 4.5, maxzoom: 8,
      filter: ['==', ['get', 'class'], 'state'],
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': 11, 'text-transform': 'uppercase', 'text-letter-spacing': 0.1 },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1, 'text-opacity': 0.7 } },
    { id: 'label-city', type: 'symbol', ...omt, 'source-layer': 'place', minzoom: 3.5,
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 10, 15],
        'symbol-sort-key': ['get', 'rank'], 'text-max-width': 8 },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.2 } },
  ];
}

export function buildStyle(theme: Theme): StyleSpecification {
  const p = PALETTES[theme];
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  return {
    version: 8,
    projection: { type: 'globe' },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sky: { 'sky-color': '#0b1a3d', 'horizon-color': '#9cc9ff', 'fog-color': '#0b1226', 'atmosphere-blend': ATMOSPHERE },
    sources: {
      'ne-land': { type: 'geojson', data: empty, attribution: 'Natural Earth' },
      'ne-coast': { type: 'geojson', data: empty },
      'ne-borders': { type: 'geojson', data: empty },
      omt: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © OpenMapTiles © OpenStreetMap contributors',
      },
      satellite: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
      terrain: {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 14,
        attribution: 'Terrain: Mapzen / AWS Open Data',
      },
    },
    layers: layers(p),
  };
}

/** Loads the bundled Natural Earth outlines (split into its own chunk) into the map. */
export async function loadOutlines(map: MlMap) {
  const topo = (await import('world-atlas/countries-50m.json')).default as unknown as Topology<{
    countries: GeometryCollection;
    land: GeometryCollection;
  }>;
  const set = (id: string, data: GeoJSON.GeoJSON) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
  set('ne-land', unwrapPolygons(feature(topo, topo.objects.land)));
  set('ne-coast', cleanLines(mesh(topo, topo.objects.land)));
  set('ne-borders', cleanLines(mesh(topo, topo.objects.countries, (a, b) => a !== b)));
}

/** Makes each polygon ring continuous across the date line (e.g. 179° → 181° instead of
 *  179° → -179°); otherwise MapLibre fills a band all the way around the globe. */
function unwrapPolygons(fc: GeoJSON.FeatureCollection | GeoJSON.Feature): GeoJSON.FeatureCollection {
  const features = fc.type === 'FeatureCollection' ? fc.features : [fc];
  const unwrapRing = (ring: GeoJSON.Position[]) => {
    let offset = 0;
    return ring.map(([lon, lat], i) => {
      if (i > 0) {
        const prev = ring[i - 1][0];
        if (lon - prev > 180) offset -= 360;
        else if (lon - prev < -180) offset += 360;
      }
      return [lon + offset, lat];
    });
  };
  return {
    type: 'FeatureCollection',
    features: features.map((f) => {
      const g = f.geometry;
      if (g.type === 'Polygon') return { ...f, geometry: { ...g, coordinates: g.coordinates.map(unwrapRing) } };
      if (g.type === 'MultiPolygon') return { ...f, geometry: { ...g, coordinates: g.coordinates.map((p) => p.map(unwrapRing)) } };
      return f;
    }),
  };
}

/** Drops the artificial edges in Natural Earth (cuts along the ±180° meridian, segments that hop
 *  across the date line) and the polar latitudes the map can't show, so no stray rings appear. */
function cleanLines(lines: GeoJSON.MultiLineString): GeoJSON.MultiLineString {
  const bad = (a: GeoJSON.Position, b: GeoJSON.Position) =>
    Math.abs(a[1]) > 84 ||
    Math.abs(b[1]) > 84 ||
    (Math.abs(a[0]) > 179.9 && Math.abs(b[0]) > 179.9) ||
    // a segment that jumps across the date line would otherwise be drawn as a ring around the globe
    Math.abs(a[0] - b[0]) > 180;
  const out: GeoJSON.Position[][] = [];
  for (const line of lines.coordinates) {
    let run: GeoJSON.Position[] = [];
    for (let i = 0; i < line.length - 1; i++) {
      if (bad(line[i], line[i + 1])) {
        if (run.length > 1) out.push(run);
        run = [];
      } else {
        if (!run.length) run.push(line[i]);
        run.push(line[i + 1]);
      }
    }
    if (run.length > 1) out.push(run);
  }
  return { type: 'MultiLineString', coordinates: out };
}
