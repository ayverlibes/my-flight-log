# My Flight Log

## KML Utility

A simple utility for converting the [flight log](kml_utility/MyFlightLog.csv) into a KML file (`my-flight-log.kml`) that can be opened in [Google Earth](https://earth.google.com) or any other KML viewer.

To run locally:
```
python3 main.py
```

## Airport data

`app/scripts/build-airports.mjs` builds the app's airport files from the OpenFlights database (ODbL):
`app/public/airports.json` (the airports in the log) and `app/public/airport-db.json` (~6,000 airports
worldwide, used when adding flights). Re-run it after editing the CSV by hand:
```
cd app && yarn airports
```
The site also fills in unknown airports from the worldwide list on the fly, so this step is optional.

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

- **Add flights in the app**: a form for single flights or a CSV upload (flexible column names, preview,
  duplicate detection). Distance is calculated, and so is duration when departure and arrival times are given.
  Added flights are saved in your browser only; use **Download full logbook** and commit the file as
  `app/public/MyFlightLog.csv` to publish them for everyone.

- **Delete flights**: open any flight and choose **Delete flight**; **Manage → Changes** lists what you've added and
  deleted, with **Restore**, **Undo all changes** and **Delete all flights** (start an empty logbook). Like added flights,
  deletions are kept on that device until you publish the downloaded logbook.
- **Upcoming flights**: flights dated after today are listed and drawn dashed, but only count in the stats once they've flown.
  Flights without a logged delay show "no data" rather than "on time".

No map API key is needed.

### Install it on your phone

The site is an installable web app. On iPhone: open it in **Safari**, tap **Share → Add to Home Screen**.
It gets its own icon, opens full-screen, works offline for anything you've viewed, and updates itself
whenever `main` is deployed. (On Android: Chrome menu → **Install app**.) Flights added inside the
installed app are stored separately from Safari's.

To run locally:
```
yarn run dev
```
View at [localhost:5173](localhost:5173)

## Nourish — calorie tracker (`/calories/`)

A second page on the same site (`app/calories/index.html`, code in `app/src/calories/`): a black, open board for the day’s food: calories left up top, eaten and burned beside it.

- **Log food** with the + button: search the built-in basics, **USDA FoodData Central** and **Open Food Facts**, or enter nutrition by hand.
  Log by servings or grams, into breakfast / lunch / dinner / snacks. Tap any entry to change or remove it.
- **Remembers foods**: everything you log lands in **My foods** (star favourites) for one-tap logging next time.
- **Calories left = projected burn − target deficit − eaten.** Projected burn is a full day of resting energy (the highest
  reading from the past week in Apple Health, or today's pace, or a profile estimate) plus the active energy earned so far.
  A fixed "goal + exercise" mode is in Settings for anyone not using Apple Health.
- **Calories and macros** against daily targets (protein, carbs, fat, fiber, plus sugar and sodium limits), and a 7-day view.
- **Fill the gaps**: suggests foods (yours first) that close the remaining protein / fiber gap without blowing the calorie budget.
- **Apple Health**: an iPhone Shortcut sends the day's Resting and Active Energy to the page
  (`…/calories/#health?date=YYYY-MM-DD&resting=…&active=…&steps=…`); the Energy card compares eaten vs burned.
  Step-by-step instructions are in the app under **Settings → Apple Health**. Numbers can also be typed in.
- **Saved to GitHub, privately**: data is kept on the device and, once a fine-grained token (Contents: read & write on that
  repo only) is added under **Settings → Sync & data**, saved as `calories.json` in the private repository
  `my-tracker-data` and merged across devices. The site is public; the log is not.
