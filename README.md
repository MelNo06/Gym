# Gym

A personal workout log that runs as a Home Screen web app on the iPhone. It works offline and keeps all data on the device.

The interface is black, graphite and chalk-white with no hue of its own, so that every colour on screen says what you train: push, pull, legs, other or cardio.

- **Workout:** log sets against your previous session, with set types, supersets, notes, routines and live record badges. Time, volume and sets done stay visible at the top.
- **One arm or leg at a time:** set per exercise. Left and right get their own weight and reps with one tick for both, and the app alternates the side you start with.
- **Delete:** swipe a set, exercise, workout, routine, gym or weigh-in from right to left.
- **History:** month and year calendar in the colours of what was trained, every past workout, back-filling and editing.
- **Progress:** every logged exercise with its trend (tap for its graphs), and sets per week for push, pull, legs and other, down to the single muscle, and cardio time per week down to the single exercise.
- **Exercises:** about 170 built-in exercises plus your own, each with graphs, all-time records and session history.
- **Me:** body weight, height, age, your gyms, backup and restore.
- **Colours:** each exercise has one main muscle, and the muscle's category gives the colour (`js/library.js`, changeable per category under Me). Each gym has one of five shades. A graph line is the exercise's colour in the gym's shade (`js/colors.js`).
- **Gyms:** every workout can be tagged with a gym. Previous values and records are kept per gym.

## Install on an iPhone

1. Open the site in Safari.
2. Share → Add to Home Screen.

The Home Screen app stores its data separately from Safari. Removing the icon deletes the data, so export a backup from the Me tab now and then.

## How the numbers are computed

- **Estimated 1RM:** Epley `w·(1 + r/30)` and Brzycki `w·36/(37 − r)`, from sets of 1–10 reps. The app shows the midpoint and the gap between the two. The gap is not the real uncertainty.
- **Bodyweight exercises** (pull-ups, dips): load = body weight on that day ± added or assisting weight.
- **Volume:** sets × reps × load. Warm-up sets are left out of volume, records and 1RM.
- **Left and right:** a set logged per side stands for its weaker side in graphs, 1RM and records (lower load × (1 + reps/30)). Volume adds up both sides, and it counts as one set.
- **Trend:** least-squares line through the per-session values in the selected range.

## Loading screen

`splash/nm-hevc.mp4` (H.264 as a fallback) plays while the app starts; a tap skips it. The logic is inline in `index.html`: a still picture stands in where iOS does not autoplay films (Low Power Mode), and it is only shown briefly while a workout is running. `sw.js` answers Safari's range requests from the cache, so the film also plays offline. It has no sound track, so music keeps playing.

## Where the data lives

Only on the phone, in two copies: IndexedDB and localStorage. Each write is timed and repeated on a fresh connection if iOS has cut the old one, and at start-up the newer copy wins. Neither copy is guaranteed to move to a new phone, so export a backup before switching.

## Development

Plain HTML, CSS and ES modules. There is no build step and there are no dependencies; GitHub Pages serves the repository root.

- `js/store.js` data model and persistence
- `js/stats.js` loads, 1RM, records, trends
- `js/charts.js` SVG charts
- `js/swipe.js` swipe to delete
- `js/views/` one file per screen
- `sw.js` offline cache

**With every change, bump `VERSION` in `sw.js` and `APP_VERSION` in `js/store.js`.** Installed copies only fetch new files when `sw.js` changes. A new file must also be added to the `ASSETS` list in `sw.js`.

Run the unit tests for the maths with `node tests/stats.test.mjs`. To try the app locally, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

The display typeface is Barlow Condensed (SIL Open Font License, see `fonts/OFL.txt`).
