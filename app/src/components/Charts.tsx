import { useState } from 'react';
import type { Ranked } from '../logbook/stats';
import { SEAT_CLASSES } from '../logbook/stats';
import './Charts.scss';

/* ---------- Flights per year: single-series column chart ---------- */

interface YearChartProps {
  data: Ranked[];
  activeYear: string | null; // null = all time
  onSelectYear: (year: string) => void;
}

export function YearChart({ data, activeYear, onSelectYear }: YearChartProps) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  const peak = data.reduce((a, b) => (b.count > a.count ? b : a), data[0]);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];

  return (
    <figure className="year-chart">
      <div className="plot">
        <div className="grid" aria-hidden="true">
          {ticks.map((t) => (
            <div key={t} className="gridline" style={{ bottom: `${(t / top) * 100}%` }}>
              <span>{t}</span>
            </div>
          ))}
        </div>
        <div className="columns">
          {data.map((d) => {
            const dim = activeYear !== null && activeYear !== d.key;
            return (
              <button
                key={d.key}
                className={`col ${dim ? 'dim' : ''}`}
                onMouseEnter={() => setHover(d.key)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(d.key)}
                onBlur={() => setHover(null)}
                onClick={() => d.count && onSelectYear(d.key)}
                aria-label={`${d.key}: ${d.count} flights`}
              >
                <span className="bar" style={{ height: `${(d.count / top) * 100}%` }}>
                  {(d === peak || hover === d.key) && d.count > 0 && <span className="cap">{d.count}</span>}
                </span>
                {hover === d.key && (
                  <span className="tip" role="tooltip">
                    <b>{d.key}</b> {d.count} flight{d.count === 1 ? '' : 's'}
                    {d.count > 0 && <em>Click to filter</em>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="x-axis" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.key}>{i % 2 === 0 || data.length < 10 ? `’${d.key.slice(2)}` : ''}</span>
        ))}
      </div>
    </figure>
  );
}

function niceTicks(max: number): number[] {
  const step = max <= 5 ? 1 : max <= 12 ? 2 : max <= 30 ? 5 : 10;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

/* ---------- Ranked bar list (top airports / airlines / aircraft) ---------- */

interface BarListProps {
  data: Ranked[];
  limit?: number;
  icon?: (key: string) => React.ReactNode;
  label?: (key: string) => string;
  onSelect?: (key: string) => void;
}

export function BarList({ data, limit = 5, icon, label, onSelect }: BarListProps) {
  const rows = data.slice(0, limit);
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="bar-empty">Nothing logged yet</p>;
  return (
    <ol className="bar-list">
      {rows.map((r) => {
        const content = (
          <>
            <span className="name">
              {icon?.(r.key)}
              <span>{label ? label(r.key) : r.key}</span>
            </span>
            <span className="track">
              <span className="fill" style={{ width: `${(r.count / max) * 100}%` }} />
            </span>
            <span className="value">{r.count}</span>
          </>
        );
        return (
          <li key={r.key}>
            {onSelect ? (
              <button className="row" onClick={() => onSelect(r.key)} title={`Show ${r.key} on the globe`}>
                {content}
              </button>
            ) : (
              <div className="row">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Seat classes: one stacked bar + legend ---------- */

export function SeatChart({ data }: { data: Ranked[] }) {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  const present = data.filter((d) => d.count > 0);
  return (
    <figure className="seat-chart">
      <div className="stack" role="img" aria-label={present.map((d) => `${d.key}: ${d.count}`).join(', ')}>
        {present.map((d) => (
          <span
            key={d.key}
            className={`seg seat-${cls(d.key)}`}
            style={{ flexGrow: d.count }}
            title={`${labelFor(d.key)}: ${d.count} (${Math.round((d.count / total) * 100)}%)`}
          />
        ))}
      </div>
      <ul className="legend">
        {data.map((d) => (
          <li key={d.key} className={d.count ? '' : 'none'}>
            <span className={`swatch seat-${cls(d.key)}`} />
            {labelFor(d.key)}
            <b>{d.count}</b>
            <small>{Math.round((d.count / total) * 100)}%</small>
          </li>
        ))}
      </ul>
    </figure>
  );
}

const cls = (key: string) => key.replace('+', 'plus');
const labelFor = (key: string) => SEAT_CLASSES.find((s) => s.key === key)?.label ?? key;
