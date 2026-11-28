export type SeatClass = 'F' | 'P' | 'E+' | 'E';

export interface Airport {
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  continent: string;
  lat: number;
  lon: number;
  tz?: string; // IANA time zone, e.g. America/New_York
}

export type AirportMap = Record<string, Airport>;

export interface Flight {
  id: string;
  /** Identity used to spot duplicates: date + flight + route. */
  key: string;
  /** Added in this browser via the import dialog (not part of the published CSV). */
  imported: boolean;
  /** Departs after today: listed, but left out of stats and replay. */
  upcoming: boolean;
  date: string; // YYYY-MM-DD
  year: string;
  airline: string;
  flightNumber: string;
  code: string; // e.g. UA460
  origin: string;
  destination: string;
  depart: string; // as logged, e.g. 11:23AM
  arrive: string;
  departMinutes: number; // minutes after midnight, for sorting
  arriveMinutes: number;
  durationMinutes: number;
  delayMinutes: number | null; // negative = early; null = not logged
  distance: number; // miles
  tail: string;
  type: string;
  seat: string;
  seatClass: SeatClass;
  seatPosition: string; // W / M / A
  /** Great-circle path as [lon, lat] pairs, longitudes unwrapped so the line is continuous. */
  path: [number, number][];
  /** Lower-cased text used by the search box. */
  search: string;
}

/** One logbook row, in the same format as MyFlightLog.csv. */
export interface CsvRow {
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

export const CSV_COLUMNS: (keyof CsvRow)[] = [
  'DATE', 'AIRLINE', 'FLIGHT', 'ORIGIN', 'DESTINATION', 'DEPART', 'ARRIVE', 'DELAY', 'TIME', 'DISTANCE', 'TAIL', 'TYPE', 'SEAT',
];
