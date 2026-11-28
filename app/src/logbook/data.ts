import Papa from 'papaparse';
import type { Airport, AirportMap, CsvRow, Flight, SeatClass } from './types';
import { CSV_COLUMNS } from './types';
import { aircraftName, airlineName } from './names';
import { blockMinutes } from './time';

/** "6H13M" → 373, "42M" → 42, "-4M" → -4 */
export function parseDuration(value: string): number {
  const m = /^(-?)(?:(\d+)H)?(?:(\d+)M)?$/i.exec((value || '').trim());
  if (!m) return 0;
  const minutes = parseInt(m[2] || '0') * 60 + parseInt(m[3] || '0');
  return m[1] ? -minutes : minutes;
}

/** "11:23AM" → minutes after midnight */
export function parseClock(value: string): number {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec((value || '').trim());
  if (!m) return 0;
  const h = (parseInt(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return h * 60 + parseInt(m[2]);
}

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in statute miles. */
export function distanceMiles(a: Airport, b: Airport): number {
  const φ1 = toRad(a.lat), φ2 = toRad(b.lat);
  const h = Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * 3958.8 * Math.asin(Math.sqrt(h)));
}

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

export const rowKey = (r: Pick<CsvRow, 'DATE' | 'AIRLINE' | 'FLIGHT' | 'ORIGIN' | 'DESTINATION'>) =>
  `${r.DATE}|${r.AIRLINE}${r.FLIGHT}|${r.ORIGIN}-${r.DESTINATION}`.toUpperCase();

/* ---------- worldwide airport list (loaded on demand) ---------- */

type CompactAirport = [name: string, city: string, country: string, lat: number, lon: number, continent: string, tz: string, icao: string];
let airportDb: Promise<AirportMap> | null = null;

export function loadAirportDb(): Promise<AirportMap> {
  airportDb ??= fetchText('airport-db.json')
    .then((text) => {
      const raw = JSON.parse(text) as Record<string, CompactAirport>;
      const out: AirportMap = {};
      for (const [iata, [name, city, country, lat, lon, continent, tz, icao]] of Object.entries(raw)) {
        out[iata] = { iata, icao, name, city, country, continent, lat, lon, tz: tz || undefined };
      }
      return out;
    })
    .catch((e) => {
      airportDb = null; // allow a retry
      throw e;
    });
  return airportDb;
}

/* ---------- the published logbook ---------- */

export async function loadBaseLogbook(): Promise<{ rows: CsvRow[]; airports: AirportMap }> {
  const [csv, airportsJson] = await Promise.all([fetchText('MyFlightLog.csv'), fetchText('airports.json')]);
  const airports = JSON.parse(airportsJson) as AirportMap;
  const rows = Papa.parse<CsvRow>(csv, { header: true, skipEmptyLines: true }).data;
  // the CSV may have been edited without regenerating airports.json: fill gaps from the world list
  const missing = rows.flatMap((r) => [r.ORIGIN, r.DESTINATION]).filter((c) => !airports[c]);
  if (missing.length) {
    try {
      const db = await loadAirportDb();
      missing.forEach((c) => db[c] && (airports[c] = db[c]));
    } catch (e) {
      console.warn('Could not load the airport list', e);
    }
  }
  return { rows, airports };
}

/** Turns CSV rows into flights, in chronological order. Rows whose airports are unknown are skipped. */
export function buildFlights(base: CsvRow[], imported: CsvRow[], airports: AirportMap): Flight[] {
  const flights: Flight[] = [];
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const add = (row: CsvRow, i: number, isImported: boolean) => {
    const origin = airports[row.ORIGIN];
    const destination = airports[row.DESTINATION];
    if (!origin || !destination) {
      console.warn(`Skipping ${row.DATE} ${row.ORIGIN}-${row.DESTINATION}: unknown airport`);
      return;
    }
    const [seatNum = '', seatClass = 'E', seatPos = ''] = (row.SEAT || '').split('|');
    const code = `${row.AIRLINE}${row.FLIGHT}`;
    flights.push({
      id: `${isImported ? 'imp' : 'log'}-${i}-${row.DATE}-${code}`,
      key: rowKey(row),
      imported: isImported,
      upcoming: row.DATE > today,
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
      delayMinutes: row.DELAY?.trim() ? parseDuration(row.DELAY) : null,
      distance: parseInt(row.DISTANCE) || distanceMiles(origin, destination),
      tail: row.TAIL,
      type: row.TYPE,
      seat: seatNum,
      seatClass: (seatClass || 'E') as SeatClass,
      seatPosition: seatPos,
      path: greatCirclePath(origin, destination),
      search: [
        code, airlineName(row.AIRLINE), row.ORIGIN, row.DESTINATION, origin.city, destination.city, origin.country,
        destination.country, row.DATE, row.TAIL, row.TYPE, aircraftName(row.TYPE), seatNum, isImported ? 'imported' : '',
        row.DATE > today ? 'upcoming' : '',
      ].join(' ').toLowerCase(),
    });
  };
  base.forEach((r, i) => add(r, i, false));
  imported.forEach((r, i) => add(r, i, true));
  // chronological; the sort is stable, so same-day legs keep their logged order
  // (departure times are local, so they can't be compared across time zones)
  flights.sort((a, b) => a.date.localeCompare(b.date));
  return flights;
}

export function toCsv(rows: CsvRow[]): string {
  return Papa.unparse({ fields: CSV_COLUMNS, data: rows.map((r) => CSV_COLUMNS.map((c) => r[c] ?? '')) }, { newline: '\n' }) + '\n';
}

/* ---------- cleaning up rows typed in the form or uploaded as CSV ---------- */

const ALIASES: Record<string, keyof CsvRow | 'CLASS' | 'POSITION'> = {
  DATE: 'DATE', AIRLINE: 'AIRLINE', CARRIER: 'AIRLINE', FLIGHT: 'FLIGHT', FLIGHT_NUMBER: 'FLIGHT', FLIGHTNUMBER: 'FLIGHT',
  ORIGIN: 'ORIGIN', FROM: 'ORIGIN', DEPARTURE_AIRPORT: 'ORIGIN', DESTINATION: 'DESTINATION', DEST: 'DESTINATION',
  TO: 'DESTINATION', ARRIVAL_AIRPORT: 'DESTINATION', DEPART: 'DEPART', DEPARTURE: 'DEPART', DEPARTURE_TIME: 'DEPART',
  ARRIVE: 'ARRIVE', ARRIVAL: 'ARRIVE', ARRIVAL_TIME: 'ARRIVE', DELAY: 'DELAY', TIME: 'TIME', DURATION: 'TIME',
  DISTANCE: 'DISTANCE', TAIL: 'TAIL', REGISTRATION: 'TAIL', REG: 'TAIL', TYPE: 'TYPE', AIRCRAFT: 'TYPE',
  AIRCRAFT_TYPE: 'TYPE', SEAT: 'SEAT', CLASS: 'CLASS', CABIN: 'CLASS', SEAT_CLASS: 'CLASS', POSITION: 'POSITION',
  SEAT_POSITION: 'POSITION', SEAT_TYPE: 'POSITION',
};

export const headerKey = (h: string) => ALIASES[h.trim().toUpperCase().replace(/[\s-]+/g, '_')] ?? h.trim().toUpperCase();

function normDate(v: string): string | null {
  v = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(v); // US style M/D/YYYY
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
  return null;
}
function iso(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "14:05", "2:05 pm", "205PM" → "2:05PM" */
function normClock(v: string): string | null {
  const m = /^(\d{1,2}):?(\d{2})\s*([ap])?\.?m?\.?$/i.exec(v.trim());
  if (!m) return null;
  let h = +m[1];
  const min = +m[2];
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  } else if (h > 23) return null;
  return `${h % 12 || 12}:${String(min).padStart(2, '0')}${h < 12 ? 'AM' : 'PM'}`;
}

/** "6h 13m", "6:13", "373", "6H13M" → minutes */
function durationToMinutes(v: string): number | null {
  const s = v.trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return null;
  let m = /^(-?)(?:(\d+)H)?(?:(\d+)M(?:IN)?)?$/.exec(s);
  if (m && (m[2] || m[3])) return (m[1] ? -1 : 1) * (+(m[2] || 0) * 60 + +(m[3] || 0));
  m = /^(-?)(\d+):(\d{2})$/.exec(s);
  if (m) return (m[1] ? -1 : 1) * (+m[2] * 60 + +m[3]);
  m = /^([-+]?\d+)$/.exec(s);
  if (m) return +m[1];
  return null;
}
const fmtDuration = (min: number) => {
  const sign = min < 0 ? '-' : '';
  const a = Math.abs(min);
  const h = Math.floor(a / 60);
  return `${sign}${h ? `${h}H` : ''}${a % 60 || !h ? `${a % 60}M` : ''}`;
};

function normClass(v: string): SeatClass | null {
  const s = v.trim().toLowerCase();
  if (!s) return 'E';
  if (['f', 'first', 'first class'].includes(s)) return 'F';
  if (['p', 'business', 'business class', 'j', 'c', 'premium'].includes(s)) return 'P';
  if (['e+', 'economy+', 'economy plus', 'premium economy', 'comfort', 'comfort+', 'w'].includes(s)) return 'E+';
  if (['e', 'economy', 'coach', 'y'].includes(s)) return 'E';
  return null;
}
function normPosition(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (!s) return '';
  if (['w', 'window'].includes(s)) return 'W';
  if (['m', 'middle', 'center', 'centre'].includes(s)) return 'M';
  if (['a', 'aisle'].includes(s)) return 'A';
  return null;
}

export interface NormalizeResult {
  row?: CsvRow;
  errors: string[];
}

/** Validates one flight (from the form, or a CSV row with any of the accepted headers) and
 *  returns it in the logbook's own format. Missing distance and duration are worked out. */
export function normalizeRow(input: Record<string, string>, airports: AirportMap): NormalizeResult {
  const f: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) if (v != null && String(v).trim() !== '') f[headerKey(k)] = String(v).trim();
  const errors: string[] = [];

  const date = f.DATE ? normDate(f.DATE) : null;
  if (!f.DATE) errors.push('Date is missing');
  else if (!date) errors.push(`Date “${f.DATE}” isn't a valid date (use YYYY-MM-DD)`);

  let airline = (f.AIRLINE || '').toUpperCase();
  let number = (f.FLIGHT || '').toUpperCase().replace(/\s+/g, '');
  const joined = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(number);
  if (!airline && joined) [, airline, number] = joined;
  else if (airline && number.startsWith(airline)) number = number.slice(airline.length);
  if (!airline) errors.push('Airline code is missing (e.g. UA)');
  else if (!/^[A-Z0-9]{2,3}$/.test(airline)) errors.push(`Airline “${airline}” should be a 2-letter code like UA`);

  const origin = (f.ORIGIN || '').toUpperCase();
  const dest = (f.DESTINATION || '').toUpperCase();
  for (const [label, code] of [['From', origin], ['To', dest]] as const) {
    if (!code) errors.push(`${label} airport is missing`);
    else if (!airports[code]) errors.push(`${label} airport “${code}” isn't a known 3-letter airport code`);
  }
  if (origin && origin === dest) errors.push('From and To are the same airport');

  const depart = f.DEPART ? normClock(f.DEPART) : '';
  const arrive = f.ARRIVE ? normClock(f.ARRIVE) : '';
  if (depart === null) errors.push(`Departure time “${f.DEPART}” isn't a time (e.g. 2:05PM or 14:05)`);
  if (arrive === null) errors.push(`Arrival time “${f.ARRIVE}” isn't a time (e.g. 6:40PM or 18:40)`);

  let duration = f.TIME ? durationToMinutes(f.TIME) : null;
  if (f.TIME && (duration === null || duration <= 0)) errors.push(`Duration “${f.TIME}” isn't valid (e.g. 6h 13m)`);
  const delay = f.DELAY ? durationToMinutes(f.DELAY) : 0;
  if (delay === null) errors.push(`Delay “${f.DELAY}” isn't valid (minutes, e.g. 15 or -5)`);

  let distance = 0;
  if (f.DISTANCE) {
    const m = /^([\d,.]+)\s*(MI|KM|NM)?$/i.exec(f.DISTANCE);
    if (!m) errors.push(`Distance “${f.DISTANCE}” isn't a number`);
    else {
      const n = parseFloat(m[1].replace(/,/g, ''));
      const unit = (m[2] || 'MI').toUpperCase();
      distance = Math.round(unit === 'KM' ? n / 1.609344 : unit === 'NM' ? n * 1.15078 : n);
    }
  }

  // seat: either "35F|E|W" or separate seat / class / position columns
  const [seatNum = '', seatCls = '', seatPosRaw = ''] = (f.SEAT || '').split('|');
  const cls = f.CLASS || seatCls;
  const pos = f.POSITION || seatPosRaw;
  const seatClass = normClass(cls);
  const seatPos = normPosition(pos);
  if (!seatClass) errors.push(`Class “${cls}” should be First, Premium, Economy+ or Economy`);
  if (seatPos === null) errors.push(`Seat position “${pos}” should be Window, Middle or Aisle`);

  if (errors.length || !date) return { errors };

  const a = airports[origin], b = airports[dest];
  if (!distance) distance = distanceMiles(a, b);
  if (duration === null && depart && arrive) {
    duration = blockMinutes(date, parseClock(depart), parseClock(arrive), a.tz, b.tz);
  }

  return {
    errors: [],
    row: {
      DATE: date,
      AIRLINE: airline,
      FLIGHT: number,
      ORIGIN: origin,
      DESTINATION: dest,
      DEPART: depart || '',
      ARRIVE: arrive || '',
      DELAY: f.DELAY && delay !== null ? fmtDuration(delay) : '',
      TIME: duration ? fmtDuration(duration) : '',
      DISTANCE: `${distance}MI`,
      TAIL: (f.TAIL || '').toUpperCase(),
      TYPE: (f.TYPE || '').toUpperCase(),
      SEAT: `${seatNum.toUpperCase()}|${seatClass}|${seatPos}`,
    },
  };
}
