import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { AirportMap, Flight } from '../logbook/types';
import './GlobeMap.scss';

export type Basemap = 'earth' | 'night';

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
}

const COLORS = {
  route: '#5eead4',
  routeGlow: '#22d3ee',
  selected: '#fbbf24',
  airport: '#e0f2fe',
  pulse: '#38bdf8',
};

const HOME_VIEW = { center: [-35, 32] as [number, number], zoom: window.innerWidth < 768 ? 0.9 : 1.6 };

const STYLE: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  sky: {
    'sky-color': '#0b1a3d',
    'horizon-color': '#4a90e2',
    'fog-color': '#0b1226',
    'sky-horizon-blend': 0.6,
    'horizon-fog-blend': 0.4,
    'fog-ground-blend': 0.8,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 8, 0],
  },
  sources: {
    satellite: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    },
    places: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
    night: {
      type: 'raster',
      tiles: ['a', 'b', 'c', 'd'].map((s) => `https://${s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png`),
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors © CARTO',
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
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#050914' } },
    { id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-brightness-max': 0.85, 'raster-saturation': 0.1 } },
    { id: 'places', type: 'raster', source: 'places', paint: { 'raster-opacity': 0.75 } },
    { id: 'night', type: 'raster', source: 'night', layout: { visibility: 'none' } },
  ],
};

type Feature = GeoJSON.Feature<GeoJSON.Geometry, Record<string, string | number>>;
const collection = (features: Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

function routeFeature(f: Flight, path = f.path): Feature {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: path },
    properties: { id: f.id, label: `${f.code} · ${f.origin} → ${f.destination} · ${f.date}` },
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
  const [basemap, setBasemap] = useState<Basemap>('earth');
  const [terrain, setTerrain] = useState(false);
  const spinning = useRef(true);
  // keep the latest callbacks for map event handlers registered once
  const handlers = useRef(props);
  handlers.current = props;

  // ---- create the map once ----
  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: STYLE,
      center: HOME_VIEW.center,
      zoom: HOME_VIEW.zoom,
      maxPitch: 75,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // keep the globe centred in the part of the screen the bottom sheet doesn't cover
    const pad = () => map.setPadding({ top: 0, left: 0, right: 0, bottom: Math.round(window.innerHeight * 0.28) });
    pad();
    window.addEventListener('resize', pad);
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'map-tooltip', offset: 12 });

    map.on('load', () => {
      map.addSource('routes', { type: 'geojson', data: collection([]), lineMetrics: true });
      map.addSource('selected', { type: 'geojson', data: collection([]), lineMetrics: true });
      map.addSource('airports', { type: 'geojson', data: collection([]) });
      map.addSource('head', { type: 'geojson', data: collection([]) });

      const line = { 'line-join': 'round', 'line-cap': 'round' } as const;
      map.addLayer({ id: 'routes-glow', type: 'line', source: 'routes', layout: line,
        paint: { 'line-color': COLORS.routeGlow, 'line-width': 7, 'line-blur': 6, 'line-opacity': 0.35 } });
      map.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: line,
        paint: { 'line-color': COLORS.route, 'line-width': 1.6, 'line-opacity': 0.9 } });
      map.addLayer({ id: 'routes-hit', type: 'line', source: 'routes', layout: line,
        paint: { 'line-color': '#000', 'line-width': 14, 'line-opacity': 0 } });
      map.addLayer({ id: 'selected-glow', type: 'line', source: 'selected', layout: line,
        paint: { 'line-color': COLORS.selected, 'line-width': 12, 'line-blur': 8, 'line-opacity': 0.55 } });
      map.addLayer({ id: 'selected', type: 'line', source: 'selected', layout: line,
        paint: {
          'line-width': 3,
          'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, '#fde68a', 1, COLORS.selected],
        } });
      map.addLayer({ id: 'airports-pulse', type: 'circle', source: 'airports',
        paint: { 'circle-color': COLORS.pulse, 'circle-radius': 6, 'circle-opacity': 0.4, 'circle-pitch-alignment': 'map' } });
      map.addLayer({ id: 'airports', type: 'circle', source: 'airports',
        paint: {
          'circle-color': ['case', ['==', ['get', 'selected'], 1], COLORS.selected, COLORS.airport],
          'circle-radius': ['interpolate', ['linear'], ['get', 'visits'], 1, 3.5, 30, 7],
          'circle-stroke-color': '#0b1226',
          'circle-stroke-width': 2,
        } });
      map.addLayer({ id: 'head-glow', type: 'circle', source: 'head',
        paint: { 'circle-color': '#fff', 'circle-radius': 14, 'circle-blur': 1, 'circle-opacity': 0.8 } });
      map.addLayer({ id: 'head', type: 'circle', source: 'head',
        paint: { 'circle-color': '#fff', 'circle-radius': 4 } });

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
        head = [{ type: 'Feature', geometry: { type: 'Point', coordinates: path[path.length - 1] }, properties: {} }];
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

  // ---- selection highlight + camera ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('selected') as GeoJSONSource).setData(collection(selectedFlight ? [routeFeature(selectedFlight)] : []));
    if (selectedFlight) {
      spinning.current = false;
      const mid = selectedFlight.path[Math.floor(selectedFlight.path.length / 2)];
      map.flyTo({ center: mid, zoom: zoomForDistance(selectedFlight.distance), pitch: 25, bearing: 0, duration: 2200, essential: true });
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
    const mid = replayLeg.path[Math.floor(replayLeg.path.length / 2)];
    map.easeTo({ center: mid, zoom: Math.min(zoomForDistance(replayLeg.distance), 4), pitch: 0, bearing: 0, duration: 900 });
  }, [replayLeg, ready]);

  // ---- basemap + terrain toggles ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const earth = basemap === 'earth' ? 'visible' : 'none';
    map.setLayoutProperty('satellite', 'visibility', earth);
    map.setLayoutProperty('places', 'visibility', earth);
    map.setLayoutProperty('night', 'visibility', basemap === 'night' ? 'visible' : 'none');
  }, [basemap, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (terrain) {
      map.setTerrain({ source: 'terrain', exaggeration: 1.4 });
      if (map.getPitch() < 30) map.easeTo({ pitch: 55, duration: 1200 });
    } else {
      map.setTerrain(null);
    }
  }, [terrain, ready]);

  function resetView() {
    props.onClearSelection();
    mapRef.current?.flyTo({ ...HOME_VIEW, pitch: 0, bearing: 0, duration: 2000 });
  }

  return (
    <div className="globe">
      <div className="globe-stars" aria-hidden="true" />
      <div ref={container} className="globe-canvas" />
      <div className="globe-controls" role="toolbar" aria-label="Map options">
        <div className="segmented">
          <button className={basemap === 'earth' ? 'on' : ''} onClick={() => setBasemap('earth')}>Earth</button>
          <button className={basemap === 'night' ? 'on' : ''} onClick={() => setBasemap('night')}>Night</button>
        </div>
        <button className={`chip ${terrain ? 'on' : ''}`} onClick={() => setTerrain(!terrain)} aria-pressed={terrain}>
          ⛰ 3D terrain
        </button>
        <button className="chip" onClick={resetView}>⟲ Reset</button>
      </div>
    </div>
  );
}
