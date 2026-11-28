import CountUp from './CountUp';
import AirlineLogo from './AirlineLogo';
import { BarList, SeatChart, YearChart } from './Charts';
import type { Ranked, Stats } from '../logbook/stats';
import { MOON_DISTANCE_MI, ON_TIME_THRESHOLD_MIN, formatDate, nf } from '../logbook/stats';
import { aircraftName, airlineName } from '../logbook/names';
import type { AirportMap, Flight } from '../logbook/types';
import './StatsPanel.scss';

interface StatsPanelProps {
  stats: Stats;
  perYear: Ranked[];
  activeYear: string | null;
  airports: AirportMap;
  onSelectYear: (year: string) => void;
  onSelectAirport: (iata: string) => void;
  onSelectFlight: (id: string) => void;
}

export default function StatsPanel(props: StatsPanelProps) {
  const { stats: s, perYear, activeYear, airports, onSelectYear, onSelectAirport, onSelectFlight } = props;
  const days = Math.floor(s.minutes / 1440);
  const hours = Math.floor((s.minutes % 1440) / 60);
  const delayH = Math.floor((s.delayMinutes ?? 0) / 60);
  const delayM = (s.delayMinutes ?? 0) % 60;

  return (
    <section className="stats" aria-label="Statistics">
      <dl className="tiles">
        <Tile label="Flights"><CountUp value={s.flights} /></Tile>
        <Tile label="Distance" unit="mi"><CountUp value={s.distance} /></Tile>
        <Tile label="Time aloft">
          <CountUp value={days} /><small>d</small> <CountUp value={hours} /><small>h</small>
        </Tile>
        <Tile label="Delays" hint={s.delayMinutes === null ? 'No delays logged' : undefined}>
          {s.delayMinutes === null ? (
            <span className="na">—</span>
          ) : (
            <><CountUp value={delayH} /><small>h</small> <CountUp value={delayM} /><small>m</small></>
          )}
        </Tile>
        <Tile label="Airports"><CountUp value={s.airports.length} /></Tile>
        <Tile label="Airlines"><CountUp value={s.airlines.length} /></Tile>
        <Tile label="Countries" hint={s.countries.join(', ')}><CountUp value={s.countries.length} /></Tile>
        <Tile label="Continents" hint={s.continents.join(', ')}><CountUp value={s.continents.length} /></Tile>
      </dl>

      <div className="facts">
        <Fact icon="🌍" title="Around the Earth">
          <strong><CountUp value={s.earthLaps} decimals={1} />×</strong>
          <span>the equator, end to end</span>
        </Fact>
        <Fact icon="🌙" title="To the Moon">
          <strong><CountUp value={s.moonFraction * 100} decimals={0} />%</strong>
          <span>
            {s.moonFraction >= 1
              ? `of the way there… and back ${(s.moonFraction - 1).toFixed(1)}×`
              : `of the ${nf.format(MOON_DISTANCE_MI)} mi trip`}
          </span>
          <span className="meter" aria-hidden="true">
            <span style={{ width: `${Math.min(100, s.moonFraction * 100)}%` }} />
          </span>
        </Fact>
        {s.longest && <FlightFact icon="🛫" title="Longest flight" flight={s.longest} onSelect={onSelectFlight} />}
        {s.shortest && <FlightFact icon="🛬" title="Shortest flight" flight={s.shortest} onSelect={onSelectFlight} />}
        {s.topRoute && (
          <Fact icon="🔁" title="Most-flown route">
            <strong>{s.topRoute.route}</strong>
            <span>{s.topRoute.count} flight{s.topRoute.count === 1 ? '' : 's'}</span>
          </Fact>
        )}
        <Fact icon="⏱" title="On-time rate">
          {s.onTimePct === null ? (
            <>
              <strong>—</strong>
              <span>no delays logged yet</span>
            </>
          ) : (
            <>
              <strong><CountUp value={s.onTimePct} />%</strong>
              <span>arrived ≤ {ON_TIME_THRESHOLD_MIN} min late</span>
            </>
          )}
        </Fact>
      </div>

      <div className="charts">
        <Card title="Flights per year" wide>
          <YearChart data={perYear} activeYear={activeYear} onSelectYear={onSelectYear} />
        </Card>
        <Card title="Top airports" note="Click to fly there">
          <BarList
            data={s.airports}
            label={(k) => `${k} · ${airports[k]?.city ?? ''}`}
            onSelect={onSelectAirport}
          />
        </Card>
        <Card title="Top airlines">
          <BarList
            data={s.airlines}
            label={airlineName}
            icon={(k) => <AirlineLogo code={k} />}
          />
        </Card>
        <Card title="Top aircraft">
          <BarList data={s.aircraft} label={aircraftName} />
        </Card>
        <Card title="Seat classes">
          <SeatChart data={s.seatClasses} />
        </Card>
      </div>
    </section>
  );
}

function Tile({ label, unit, hint, children }: { label: string; unit?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="tile" title={hint}>
      <dt>{label}</dt>
      <dd>
        {children}
        {unit && <small> {unit}</small>}
      </dd>
    </div>
  );
}

function Fact({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="fact">
      <span className="fact-icon" aria-hidden="true">{icon}</span>
      <div>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

function FlightFact({ icon, title, flight, onSelect }: { icon: string; title: string; flight: Flight; onSelect: (id: string) => void }) {
  return (
    <button className="fact clickable" onClick={() => onSelect(flight.id)} title="Show on the globe">
      <span className="fact-icon" aria-hidden="true">{icon}</span>
      <div>
        <h3>{title}</h3>
        <strong>{flight.origin} → {flight.destination}</strong>
        <span>{nf.format(flight.distance)} mi · {flight.code} · {formatDate(flight.date)}</span>
      </div>
    </button>
  );
}

function Card({ title, note, wide, children }: { title: string; note?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`card ${wide ? 'wide' : ''}`}>
      <header>
        <h3>{title}</h3>
        {note && <span>{note}</span>}
      </header>
      {children}
    </div>
  );
}
