import Papa from 'papaparse';
import type { Airport, AirportMap, Flight, SeatClass } from './types';
import { aircraftName, airlineName } from './names';

interface CsvRow {
  DATE: string;
  AIRLINE: string;
  FLIGHT: string;
  ORIGIN: string;
  DESTINATION: string;
  DEPART: string;
  ARRIVE: string;
  DELAY: string;
  TIME: string;
  DISTANCE: string;
  TAIL: string;
  TYPE: string;
  SEAT: string;
}

/** "6H13M" → 373, "42M" → 42, "-4M" → -4 */
export function parseDuration(value: string): number {
  const m = /^(-?)(?:(\d+)H)?(?:(\d+)M)?$/i.exec((value || '').trim());
  if (!m) return 0;
  const minutes = parseInt(m[2] || '0') * 60 + parseInt(m[3] || '0');
  return m[1] ? -minutes : minutes;
}

/** "11:23AM" → minutes after midnight */
function parseClock(value: string): number {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec((value || '').trim());
  if (!m) return 0;
  const h = parseInt(m[1]) % 12 + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return h * 60 + parseInt(m[2]);
}

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Great-circle interpolation between two airports. Longitudes are unwrapped so
 *  routes that cross the antimeridian stay a single continuous line. */
export function greatCirclePath(a: Airport, b: Airport, points = 96): [number, number][] {
  const φ1 = toRad(a.lat), λ1 = toRad(a.lon), φ2 = toRad(b.lat), λ2 = toRad(b.lon);
  const d =
    2 * Math.asin(Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2));
  if (d === 0) return [[a.lon, a.lat], [b.lon, b.lat]];

  const out: [number, number][] = [];
  let prevLon: number | null = null;
  for (let i = 0; i <= points; i++) {
    const f = i / points;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    let lon = toDeg(Math.atan2(y, x));
    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
    if (prevLon !== null) {
      while (lon - prevLon > 180) lon -= 360;
      while (lon - prevLon < -180) lon += 360;
    }
    prevLon = lon;
    out.push([lon, lat]);
  }
  return out;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load ${url} (HTTP ${res.status})`);
  return res.text();
}

export async function loadLogbook(): Promise<{ flights: Flight[]; airports: AirportMap }> {
  const [csv, airportsJson] = await Promise.all([fetchText('MyFlightLog.csv'), fetchText('airports.json')]);
  const airports = JSON.parse(airportsJson) as AirportMap;
  const parsed = Papa.parse<CsvRow>(csv, { header: true, skipEmptyLines: true });

  const flights: Flight[] = [];
  parsed.data.forEach((row, i) => {
    const origin = airports[row.ORIGIN];
    const destination = airports[row.DESTINATION];
    if (!origin || !destination) {
      console.warn(`Skipping ${row.DATE} ${row.ORIGIN}-${row.DESTINATION}: airport missing from airports.json`);
      return;
    }
    const [seatNum = '', seatClass = 'E', seatPos = ''] = (row.SEAT || '').split('|');
    const code = `${row.AIRLINE}${row.FLIGHT}`;
    flights.push({
      id: `${row.DATE}-${code}-${i}`,
      date: row.DATE,
      year: row.DATE.slice(0, 4),
      airline: row.AIRLINE,
      flightNumber: row.FLIGHT,
      code,
      origin: row.ORIGIN,
      destination: row.DESTINATION,
      depart: row.DEPART,
      arrive: row.ARRIVE,
      departMinutes: parseClock(row.DEPART),
      arriveMinutes: parseClock(row.ARRIVE),
      durationMinutes: parseDuration(row.TIME),
      delayMinutes: parseDuration(row.DELAY),
      distance: parseInt(row.DISTANCE) || 0,
      tail: row.TAIL,
      type: row.TYPE,
      seat: seatNum,
      seatClass: (seatClass || 'E') as SeatClass,
      seatPosition: seatPos,
      path: greatCirclePath(origin, destination),
      search: [
        code, airlineName(row.AIRLINE), row.ORIGIN, row.DESTINATION, origin.city, destination.city, origin.country,
        destination.country, row.DATE, row.TAIL, row.TYPE, aircraftName(row.TYPE), seatNum,
      ].join(' ').toLowerCase(),
    });
  });

  // chronological order; the sort is stable, so same-day legs keep their logged order
  // (departure times are local, so they can't be compared across time zones)
  flights.sort((a, b) => a.date.localeCompare(b.date));
  return { flights, airports };
}
