import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { applyTheme, buildStyle, loadOutlines, PALETTES, THEMES, type Theme } from './mapStyle';
import type { AirportMap, Flight } from '../logbook/types';
import './GlobeMap.scss';

interface GlobeMapProps {
  flights: Flight[]; // flights currently shown (year filter applied)
  airports: AirportMap;
  selectedFlight: Flight | null;
  selectedAirport: string | null;
  /** While replaying: how many flights are fully drawn, plus progress (0–1) of the next one. */
  replay: { index: number; progress: number } | null;
  onSelectFlight: (id: string) => void;
  onSelectAirport: (iata: string) => void;
  onClearSelection: () => void;
  /** Where the globe starts: the middle of the logged airports. */
  home: [number, number];
}

const SELECTED = '#f59e0b';

/**
 * The bottom sheet covers the lower 28% of the screen. Centre the globe a little above the middle of
 * the visible part, and size it to fit, so it never runs under the stats on short or narrow screens.
 */
/**
 * The free area for the globe: below the title (phones only; on wider screens the title sits to the
 * side) and above the bottom sheet, or above the map buttons on phones, where they sit just over the
 * sheet. Measured from the page so the iPhone status bar and notch are accounted for.
 */
function globeArea() {
  const h = window.innerHeight, w = window.innerWidth;
  const narrow = w <= 768;
  const sheetTop = h * (narrow ? 0.7 : 0.72); // matches .sheet { margin-top } in App.scss
  let top = 0;
  let bottom = sheetTop;
  if (narrow) {
    const brand = document.querySelector('.brand')?.getBoundingClientRect();
    const controls = document.querySelector('.globe-controls')?.getBoundingClientRect();
    if (brand) top = brand.bottom + 8;
    if (controls && controls.top > top) bottom = Math.min(bottom, controls.top - 8);
  }
  const height = Math.max(120, bottom - top);
  return {
    padding: { top: Math.round(top), left: 0, right: 0, bottom: Math.round(h - top - height) },
    diameter: Math.min(height * (narrow ? 0.94 : 0.86), w * (narrow ? 0.9 : 0.82)),
  };
}
const globePadding = () => globeArea().padding;

function homeView(center: [number, number] = [-35, 32]) {
  const { diameter } = globeArea();
  // at zoom z the globe is 512·2^z / π pixels across; MapLibre enlarges it by 1/cos(latitude)
  // when centred away from the equator, so take that back off
  const latFix = Math.log2(Math.cos((center[1] * Math.PI) / 180));
  const zoom = Math.max(0.2, Math.min(2.2, Math.log2((diameter * Math.PI) / 512) + latFix));
  return { center, zoom };
}

type Feature = GeoJSON.Feature<GeoJSON.Geometry, Record<string, string | number>>;
const collection = (features: Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Splits a continuous (unwrapped) path where it crosses the ±180° meridian, so the map
 *  doesn't draw a loop around the globe for trans-Pacific flights. */
function splitAtAntimeridian(path: [number, number][]): [number, number][][] {
  const parts: [number, number][][] = [[]];
  for (let i = 0; i < path.length; i++) {
    const [lon, lat] = path[i];
    if (i > 0) {
      const [pLon, pLat] = path[i - 1];
      const band = (l: number) => Math.floor((l + 180) / 360);
      if (band(pLon) !== band(lon)) {
        // the meridian line being crossed, in the same unwrapped space as the path
        const boundary = band(pLon) * 360 - 180 + (lon > pLon ? 360 : 0);
        const t = (boundary - pLon) / (lon - pLon);
        const cLat = pLat + (lat - pLat) * t;
        const side = lon > pLon ? 180 : -180;
        parts[parts.length - 1].push([side, cLat]);
        parts.push([[-side, cLat]]);
      }
    }
    parts[parts.length - 1].push([wrapLon(lon), lat]);
  }
  return parts.filter((p) => p.length > 1);
}

function routeFeature(f: Flight, path = f.path): Feature {
  const parts = splitAtAntimeridian(path);
  return {
    type: 'Feature',
    geometry: parts.length === 1 ? { type: 'LineString', coordinates: parts[0] } : { type: 'MultiLineString', coordinates: parts },
    properties: { id: f.id, upcoming: f.upcoming ? 1 : 0, label: `${f.code} · ${f.origin} → ${f.destination} · ${f.date}${f.upcoming ? ' · upcoming' : ''}` },
  };
}

/** Zoom that roughly fits a route of the given length on screen. */
function zoomForDistance(miles: number) {
  return Math.max(1.2, Math.min(6.5, 6.2 - Math.log2(Math.max(miles, 100) / 150)));
}

export default function GlobeMap(props: GlobeMapProps) {
  const { flights, airports, selectedFlight, selectedAirport, replay } = props;
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('globe-theme');
      return THEMES.some((t) => t.key === saved) ? (saved as Theme) : 'map';
    } catch {
      return 'map';
    }
  });
  const [terrain, setTerrain] = useState(false);
  const spinning = useRef(true);
  // OpenFreeMap status: any tile loaded → fine; errors before that → it's unreachable,
  // so fall back to drawing land from the bundled outlines at every zoom (see applyTheme)
  const omtLoaded = useRef(false);
  const outlinesOnly = useRef(false);
  const themeRef = useRef<Theme>('map');
  // keep the latest callbacks for map event handlers registered once
  const handlers = useRef(props);
  handlers.current = props;

  // ---- create the map once ----
  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: buildStyle('map'),
      ...homeView(),
      maxPitch: 75,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // keep the globe centred in the part of the screen the bottom sheet doesn't cover
    const pad = () => map.setPadding(globePadding());
    pad();
    window.addEventListener('resize', pad);

    // Selecting a flight or airport zooms in with a tilt. When you zoom back out yourself, ease the tilt
    // back to flat so the globe settles exactly where it started instead of sitting tilted and lower.
    // (MapLibre doesn't mark wheel/pinch zoom steps as user-made, so watch the gestures directly.)
    let gestureAt = 0;
    let zoomOutFrom: { zoom: number; pitch: number; flat: number } | null = null;
    const onGesture = () => {
      const now = Date.now();
      // measure once per gesture: homeView() reads the page layout, too costly to repeat every frame
      if (now - gestureAt > 600) {
        const pitch = map.getPitch();
        zoomOutFrom = { zoom: map.getZoom(), pitch, flat: pitch ? homeView([map.getCenter().lng, map.getCenter().lat]).zoom : 0 };
      }
      gestureAt = now;
    };
    const el = map.getContainer();
    for (const type of ['wheel', 'touchstart', 'touchmove', 'dblclick']) el.addEventListener(type, onGesture, { passive: true, capture: true });
    el.querySelector('.maplibregl-ctrl-top-right')?.addEventListener('click', onGesture, { capture: true });
    map.on('zoom', () => {
      if (!zoomOutFrom || zoomOutFrom.pitch === 0 || Date.now() - gestureAt > 1200) return;
      const z = map.getZoom();
      if (z >= zoomOutFrom.zoom) return; // zooming in: leave the tilt alone
      const flat = zoomOutFrom.flat;
      const span = zoomOutFrom.zoom - flat;
      const t = span > 0.05 ? Math.min(1, Math.max(0, (z - flat) / span)) : 0;
      // Change the tilt on the camera directly: map.setPitch() starts a new camera move, which cancels the
      // pinch or scroll in progress (zooming out after selecting a flight barely moved on phones).
      const tr = (map as unknown as { transform: { setPitch(p: number): void } }).transform;
      tr.setPitch(zoomOutFrom.pitch * t);
      map.triggerRepaint();
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'map-tooltip', offset: 12 });

    // switch to the exact OpenStreetMap coastline as soon as its tiles actually load
    const onData = (e: maplibregl.MapSourceDataEvent) => {
      if (e.sourceId !== 'omt' || !e.tile) return;
      omtLoaded.current = true;
      if (outlinesOnly.current) {
        outlinesOnly.current = false; // it came back
        applyTheme(map, themeRef.current, false);
      }
      map.off('sourcedata', onData);
    };
    map.on('sourcedata', onData);
    map.on('error', (e) => {
      const sourceId = (e as unknown as { sourceId?: string }).sourceId;
      if (sourceId !== 'omt' || omtLoaded.current || outlinesOnly.current) return;
      outlinesOnly.current = true;
      if (map.getLayer('background')) applyTheme(map, themeRef.current, true);
      map.on('sourcedata', onData); // switch back if it starts working
    });

    map.on('load', () => {
      loadOutlines(map).catch((e) => console.error('Could not load country outlines', e));
      map.addSource('routes', { type: 'geojson', data: collection([]), lineMetrics: true });
      map.addSource('selected', { type: 'geojson', data: collection([]), lineMetrics: true });
      map.addSource('airports', { type: 'geojson', data: collection([]) });
      map.addSource('head', { type: 'geojson', data: collection([]) });

      const line = { 'line-join': 'round', 'line-cap': 'round' } as const;
      const flown = ['!=', ['get', 'upcoming'], 1] as maplibregl.FilterSpecification;
      map.addLayer({ id: 'routes-glow', type: 'line', source: 'routes', layout: line, filter: flown,
        paint: { 'line-color': PALETTES.map.routeGlow, 'line-width': 7, 'line-blur': 6, 'line-opacity': PALETTES.map.routeGlowOpacity } });
      map.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: line, filter: flown,
        paint: { 'line-color': PALETTES.map.route, 'line-width': 1.8, 'line-opacity': 0.9 } });
      // flights that haven't happened yet: dashed
      map.addLayer({ id: 'routes-upcoming', type: 'line', source: 'routes', layout: { 'line-join': 'round' },
        filter: ['==', ['get', 'upcoming'], 1],
        paint: { 'line-color': PALETTES.map.route, 'line-width': 1.6, 'line-opacity': 0.85, 'line-dasharray': [2, 2.5] } });
      map.addLayer({ id: 'routes-hit', type: 'line', source: 'routes', layout: line,
        paint: { 'line-color': '#000', 'line-width': 14, 'line-opacity': 0 } });
      map.addLayer({ id: 'selected-glow', type: 'line', source: 'selected', layout: line,
        paint: { 'line-color': SELECTED, 'line-width': 12, 'line-blur': 8, 'line-opacity': 0.55 } });
      map.addLayer({ id: 'selected', type: 'line', source: 'selected', layout: line,
        paint: {
          'line-width': 3,
          'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, '#fbbf24', 1, SELECTED],
        } });
      map.addLayer({ id: 'airports-pulse', type: 'circle', source: 'airports',
        paint: { 'circle-color': PALETTES.map.pulse, 'circle-radius': 6, 'circle-opacity': 0.4, 'circle-pitch-alignment': 'map' } });
      map.addLayer({ id: 'airports', type: 'circle', source: 'airports',
        paint: {
          'circle-color': ['case', ['==', ['get', 'selected'], 1], SELECTED, PALETTES.map.airport],
          'circle-radius': ['interpolate', ['linear'], ['get', 'visits'], 1, 3.5, 30, 7],
          'circle-stroke-color': PALETTES.map.airportStroke,
          'circle-stroke-width': 2,
        } });
      map.addLayer({ id: 'head-glow', type: 'circle', source: 'head',
        paint: { 'circle-color': SELECTED, 'circle-radius': 14, 'circle-blur': 1, 'circle-opacity': 0.7 } });
      map.addLayer({ id: 'head', type: 'circle', source: 'head',
        paint: { 'circle-color': '#fff', 'circle-radius': 4, 'circle-stroke-color': SELECTED, 'circle-stroke-width': 2 } });

      // interactions
      map.on('click', 'airports', (e) => {
        const iata = e.features?.[0]?.properties?.iata;
        if (iata) handlers.current.onSelectAirport(iata);
      });
      map.on('click', 'routes-hit', (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ['airports'] }).length) return;
        const id = e.features?.[0]?.properties?.id;
        if (id) handlers.current.onSelectFlight(id);
      });
      map.on('click', (e) => {
        if (!map.queryRenderedFeatures(e.point, { layers: ['airports', 'routes-hit'] }).length) {
          handlers.current.onClearSelection();
        }
      });
      for (const layer of ['airports', 'routes-hit'] as const) {
        map.on('mousemove', layer, (e) => {
          map.getCanvas().style.cursor = 'pointer';
          const p = e.features?.[0]?.properties;
          if (!p) return;
          hover.setLngLat(e.lngLat).setText(layer === 'airports' ? `${p.iata} · ${p.city}` : p.label).addTo(map);
        });
        map.on('mouseleave', layer, () => {
          map.getCanvas().style.cursor = '';
          hover.remove();
        });
      }
      setReady(true);
    });

    // gentle auto-rotation, like a screensaver, until someone touches the globe
    const stopSpin = () => (spinning.current = false);
    map.on('mousedown', stopSpin);
    map.on('touchstart', stopSpin);
    map.on('wheel', stopSpin);
    const spin = () => {
      if (!spinning.current || map.getZoom() > 3) return;
      const c = map.getCenter();
      map.easeTo({ center: [c.lng - 12, c.lat], duration: 4000, easing: (t) => t });
    };
    map.on('moveend', spin);
    map.once('idle', spin);

    // airport pulse animation
    let raf = 0;
    const pulse = (t: number) => {
      if (map.getLayer('airports-pulse')) {
        const phase = (t % 2200) / 2200;
        map.setPaintProperty('airports-pulse', 'circle-radius', 5 + phase * 16);
        map.setPaintProperty('airports-pulse', 'circle-opacity', 0.45 * (1 - phase));
      }
      raf = requestAnimationFrame(pulse);
    };
    raf = requestAnimationFrame(pulse);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', pad);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ---- data: routes + airports (with replay slicing) ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    let shown = flights;
    let head: Feature[] = [];
    let partial: Feature[] = [];
    if (replay) {
      shown = flights.slice(0, replay.index);
      const current = flights[replay.index];
      if (current && replay.progress > 0) {
        const n = Math.max(2, Math.ceil(current.path.length * replay.progress));
        const path = current.path.slice(0, n);
        partial = [routeFeature(current, path)];
        head = [{ type: 'Feature', geometry: { type: 'Point', coordinates: [wrapLon(path[path.length - 1][0]), path[path.length - 1][1]] }, properties: {} }];
      }
    }
    (map.getSource('routes') as GeoJSONSource).setData(collection([...shown.map((f) => routeFeature(f)), ...partial]));
    (map.getSource('head') as GeoJSONSource).setData(collection(head));

    // airports light up as the replay reaches them
    const visits = new Map<string, number>();
    const bump = (c: string) => visits.set(c, (visits.get(c) || 0) + 1);
    shown.forEach((f) => (bump(f.origin), bump(f.destination)));
    if (replay && flights[replay.index]) bump(flights[replay.index].origin);
    const points: Feature[] = [...visits.entries()]
      .filter(([code]) => airports[code])
      .map(([code, count]) => {
        const a = airports[code];
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
          properties: { iata: code, city: a.city, visits: count, selected: code === selectedAirport ? 1 : 0 },
        };
      });
    (map.getSource('airports') as GeoJSONSource).setData(collection(points));
  }, [flights, airports, replay, ready, selectedAirport]);

  // ---- once the log has loaded, turn the globe to face it (unless someone already moved it) ----
  const homeKey = props.home.join(',');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !spinning.current) return;
    const [lon, lat] = homeKey.split(',').map(Number);
    map.easeTo({ ...homeView([lon, lat]), padding: globePadding(), duration: 1200 });
  }, [homeKey, ready]);

  // ---- closing a flight or airport card: go back out to the usual globe view ----
  // (selecting zooms in a long way; without this you had to pinch or scroll all the way back out by hand)
  const hadSelection = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const selected = !!selectedFlight || !!selectedAirport;
    if (hadSelection.current && !selected && !replay) {
      const c = map.getCenter();
      map.easeTo({ ...homeView([c.lng, c.lat]), padding: globePadding(), pitch: 0, bearing: 0, duration: 1100, essential: true });
    }
    hadSelection.current = selected;
  }, [selectedFlight, selectedAirport, replay, ready]);

  // ---- selection highlight + camera ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('selected') as GeoJSONSource).setData(collection(selectedFlight ? [routeFeature(selectedFlight)] : []));
    if (selectedFlight) {
      spinning.current = false;
      const [mLon, mLat] = selectedFlight.path[Math.floor(selectedFlight.path.length / 2)];
      map.flyTo({ center: [wrapLon(mLon), mLat], zoom: zoomForDistance(selectedFlight.distance), pitch: 25, bearing: 0, duration: 2200, essential: true });
    }
  }, [selectedFlight, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !selectedAirport || !airports[selectedAirport]) return;
    spinning.current = false;
    const a = airports[selectedAirport];
    map.flyTo({ center: [a.lon, a.lat], zoom: terrain ? 11 : 7, pitch: terrain ? 65 : 35, duration: 2600, essential: true });
  }, [selectedAirport, airports, ready, terrain]);

  // follow the plane while replaying
  const replayLeg = replay ? flights[replay.index] : undefined;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !replayLeg) return;
    spinning.current = false;
    const [mLon, mLat] = replayLeg.path[Math.floor(replayLeg.path.length / 2)];
    map.easeTo({ center: [wrapLon(mLon), mLat], zoom: Math.min(zoomForDistance(replayLeg.distance), 4), pitch: 0, bearing: 0, duration: 900 });
  }, [replayLeg, ready]);

  // ---- theme + terrain toggles ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    themeRef.current = theme;
    applyTheme(map, theme, outlinesOnly.current);
    try {
      localStorage.setItem('globe-theme', theme);
    } catch {
      /* storage unavailable (private mode) – the choice just isn't remembered */
    }
  }, [theme, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (terrain) {
      map.setTerrain({ source: 'terrain', exaggeration: 1.4 });
      map.setLayoutProperty('hillshade', 'visibility', 'visible');
      if (map.getPitch() < 30) map.easeTo({ pitch: 55, duration: 1200 });
    } else {
      map.setTerrain(null);
      map.setLayoutProperty('hillshade', 'visibility', 'none');
    }
  }, [terrain, ready]);

  function resetView() {
    props.onClearSelection();
    mapRef.current?.flyTo({ ...homeView(props.home), padding: globePadding(), pitch: 0, bearing: 0, duration: 2000 });
  }

  return (
    <div className="globe">
      <div className="globe-stars" aria-hidden="true" />
      <div ref={container} className="globe-canvas" />
      <div className="globe-controls" role="toolbar" aria-label="Map options">
        <div className="segmented" role="radiogroup" aria-label="Map style">
          {THEMES.map((t) => (
            <button key={t.key} role="radio" aria-checked={theme === t.key} className={theme === t.key ? 'on' : ''} onClick={() => setTheme(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        <button className={`chip ${terrain ? 'on' : ''}`} onClick={() => setTerrain(!terrain)} aria-pressed={terrain}>
          ⛰ <span className="long">3D </span>Terrain
        </button>
        <button className="chip" onClick={resetView}>⟲ Reset</button>
      </div>
    </div>
  );
}
