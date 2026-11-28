"""Builds app/public/airports.json: coordinates and location details for every
airport that appears in MyFlightLog.csv. The React app uses it to draw routes,
airport pop-ups and the countries / continents stats.

Run from this folder:  python3 build_airports.py
"""
import csv
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'app', 'public', 'airports.json')

# The airport database spells a few countries inconsistently.
COUNTRY_FIXES = {
    'ENGALND': 'United Kingdom',
    'ENGLAND': 'United Kingdom',
    'UK': 'United Kingdom',
    'USA': 'United States',
}

CONTINENTS = {
    'North America': ['United States', 'Canada', 'Mexico', 'Puerto Rico', 'Bahamas', 'Jamaica',
                      'Dominican Republic', 'Costa Rica', 'Panama', 'Cuba', 'Aruba', 'Bermuda'],
    'South America': ['Brazil', 'Argentina', 'Chile', 'Peru', 'Colombia', 'Ecuador', 'Uruguay'],
    'Europe': ['United Kingdom', 'Ireland', 'France', 'Germany', 'Netherlands', 'Belgium', 'Spain',
               'Portugal', 'Italy', 'Greece', 'Switzerland', 'Austria', 'Denmark', 'Norway', 'Sweden',
               'Finland', 'Iceland', 'Poland', 'Czech Republic', 'Hungary', 'Croatia', 'Turkey'],
    'Asia': ['Japan', 'China', 'Hong Kong', 'South Korea', 'Taiwan', 'Singapore', 'Thailand',
             'Vietnam', 'India', 'United Arab Emirates', 'Qatar', 'Israel', 'Philippines', 'Indonesia'],
    'Oceania': ['Australia', 'New Zealand', 'Fiji', 'Papua New Guinea', 'French Polynesia'],
    'Africa': ['South Africa', 'Egypt', 'Morocco', 'Kenya', 'Tanzania'],
}
CONTINENT_OF = {c: cont for cont, cs in CONTINENTS.items() for c in cs}


def tidy_country(raw):
    raw = raw.strip().upper()
    return COUNTRY_FIXES.get(raw, raw.title())


def main():
    with open(os.path.join(HERE, 'MyFlightLog.csv')) as f:
        flights = list(csv.DictReader(f))
    codes = {f['ORIGIN'] for f in flights} | {f['DESTINATION'] for f in flights}

    airports = {}
    with open(os.path.join(HERE, 'GlobalAirportDatabase.txt')) as f:
        for a in csv.DictReader(f, delimiter=':'):
            if a['IATA'] in codes and float(a['LATITUDE']) != 0 and a['IATA'] not in airports:
                country = tidy_country(a['COUNTRY'])
                airports[a['IATA']] = {
                    'iata': a['IATA'],
                    'icao': a['ICAO'],
                    'name': a['NAME'].title(),
                    'city': a['CITY'].title(),
                    'country': country,
                    'continent': CONTINENT_OF.get(country, 'Other'),
                    'lat': float(a['LATITUDE']),
                    'lon': float(a['LONGITUDE']),
                }

    missing = sorted(codes - airports.keys())
    if missing:
        raise SystemExit(f'No coordinates found for: {", ".join(missing)}')
    unmapped = sorted({a['country'] for a in airports.values() if a['continent'] == 'Other'})
    if unmapped:
        print(f'Warning: add these countries to CONTINENTS: {", ".join(unmapped)}')

    with open(OUT, 'w') as f:
        json.dump(dict(sorted(airports.items())), f, indent=1)
    print(f'Wrote {len(airports)} airports to {os.path.normpath(OUT)}')


if __name__ == '__main__':
    main()
