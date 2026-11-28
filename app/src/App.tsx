import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GlobeMap from './components/GlobeMap';
import StatsPanel from './components/StatsPanel';
import FlightList from './components/FlightList';
import { AirportPanel, FlightPanel } from './components/DetailPanel';
import ImportDialog from './components/ImportDialog';
import InstallHint from './components/InstallHint';
import { buildFlights, loadBaseLogbook, rowKey } from './logbook/data';
import { EMPTY, loadImported, saveImported, type ImportedData } from './logbook/storage';
import { computeStats, flightsPerYear, formatDate } from './logbook/stats';
import type { AirportMap, CsvRow } from './logbook/types';
import './App.scss';

type Selection = { kind: 'flight'; id: string } | { kind: 'airport'; iata: string } | null;

export default function App() {
  const [base, setBase] = useState<{ rows: CsvRow[]; airports: AirportMap } | null>(null);
  const [imported, setImported] = useState<ImportedData>(loadImported);
  const [importOpen, setImportOpen] = useState<false | 'form' | 'csv' | 'imported'>(false);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState<string | null>(null); // null = all time
  const [selection, setSelection] = useState<Selection>(null);
  const [replay, setReplay] = useState<{ index: number; progress: number } | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    loadBaseLogbook()
      .then(setBase)
      .catch((e: Error) => setError(e.message));
  }, []);

  const airports = useMemo<AirportMap>(() => ({ ...imported.airports, ...base?.airports }), [base, imported.airports]);
  // published flights minus the ones deleted on this device
  const deletedKeys = useMemo(() => new Set(imported.deleted), [imported.deleted]);
  const baseRows = useMemo(() => (base?.rows ?? []).filter((r) => !deletedKeys.has(rowKey(r))), [base, deletedKeys]);
  const deletedRows = useMemo(() => (base?.rows ?? []).filter((r) => deletedKeys.has(rowKey(r))), [base, deletedKeys]);
  const flights = useMemo(
    () => (base ? buildFlights(baseRows, imported.rows, airports) : []),
    [base, baseRows, imported.rows, airports],
  );
  const allRows = useMemo(
    () => [...baseRows, ...imported.rows].sort((a, b) => a.DATE.localeCompare(b.DATE)),
    [baseRows, imported.rows],
  );
  const existingKeys = useMemo(() => new Set(allRows.map(rowKey)), [allRows]);
  const home = useMemo(() => centreOf(Object.values(airports).filter((a) => flights.some((f) => f.origin === a.iata || f.destination === a.iata))), [airports, flights]);

  // ---- flights added in this browser ----
  function updateImported(next: ImportedData): boolean {
    setImported(next);
    setSelection(null); // ids of added flights shift when the list changes
    return saveImported(next);
  }
  const addFlights = (rows: CsvRow[], used: AirportMap) => {
    // re-adding a published flight that was deleted here just restores it
    const restored = new Set(rows.map(rowKey).filter((k) => deletedKeys.has(k)));
    return updateImported({
      rows: [...imported.rows, ...rows.filter((r) => !restored.has(rowKey(r)))],
      airports: { ...imported.airports, ...used },
      deleted: imported.deleted.filter((k) => !restored.has(k)),
    });
  };
  /** Added flights are dropped; published flights are remembered as deleted (hidden on this device). */
  const deleteFlight = (key: string) =>
    imported.rows.some((r) => rowKey(r) === key)
      ? updateImported({ ...imported, rows: imported.rows.filter((r) => rowKey(r) !== key) })
      : updateImported({ ...imported, deleted: [...new Set([...imported.deleted, key])] });
  const restoreFlight = (key: string) => updateImported({ ...imported, deleted: imported.deleted.filter((k) => k !== key) });
  /** Empty logbook: deletes every published flight and every added one. */
  const deleteAll = () => updateImported({ rows: [], airports: {}, deleted: (base?.rows ?? []).map(rowKey) });
  /** Back to the published logbook. */
  const undoAll = () => updateImported(EMPTY);

  const years = useMemo(() => [...new Set(flights.map((f) => f.year))].reverse(), [flights]);
  const shown = useMemo(() => (year ? flights.filter((f) => f.year === year) : flights), [flights, year]);
  // flights that haven't happened yet are listed but don't count
  const flownShown = useMemo(() => shown.filter((f) => !f.upcoming), [shown]);
  const flown = useMemo(() => flights.filter((f) => !f.upcoming), [flights]);
  const upcomingCount = flights.length - flown.length;
  const stats = useMemo(() => computeStats(flownShown, airports), [flownShown, airports]);
  const perYear = useMemo(() => flightsPerYear(flown), [flown]);

  const selectedFlight = selection?.kind === 'flight' ? flights.find((f) => f.id === selection.id) ?? null : null;
  const selectedAirport = selection?.kind === 'airport' ? selection.iata : null;

  const scrollToGlobe = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const selectFlight = useCallback((id: string) => {
    setPlaying(false);
    setReplay(null);
    setSelection({ kind: 'flight', id });
    scrollToGlobe();
  }, []);
  const selectAirport = useCallback((iata: string) => {
    setPlaying(false);
    setReplay(null);
    setSelection({ kind: 'airport', iata });
    scrollToGlobe();
  }, []);
  const clearSelection = useCallback(() => setSelection(null), []);

  function chooseYear(y: string | null) {
    setYear(y);
    setPlaying(false);
    setReplay(null);
    if (selectedFlight && y && selectedFlight.year !== y) setSelection(null);
  }

  // ---- replay animation ----
  const replayRef = useRef(replay);
  replayRef.current = replay;
  useEffect(() => {
    if (!playing || !flownShown.length) return;
    // whole log takes ~30s; each leg 0.3–1.6s
    const legMs = Math.max(300, Math.min(1600, 30000 / flownShown.length));
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const r = replayRef.current ?? { index: 0, progress: 0 };
      let { index, progress } = r;
      progress += dt / legMs;
      if (progress >= 1) {
        index += 1;
        progress = 0;
      }
      if (index >= flownShown.length) {
        setPlaying(false);
        setReplay(null);
        return;
      }
      setReplay({ index, progress });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, flownShown]);

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    setSelection(null);
    if (!replay) setReplay({ index: 0, progress: 0 });
    setPlaying(true);
    scrollToGlobe();
  }

  function scrub(index: number) {
    setPlaying(false);
    setSelection(null);
    setReplay({ index, progress: 1 });
  }

  function stepFlight(delta: number) {
    if (!selectedFlight) return;
    const i = shown.findIndex((f) => f.id === selectedFlight.id);
    const next = shown[i + delta];
    if (next) setSelection({ kind: 'flight', id: next.id });
  }

  // keyboard: Esc closes the card, ←/→ step through flights
  const stepRef = useRef(stepFlight);
  stepRef.current = stepFlight;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
      if (typing) return;
      if (e.key === 'Escape') setSelection(null);
      if (e.key === 'ArrowLeft') stepRef.current(-1);
      if (e.key === 'ArrowRight') stepRef.current(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const replayLeg = replay ? flownShown[Math.min(replay.index, flownShown.length - 1)] : null;

  return (
    <>
      <GlobeMap
        flights={replay ? flownShown : shown}
        airports={airports}
        selectedFlight={selectedFlight}
        selectedAirport={selectedAirport}
        replay={replay}
        onSelectFlight={selectFlight}
        onSelectAirport={selectAirport}
        onClearSelection={clearSelection}
        home={home}
      />

      <header className="brand">
        <span className="radar" aria-hidden="true" />
        <div>
          <h1>My Flight Log</h1>
          <p>
            {flown.length
              ? `${flown.length} flights · ${flown[0].year}–${flown[flown.length - 1].year}${upcomingCount ? ` · ${upcomingCount} upcoming` : ''}`
              : error ? 'Offline' : base ? 'No flights logged yet' : 'Acquiring signal…'}
          </p>
        </div>
      </header>

      {selectedFlight && (
        <FlightPanel
          flight={selectedFlight}
          airports={airports}
          position={{ index: shown.findIndex((f) => f.id === selectedFlight.id), total: shown.length }}
          onPrev={() => stepFlight(-1)}
          onNext={() => stepFlight(1)}
          onClose={clearSelection}
          onSelectAirport={selectAirport}
          onDelete={() => deleteFlight(selectedFlight.key)}
        />
      )}
      {selectedAirport && (
        <AirportPanel
          iata={selectedAirport}
          airports={airports}
          flights={shown}
          onClose={clearSelection}
          onSelectAirport={selectAirport}
          onSelectFlight={selectFlight}
        />
      )}

      <main className="sheet">
        <div className="handle" aria-hidden="true" />
        <InstallHint />

        <nav className="timeline" aria-label="Filter and replay">
          <div className="years" role="tablist">
            <button role="tab" aria-selected={year === null} className={year === null ? 'on' : ''} onClick={() => chooseYear(null)}>
              All time
            </button>
            {years.map((y) => (
              <button key={y} role="tab" aria-selected={year === y} className={year === y ? 'on' : ''} onClick={() => chooseYear(y)}>
                {y}
              </button>
            ))}
          </div>

          <div className="replay">
            <button className={`play ${playing ? 'on' : ''}`} onClick={togglePlay} disabled={!flownShown.length}>
              {playing ? '❚❚ Pause' : replay ? '▶ Resume' : '▶ Replay'}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0, flownShown.length - 1)}
              value={replay ? Math.min(replay.index, flownShown.length - 1) : Math.max(0, flownShown.length - 1)}
              onChange={(e) => scrub(Number(e.target.value))}
              aria-label="Replay position"
              disabled={!flownShown.length}
            />
            <span className="readout">
              {replayLeg ? (
                <>
                  <b>{formatDate(replayLeg.date)}</b> {replayLeg.code} {replayLeg.origin}→{replayLeg.destination}
                </>
              ) : (
                'Watch every flight, in order'
              )}
            </span>
            {replay && (
              <button className="stop" onClick={() => (setPlaying(false), setReplay(null))} aria-label="Stop replay">
                ✕
              </button>
            )}
          </div>
        </nav>

        {error ? (
          <div className="error" role="alert">
            <b>Couldn't load the logbook.</b> {error}
          </div>
        ) : !base ? (
          <div className="loading">
            <span className="radar" aria-hidden="true" /> Loading flights…
          </div>
        ) : (
          <>
            <StatsPanel
              stats={stats}
              perYear={perYear}
              activeYear={year}
              airports={airports}
              onSelectYear={(y) => chooseYear(y === year ? null : y)}
              onSelectAirport={selectAirport}
              onSelectFlight={selectFlight}
            />
            <FlightList
              flights={shown}
              airports={airports}
              selectedId={selectedFlight?.id ?? null}
              onSelect={selectFlight}
              changeCount={imported.rows.length + imported.deleted.length}
              onAddFlights={(tab) => setImportOpen(tab)}
            />
          </>
        )}

        <footer className="credits">
          Map data © OpenStreetMap contributors via OpenFreeMap · Imagery © Esri · Outlines: Natural Earth · Airports: OpenFlights ·
          Terrain © Mapzen · Built with MapLibre
        </footer>
      </main>

      <ImportDialog
        open={!!importOpen}
        initialTab={importOpen || 'form'}
        existingKeys={existingKeys}
        imported={imported.rows}
        deleted={deletedRows}
        allRows={allRows}
        onClose={() => setImportOpen(false)}
        onAdd={addFlights}
        onRemove={deleteFlight}
        onRestore={restoreFlight}
        onDeleteAll={deleteAll}
        onUndoAll={undoAll}
      />
    </>
  );
}

/** Geographic middle of a set of airports (averaged on the sphere, so it works across the date line). */
function centreOf(points: { lat: number; lon: number }[]): [number, number] {
  if (!points.length) return [-35, 32];
  let x = 0, y = 0, z = 0;
  for (const { lat, lon } of points) {
    const φ = (lat * Math.PI) / 180, λ = (lon * Math.PI) / 180;
    x += Math.cos(φ) * Math.cos(λ);
    y += Math.cos(φ) * Math.sin(λ);
    z += Math.sin(φ);
  }
  const lon = (Math.atan2(y, x) * 180) / Math.PI;
  const lat = (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI;
  // keep the globe tilted towards the northern hemisphere where most routes are drawn
  return [Math.round(lon * 10) / 10, Math.round(Math.min(Math.max(lat, -20), 45) * 10) / 10];
}
