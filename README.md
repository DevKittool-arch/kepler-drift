# Kepler Drift

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/DevKittool-arch/kepler-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/DevKittool-arch/kepler-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A 2D canvas space-exploration game for the make.fun "best space exploration game"
competition. Pilot a survey ship through a seeded 5×4-sector system: scan anomalies,
recover data shards at planets, stations and derelicts, and return to Meridian
Anchorage before fuel, hull or the mission clock runs out.

## Run

No build step, no dependencies, no network. Any static file server works:

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Then open http://localhost:8080. `?seed=N` fixes the system layout;
`?shot=start|play|cruise|deep|end&seed=N` stages a deterministic scene for capture
(`window.__shotReady` flips true once painted; `window.__game` exposes the state).

## Controls

| Input | Action |
| --- | --- |
| W / ↑ | thrust |
| A D / ← → | rotate |
| S / ↓ | damp (retro burn) |
| Space | scan pulse — reveals sites, anomalies and rocks |
| E | recover anomaly / dock at a station |
| Tab / L | discovery log |
| Esc / P | pause |
| Enter / click | confirm (menus) |
| R / Q / D | restart / quit / Deep Survey (on end screens) |

## The mission

- **Objective:** recover 5 data shards and dock at Meridian Anchorage before the
  8-minute window closes. Wreck caches restock fuel and hull; signal beacons trace
  every anomaly in their sector.
- **Hazards:** asteroid fields, radiation zones (hull drain), derelict debris.
- **Cmdr. Ilsa Venn** radios contextual lines on scans, pickups, damage and docking;
  every named site has a lore entry in the discovery log (Tab).
- **Upgrades:** each mission end offers 3 of 5 upgrades (fuel tank, scan array,
  hull plating, ion thrusters, nav computer) that persist for the session.
- **Deep Survey:** after a win, an endless seeded mode keeps spawning shard signals;
  score is shards × 100 plus survival time. Best score persists in localStorage.

## Layout

- `main.ts` — Node 22 entry: copies `game/` + `screenshots/` to the output dir and
  writes `dossier.json` via the vendored `vendor/makefun-game.ts`.
- `game/` — the playable game, plain ES modules under `game/src/`.
- `serve.ts` — tiny local static server for development.
- `shots.json` — the capture queries for the screenshot pipeline.

---

<sub>Entered on [make.fun](https://make.fun/?ref=r18sgh8v&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
