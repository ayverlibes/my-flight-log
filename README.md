# My Flight Log

## KML Utility

A simple utility for converting a [database](kml_utility/MyFlightLog.csv) of flights into KML that can be rendered in [Google Earth](https://earth.google.com) or any other KML viewer. See a preview in [Doogal KML Viewer](https://www.doogal.co.uk/KmlViewer?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmb4828%2Fmy-flight-log%2Fmain%2Fkml_utility%2Fmy-flight-log.kml&layer=map)

To run locally:
```
python3 main.py
```

## Airport data

`kml_utility/build_airports.py` turns the airport database into `app/public/airports.json`
(coordinates, city, country and continent for every airport in the log). Re-run it after adding
flights to a new airport:
```
cd kml_utility && python3 build_airports.py
```

## React App

A night-sky radar view of the logbook, built with React, TypeScript and [MapLibre](https://maplibre.org):

- **3D globe**: switch between a light Google-Maps-style "Map", "Satellite" imagery (Esri) and a dark "Radar" theme with glowing coastlines (your choice is remembered). Country outlines are bundled (Natural Earth); roads, parks, runways and place names stream from [OpenFreeMap](https://openfreemap.org) (OpenStreetMap). Optional 3D terrain, plus a starfield and atmosphere.
- **Glowing great-circle routes** and pulsing airports; hover for details, click to select.
- **Replay** every flight in date order, or scrub through them on the timeline.
- **Click any flight** (on the globe, in the logbook, or in the stats) to fly the camera to it and open a flight card.
- **Airport cards**: visits, first and last visit, connections and recent flights.
- **Stats**: totals, times around the Earth, progress to the Moon, longest, shortest and most-flown route, on-time rate,
  countries and continents, flights per year (click a year to filter), top airports, airlines and aircraft, and seat classes.
- **Mobile layout** with flight cards instead of a wide table.

No map API key is needed.

To run locally:
```
yarn run dev
```
View at [localhost:5173](localhost:5173)
