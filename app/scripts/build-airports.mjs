// Builds the two airport files the app reads:
//   public/airports.json    – full details for every airport in MyFlightLog.csv (loaded on start)
//   public/airport-db.json  – compact list of ~6,000 airports worldwide (loaded only when adding flights)
//
// Source: OpenFlights airport database (ODbL), via the @nwpr/airport-codes package.
// Run after editing the CSV by hand:   yarn airports
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Papa from 'papaparse';

const require = createRequire(import.meta.url);
const source = require('@nwpr/airport-codes/dist/airports.json');
const here = new URL('..', import.meta.url);

const SOUTH_AMERICA = new Set([
  'Argentina', 'Bolivia', 'Brazil', 'Chile', 'Colombia', 'Ecuador', 'Falkland Islands', 'French Guiana',
  'Guyana', 'Paraguay', 'Peru', 'Suriname', 'Uruguay', 'Venezuela',
]);
const BY_COUNTRY = {
  'United States': 'North America', Canada: 'North America', Mexico: 'North America', Bermuda: 'North America',
  Greenland: 'North America', Iceland: 'Europe', Portugal: 'Europe', Spain: 'Europe', 'Faroe Islands': 'Europe',
  'Cape Verde': 'Africa', Madagascar: 'Africa', Mauritius: 'Africa', Reunion: 'Africa', Seychelles: 'Africa',
  Comoros: 'Africa', Mayotte: 'Africa', 'Saint Helena': 'Africa', Maldives: 'Asia',
  'British Indian Ocean Territory': 'Asia', 'Christmas Island': 'Oceania', 'Cocos (Keeling) Islands': 'Oceania',
  Russia: 'Europe', Turkey: 'Europe', Cyprus: 'Europe', Egypt: 'Africa',
};
const BY_TZ = { America: 'North America', Europe: 'Europe', Asia: 'Asia', Africa: 'Africa', Australia: 'Oceania', Pacific: 'Oceania', Antarctica: 'Antarctica' };

function continent(a) {
  if (SOUTH_AMERICA.has(a.country)) return 'South America';
  if (BY_COUNTRY[a.country]) return BY_COUNTRY[a.country];
  return BY_TZ[(a.tz || '').split('/')[0]] || 'Other';
}

const round = (n) => Math.round(n * 1e4) / 1e4;
const db = {};
for (const a of source) {
  if (!a.iata || a.iata.length !== 3 || a.iata === '\\N' || db[a.iata]) continue;
  if (a.type && a.type !== 'airport') continue;
  db[a.iata] = [a.name, a.city, a.country, round(a.latitude), round(a.longitude), continent(a), a.tz || '', a.icao || ''];
}

const csv = readFileSync(new URL('public/MyFlightLog.csv', here), 'utf8');
const rows = Papa.parse(csv, { header: true, skipEmptyLines: true }).data;
const codes = [...new Set(rows.flatMap((r) => [r.ORIGIN, r.DESTINATION]))].sort();
const missing = codes.filter((c) => !db[c]);
if (missing.length) {
  console.error(`Unknown airport code(s) in MyFlightLog.csv: ${missing.join(', ')}`);
  process.exit(1);
}

const logged = Object.fromEntries(
  codes.map((iata) => {
    const [name, city, country, lat, lon, cont, tz, icao] = db[iata];
    return [iata, { iata, icao, name, city, country, continent: cont, lat, lon, tz }];
  }),
);

writeFileSync(new URL('public/airports.json', here), JSON.stringify(logged, null, 1) + '\n');
writeFileSync(new URL('public/airport-db.json', here), JSON.stringify(db));
console.log(`airports.json: ${codes.length} airports · airport-db.json: ${Object.keys(db).length} airports`);
