# Mechanism Finder

A desktop app (Electron) that helps an FRC team compare mechanisms (intakes, shooters, elevators, arms,
drivebases, climbers) and decide which to build. By Jack Pacanowsky for his FRC final project.

## For Jack's robotics teacher

The code was written with Claude (an AI assistant), with Jack directing what it should do. The app's
**How it works** tab explains every part of it in plain English, and that's the material Jack is
responsible for understanding.

The 1–5 ratings are **calculated, not typed in**: each mechanism has design facts you can check (motors,
moving joints, extending stages, pneumatics, whether it sticks out past the bumper, how it's made, how much
space it takes), and `src/rubric.js` turns them into ratings with written rules. Click any rating in the app
to see each step. The weight and dollar figures in the robot builder are still rough estimates and are
labeled that way.

**To run it on Windows:**
1. Install [Node.js](https://nodejs.org) (LTS).
2. Download this repo (green **Code** button → **Download ZIP**), unzip it, and open a terminal in the folder.
3. Run `npm install`, then `npm start`.

Optional extras: The Blue Alliance team data needs a free TBA read API key in the environment variable
`TBA_API_KEY`. The AI features (summaries, AI search, mentor, kickoff) need [Ollama](https://ollama.com)
running with the `qwen3.5:4b` model. Everything else works without them.

`npm test` runs 37 automatic checks of the ranking math, compatibility rules, and data.

## Run
- `npm start`: open the app
- `npm test`: fast checks of the ranking math, compatibility rules, keyword backup, and data file (about 1 second)
- `npm run eval:ai`: slow test of the local AI search on 20 requests (needs Ollama; 10–25 minutes)

## What it does
- 6 categories, 27 mechanisms, ranked by your priorities (7 basic + 4 advanced criteria)
- Every card shows why it ranked there; every page has a "Why this score" table
- Side-by-side compare (up to 4), with compatibility between different categories
- Compatibility calculated from interface data (mounts, game piece handoff height, motors, pneumatics, control): `src/compat.js`
- AI search (Ollama, qwen3.5:4b): plain English → category, priorities, hard rules, partner; plus a keyword backup (`ai-search.js`)
- AI summaries of Chief Delphi, auto-started, cached 30 days, can be prepared in advance
- FRCDesign expert guides (exact pages) and CAD examples, credited
- Real season results (The Blue Alliance) for the teams in FRCDesign's examples
- Works offline from saved copies; "Download everything for offline" button
- Built-in 3D CAD viewer (three.js): Onshape picture instantly, spinnable 3D model on request (first load 3–5 min, then saved). Needs a read-only Onshape API key in ONSHAPE_ACCESS_KEY / ONSHAPE_SECRET_KEY; without one, CAD opens in the browser instead
- Robot builder, 6-week build plan, calculators, parts and cost, team profile, decision log, PDF binder, kickoff mode, ask-a-mentor, failure database, prototype photo check

## Files
- `main.js`: downloads, caching, Ollama summaries, window
- `ai-search.js`: AI search + keyword backup
- `src/renderer.js`: everything on screen
- `src/scoring.js`, `src/compat.js`, `src/calcs.js`, `src/builder.js`, `src/plan.js`: the math (tested)
- `src/viewer.js` + `src/vendor/`: 3D viewer (three.js, MIT license; re-copy with `npm run vendor`)
- `npm run dist`: build the portable Windows .exe into dist/
- `data/mechanisms.json`: the data
- `tests/`: `math.test.js` (fast) and `ai-search-eval.js` (slow, AI)

If `npm start` says Electron failed to install (Node 24): unzip the cached
`%LOCALAPPDATA%\electron\Cache\...\electron-v33.4.11-win32-x64.zip` into `node_modules\electron\dist`,
then create `node_modules\electron\path.txt` containing `electron.exe`.
