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
}

export type AirportMap = Record<string, Airport>;

export interface Flight {
  id: string;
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
  delayMinutes: number; // negative = early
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
