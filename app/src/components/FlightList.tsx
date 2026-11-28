import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { AirportMap, Flight } from '../logbook/types';
import { flightStatus, formatDate, formatDuration, formatMinutes, nf, SEAT_CLASSES } from '../logbook/stats';
import AirlineLogo from './AirlineLogo';
import { aircraftName } from '../logbook/names';
import './FlightList.scss';

type SortKey = 'code' | 'route' | 'date' | 'departMinutes' | 'arriveMinutes' | 'durationMinutes' | 'delayMinutes' | 'distance' | 'tail' | 'type' | 'seat';

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'code', label: 'Flight' },
  { key: 'route', label: 'Route' },
  { key: 'date', label: 'Date' },
  { key: 'departMinutes', label: 'Depart' },
  { key: 'arriveMinutes', label: 'Arrive' },
  { key: 'durationMinutes', label: 'Duration' },
  { key: 'delayMinutes', label: 'Delay' },
  { key: 'distance', label: 'Distance' },
  { key: 'tail', label: 'Tail' },
  { key: 'type', label: 'Aircraft' },
  { key: 'seat', label: 'Seat' },
];

function sortValue(f: Flight, key: SortKey): string | number {
  if (key === 'route') return `${f.origin}${f.destination}`;
  if (key === 'seat') return SEAT_CLASSES.findIndex((s) => s.key === f.seatClass) * 1000 + (parseInt(f.seat) || 0);
  if (key === 'delayMinutes') return f.delayMinutes ?? -1e6; // unlogged delays sort as least delayed
  return f[key];
}

function useIsMobile() {
  const query = '(max-width: 820px)';
  const [mobile, setMobile] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

interface FlightListProps {
  flights: Flight[];
  airports: AirportMap;
  selectedId: string | null;
  onSelect: (id: string) => void;
  changeCount: number;
  onAddFlights: (tab: 'form' | 'csv' | 'imported') => void;
}

export default function FlightList({ flights, airports, selectedId, onSelect, changeCount, onAddFlights }: FlightListProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const mobile = useIsMobile();

  const rows = useMemo(() => {
    const terms = deferredQuery.split(/\s+/).filter(Boolean);
    const filtered = terms.length ? flights.filter((f) => terms.every((t) => f.search.includes(t))) : flights;
    // copy before sorting; index tiebreak keeps the chronological order stable
    return filtered
      .map((f, i) => ({ f, i }))
      .sort((a, b) => {
        const va = sortValue(a.f, sort.key);
        const vb = sortValue(b.f, sort.key);
        const cmp = va < vb ? -1 : va > vb ? 1 : 0;
        return (cmp || a.i - b.i) * sort.dir;
      })
      .map(({ f }) => f);
  }, [flights, deferredQuery, sort]);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'date' ? -1 : 1 }));
  }

  return (
    <section className="flight-list" aria-label="Flight log">
      <div className="list-toolbar">
        <h2>Logbook</h2>
        <label className="search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            placeholder="Search flights, airlines, airports, cities, aircraft…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <span className="count">
          {rows.length === flights.length ? `${rows.length} flights` : `${rows.length} of ${flights.length}`}
        </span>
        <div className="list-actions">
          <button className="ghost" onClick={() => onAddFlights('imported')} title="Flights added or deleted on this device">
            {changeCount > 0 ? `${changeCount} change${changeCount === 1 ? '' : 's'}` : 'Manage'}
          </button>
          <button className="ghost" onClick={() => onAddFlights('csv')}>⤒ Upload CSV</button>
          <button className="add" onClick={() => onAddFlights('form')}>＋ Add flight</button>
        </div>
        {mobile && (
          <select
            className="sort-select"
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(':');
              setSort({ key: key as SortKey, dir: Number(dir) as 1 | -1 });
            }}
            aria-label="Sort by"
          >
            <option value="date:-1">Newest first</option>
            <option value="date:1">Oldest first</option>
            <option value="distance:-1">Longest first</option>
            <option value="delayMinutes:-1">Most delayed</option>
          </select>
        )}
      </div>

      {flights.length === 0 ? (
        <div className="empty-log">
          <p>Your logbook is empty.</p>
          <button className="add" onClick={() => onAddFlights('form')}>＋ Add a flight</button>
          <button className="ghost" onClick={() => onAddFlights('csv')}>⤒ Upload a CSV</button>
        </div>
      ) : rows.length === 0 ? (
        <p className="empty">No flights match “{query}”.</p>
      ) : mobile ? (
        <ul className="cards">
          {rows.map((f) => {
            const status = flightStatus(f);
            return (
              <li key={f.id}>
                <button className={`flight-card ${f.id === selectedId ? 'selected' : ''}`} onClick={() => onSelect(f.id)}>
                  <div className="top">
                    <AirlineLogo code={f.airline} />
                    <b>{f.code}</b>
                    <span className="date">{formatDate(f.date)}</span>
                  </div>
                  <div className="mid">
                    <div><b>{f.origin}</b><span>{airports[f.origin]?.city}</span></div>
                    <div className="line"><span>{formatDuration(f.durationMinutes)}</span></div>
                    <div className="right"><b>{f.destination}</b><span>{airports[f.destination]?.city}</span></div>
                  </div>
                  <div className="bottom">
                    <span className={`status ${status.tone}`}><i aria-hidden="true">{status.icon}</i> {status.label}</span>
                    <span>{nf.format(f.distance)} mi</span>
                    <span>{f.type}</span>
                    <span className={`badge seat-${f.seatClass.replace('+', 'plus')}`}>{f.seat || f.seatClass}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                    <button onClick={() => toggleSort(c.key)}>
                      {c.label}
                      <span className="arrow">{sort.key === c.key ? (sort.dir === 1 ? '↑' : '↓') : ''}</span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => {
                const status = flightStatus(f);
                return (
                  <tr
                    key={f.id}
                    className={f.id === selectedId ? 'selected' : ''}
                    onClick={() => onSelect(f.id)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && onSelect(f.id)}
                    title="Show on the globe"
                  >
                    <td className="flight">
                      <AirlineLogo code={f.airline} />
                      {f.code}
                      {f.imported && <span className="tag" title="Added in this browser">added</span>}
                      {f.upcoming && <span className="tag upcoming" title="Hasn't flown yet; not counted in the stats">upcoming</span>}
                    </td>
                    <td className="mono">{f.origin} <span className="sep">→</span> {f.destination}</td>
                    <td>{formatDate(f.date)}</td>
                    <td className="mono">{f.depart}</td>
                    <td className="mono">{f.arrive}</td>
                    <td className="mono">{formatDuration(f.durationMinutes)}</td>
                    <td className={`status ${status.tone}`}>
                      <i aria-hidden="true">{status.icon}</i> {f.upcoming ? 'Upcoming' : f.delayMinutes === null ? '—' : f.delayMinutes > 0 ? `+${formatMinutes(f.delayMinutes)}` : f.delayMinutes < 0 ? `−${formatMinutes(-f.delayMinutes)}` : '0m'}
                    </td>
                    <td className="mono">{nf.format(f.distance)} mi</td>
                    <td className="mono">
                      {f.tail ? (
                        <a
                          href={`https://www.flightradar24.com/data/aircraft/${f.tail}`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {f.tail}
                        </a>
                      ) : '—'}
                    </td>
                    <td title={aircraftName(f.type)}>{f.type || '—'}</td>
                    <td>
                      <span className="seat">
                        <span className="mono">{f.seat || '—'}</span>
                        <span className={`badge seat-${f.seatClass.replace('+', 'plus')}`}>{f.seatClass}</span>
                        {f.seatPosition && <img className="seat-pos" src={`seats/${f.seatPosition}.svg`} alt={f.seatPosition} />}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
