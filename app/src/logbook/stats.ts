import type { AirportMap, Flight, SeatClass } from './types';

export const EARTH_CIRCUMFERENCE_MI = 24901;
export const MOON_DISTANCE_MI = 238855;
export const ON_TIME_THRESHOLD_MIN = 15;

export const SEAT_CLASSES: { key: SeatClass; label: string }[] = [
  { key: 'F', label: 'First' },
  { key: 'P', label: 'Premium' },
  { key: 'E+', label: 'Economy+' },
  { key: 'E', label: 'Economy' },
];

export interface Ranked {
  key: string;
  count: number;
}

export interface Stats {
  flights: number;
  distance: number;
  minutes: number;
  /** null when no flight has a delay logged */
  delayMinutes: number | null;
  onTimePct: number | null;
  airports: Ranked[];
  airlines: Ranked[];
  aircraft: Ranked[];
  countries: string[];
  continents: string[];
  seatClasses: Ranked[];
  earthLaps: number;
  moonFraction: number;
  longest?: Flight;
  shortest?: Flight;
  topRoute?: { route: string; count: number };
}

function rank(values: string[]): Ranked[] {
  const counts = new Map<string, number>();
  values.forEach((v) => v && counts.set(v, (counts.get(v) || 0) + 1));
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export function computeStats(flights: Flight[], airports: AirportMap): Stats {
  const distance = flights.reduce((s, f) => s + f.distance, 0);
  const codes = flights.flatMap((f) => [f.origin, f.destination]);
  const visited = [...new Set(codes)].map((c) => airports[c]).filter(Boolean);
  const byDistance = [...flights].sort((a, b) => b.distance - a.distance);
  const routes = rank(flights.map((f) => [f.origin, f.destination].sort().join(' ⇄ ')));
  const timed = flights.map((f) => f.delayMinutes).filter((d): d is number => d !== null);

  return {
    flights: flights.length,
    distance,
    minutes: flights.reduce((s, f) => s + f.durationMinutes, 0),
    delayMinutes: timed.length ? timed.reduce((s, d) => s + Math.max(0, d), 0) : null,
    onTimePct: timed.length ? (timed.filter((d) => d <= ON_TIME_THRESHOLD_MIN).length / timed.length) * 100 : null,
    airports: rank(codes),
    airlines: rank(flights.map((f) => f.airline)),
    aircraft: rank(flights.map((f) => f.type)),
    countries: [...new Set(visited.map((a) => a.country))].sort(),
    continents: [...new Set(visited.map((a) => a.continent))].sort(),
    seatClasses: SEAT_CLASSES.map(({ key }) => ({ key, count: flights.filter((f) => f.seatClass === key).length })),
    earthLaps: distance / EARTH_CIRCUMFERENCE_MI,
    moonFraction: distance / MOON_DISTANCE_MI,
    longest: byDistance[0],
    shortest: byDistance[byDistance.length - 1],
    topRoute: routes[0] && { route: routes[0].key, count: routes[0].count },
  };
}

export function flightsPerYear(flights: Flight[]): Ranked[] {
  const years = flights.map((f) => f.year);
  if (!years.length) return [];
  const first = parseInt(years[0]);
  const last = parseInt(years[years.length - 1]);
  const counts = rank(years);
  // include empty years so the timeline has no gaps
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const key = String(first + i);
    return { key, count: counts.find((c) => c.key === key)?.count || 0 };
  });
}

export interface AirportDetail {
  visits: number;
  firstVisit?: string;
  lastVisit?: string;
  routes: Ranked[]; // airports flown to / from, with flight counts
  flights: Flight[];
}

export function airportDetail(iata: string, flights: Flight[]): AirportDetail {
  const touching = flights.filter((f) => f.origin === iata || f.destination === iata);
  return {
    visits: touching.length,
    firstVisit: touching[0]?.date,
    lastVisit: touching[touching.length - 1]?.date,
    routes: rank(touching.map((f) => (f.origin === iata ? f.destination : f.origin))),
    flights: touching,
  };
}

export function formatMinutes(total: number): string {
  const sign = total < 0 ? '-' : '';
  const m = Math.abs(total);
  const h = Math.floor(m / 60);
  return `${sign}${h ? `${h}h ` : ''}${m % 60}m`;
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) {
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString('en-US', opts);
}

export const nf = new Intl.NumberFormat('en-US');

/** Arrival status; always shown with an icon and a label, never colour alone. */
/** Status shown for a flight: upcoming, or how its arrival went. */
export function flightStatus(f: { upcoming: boolean; delayMinutes: number | null }) {
  return f.upcoming ? { tone: 'none', icon: '◷', label: 'Upcoming' } : delayStatus(f.delayMinutes);
}

export function delayStatus(minutes: number | null) {
  if (minutes === null) return { tone: 'none', icon: '○', label: 'No delay logged' };
  if (minutes <= 0) return { tone: 'good', icon: '●', label: minutes < 0 ? `Early ${formatMinutes(-minutes)}` : 'On time' };
  if (minutes <= ON_TIME_THRESHOLD_MIN) return { tone: 'good', icon: '●', label: `On time (+${formatMinutes(minutes)})` };
  if (minutes <= 60) return { tone: 'warn', icon: '▲', label: `Late ${formatMinutes(minutes)}` };
  return { tone: 'bad', icon: '■', label: `Late ${formatMinutes(minutes)}` };
}

/** Duration for display; blank durations (not logged and not computable) show as a dash. */
export const formatDuration = (minutes: number) => (minutes > 0 ? formatMinutes(minutes) : '—');
