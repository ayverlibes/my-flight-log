import type { AirportMap, Flight } from '../logbook/types';
import { airportDetail, flightStatus, formatDate, formatDuration, nf, SEAT_CLASSES } from '../logbook/stats';
import AirlineLogo from './AirlineLogo';
import { aircraftName, airlineName } from '../logbook/names';
import './DetailPanel.scss';

interface FlightPanelProps {
  flight: Flight;
  airports: AirportMap;
  position: { index: number; total: number };
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onSelectAirport: (iata: string) => void;
  onDelete: () => void;
}

const seatSide: Record<string, string> = { W: 'Window', M: 'Middle', A: 'Aisle' };

export function FlightPanel({ flight: f, airports, position, onPrev, onNext, onClose, onSelectAirport, onDelete }: FlightPanelProps) {
  const from = airports[f.origin];
  const to = airports[f.destination];
  const status = flightStatus(f);
  const seatClass = SEAT_CLASSES.find((s) => s.key === f.seatClass)?.label ?? f.seatClass;

  return (
    <aside className="detail" aria-label={`Flight ${f.code}`}>
      <header>
        <AirlineLogo className="logo" code={f.airline} />
        <div>
          <h2>{f.code}</h2>
          <p>{airlineName(f.airline)} · {formatDate(f.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</p>
        </div>
        <button className="close" onClick={onClose} aria-label="Close">✕</button>
      </header>

      <div className="route">
        <button onClick={() => onSelectAirport(f.origin)}>
          <b>{f.origin}</b>
          <span>{from?.city}</span>
          <time>{f.depart}</time>
        </button>
        <div className="arc" aria-hidden="true">
          <span className="plane">✈</span>
          <span className="dur">{formatDuration(f.durationMinutes)}</span>
        </div>
        <button onClick={() => onSelectAirport(f.destination)}>
          <b>{f.destination}</b>
          <span>{to?.city}</span>
          <time>{f.arrive}</time>
        </button>
      </div>

      <dl className="facts-grid">
        <div><dt>Status</dt><dd className={`status ${status.tone}`}><i aria-hidden="true">{status.icon}</i> {status.label}</dd></div>
        <div><dt>Distance</dt><dd>{nf.format(f.distance)} mi</dd></div>
        <div>
          <dt>Aircraft</dt>
          <dd>
            {f.type ? aircraftName(f.type) : '—'}
            {f.tail && (
              <> · <a href={`https://www.flightradar24.com/data/aircraft/${f.tail}`} target="_blank" rel="noreferrer">{f.tail}</a></>
            )}
          </dd>
        </div>
        <div>
          <dt>Seat</dt>
          <dd>
            {f.seat || '—'} <span className={`badge seat-${f.seatClass.replace('+', 'plus')}`}>{seatClass}</span>
            {f.seatPosition && <span className="muted"> · {seatSide[f.seatPosition] ?? f.seatPosition}</span>}
          </dd>
        </div>
      </dl>

      <p className="added-note">
        {f.imported && <>Added on this device · </>}
        <button
          onClick={() =>
            window.confirm(
              f.imported
                ? `Delete ${f.code} (${f.origin} → ${f.destination}, ${f.date})?`
                : `Delete ${f.code} (${f.origin} → ${f.destination}, ${f.date}) from your logbook on this device?\n\n` +
                    'You can restore it under Add flights → Changes. To remove it for everyone, download the logbook there and publish it.',
            ) && onDelete()
          }
        >
          Delete flight
        </button>
      </p>

      <footer>
        <button onClick={onPrev} disabled={position.index <= 0}>← Previous</button>
        <span>{position.index + 1} / {position.total}</span>
        <button onClick={onNext} disabled={position.index >= position.total - 1}>Next →</button>
      </footer>
    </aside>
  );
}

interface AirportPanelProps {
  iata: string;
  airports: AirportMap;
  flights: Flight[];
  onClose: () => void;
  onSelectAirport: (iata: string) => void;
  onSelectFlight: (id: string) => void;
}

export function AirportPanel({ iata, airports, flights, onClose, onSelectAirport, onSelectFlight }: AirportPanelProps) {
  const a = airports[iata];
  const d = airportDetail(iata, flights);
  if (!a) return null;
  const recent = [...d.flights].reverse().slice(0, 4);

  return (
    <aside className="detail" aria-label={`${a.name} airport`}>
      <header>
        <div className="iata">{a.iata}</div>
        <div>
          <h2>{a.name}</h2>
          <p>{a.city}, {a.country} · {a.continent}</p>
        </div>
        <button className="close" onClick={onClose} aria-label="Close">✕</button>
      </header>

      <dl className="facts-grid">
        <div><dt>Visits</dt><dd className="big">{d.visits}</dd></div>
        <div><dt>Routes</dt><dd className="big">{d.routes.length}</dd></div>
        <div><dt>First visit</dt><dd>{d.firstVisit ? formatDate(d.firstVisit) : '—'}</dd></div>
        <div><dt>Last visit</dt><dd>{d.lastVisit ? formatDate(d.lastVisit) : '—'}</dd></div>
      </dl>

      {d.routes.length > 0 && (
        <>
          <h3>Connections</h3>
          <ul className="pills">
            {d.routes.map((r) => (
              <li key={r.key}>
                <button onClick={() => onSelectAirport(r.key)} title={airports[r.key]?.city}>
                  {r.key} <small>×{r.count}</small>
                </button>
              </li>
            ))}
          </ul>
          <h3>Recent flights</h3>
          <ul className="mini-list">
            {recent.map((f) => (
              <li key={f.id}>
                <button onClick={() => onSelectFlight(f.id)}>
                  <span>{f.origin} → {f.destination}</span>
                  <span className="muted">{f.code} · {formatDate(f.date)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
