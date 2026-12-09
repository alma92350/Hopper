# Hopper

First-person 3D hopper-lander for the browser (Three.js, no build step). See [PRD.md](PRD.md).

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

ES modules need an HTTP server; `file://` will not work.

## Missions

| id | world | hopper | type |
|---|---|---|---|
| `tut-01` Flight School | Moon | Scout | guided tutorial |
| `moon-01` First Hop | Moon | Scout | safe landing |
| `mars-01` Dust Landing | Mars | Scout | precision landing, wind |
| `mars-02` Dust Run | Mars | Cargo Mule | cargo transport |
| `ast-01` Rubble Pile | Asteroid | Scout | safe landing, near-zero g |
| `ast-02` Ore Haul | Asteroid | Cargo Mule | cargo transport |
| `oce-01` Island Hop | Ocean | Scout | safe landing; water is fatal |
| `oce-02` Platform Delivery | Ocean | Cargo Mule | cargo to an offshore platform |
| `ice-01` Slippery Slope | Ice moon | Scout | precision landing; you slide |
| `ice-02` Geyser Run | Ice moon | Scout | safe landing through erupting geysers |
| `ven-01` Acid Haze | Venus | Heavy Lifter | safe landing in dense air |
| `ven-02` Storm Delivery | Venus | Heavy Lifter | cargo through a lightning storm |
| `gas-01` Cloud Deck | Jovara (gas giant) | Heavy Lifter | no ground: platform to platform, fall off and you are crushed below the pressure limit |
| `gas-02` Barge Run | Jovara (gas giant) | Hover Barge | carry 600 kg between cloud platforms; the gas envelope does the lifting |

Add content by dropping JSON into `data/` and listing mission ids in `data/missions/index.json`.

## Progression

Missions unlock in a chain (bronze medal or better opens the next ones). Credits earned from scores buy
hoppers and upgrades in the Hangar. Every mission comes with a free loaner hopper; hoppers you own can fly
any mission they are physically able to. Difficulty tiers: Cadet, Pilot, Veteran, Ace. Random events
(gusts, engine faults, radio chatter, meteors, the odd UFO) are seeded and always telegraphed.

### Replay ghost

Your best-scoring run of each mission is recorded (5 samples per second) and flown again as a translucent blue hopper next time, so you can race yourself. It is stored under its own `localStorage` key (`hopper.ghosts.v1`), is skipped for random contracts and the daily challenge, and can be hidden in Settings. The debrief shows the ghost's time and score and tells you when you beat it.

### Random contracts

The **Random Contract** chips at the top of the mission list generate a fresh mission for a chosen world (or any unlocked one): safe landing, precision landing or cargo run, with pads, distance, par time and a loaner hopper picked from a random seed (`src/game/generator.js`). Difficulty tier follows the difficulty you have selected. Generated contracts are not saved and pay half credits. Tests check that every generated mission is deterministic, in bounds, flyable by its loaner on all difficulties and winnable.

### Daily challenge

The top card of the mission list is the **Daily Challenge**: one unlocked mission picked by UTC date, with the same wind and event seed for everybody that day. Your best score of the day is kept in the save.

## Controls

Space/Shift throttle up/down, Z full, X cut, W/S pitch, A/D roll, Q/E yaw, F cycle flight assist, R restart, M mute, Esc pause.

### Touch controls

On touch devices (or with `?touch` in the URL) an on-screen layout appears during flight: left stick = roll/pitch, right strip = throttle (drag up/down; it holds when you let go), buttons for yaw, FULL, CUT, assist and pause. Landscape is recommended.

## Settings & accessibility

Settings tab: master/music volume, FOV, HUD opacity, graphics quality (Auto adapts render resolution to keep ~60 fps),
FPS counter, reduced motion (no shake or lightning flashes), colour-blind-safe HUD, unlock-all, language (English/French),
full key remapping, gamepad (left stick tilt, right stick yaw, triggers throttle, A full, B cut, Y assist, Start pause),
and save export/import/reset.

## Tests

```bash
npm test
```

## Deploy

Push to `main`; `.github/workflows/pages.yml` publishes to the `gh-pages` branch.
One-time: Settings → Pages → Source = branch `gh-pages`, folder `/ (root)`.
Live at `https://alma92350.github.io/Hopper/`.

## Layout

- `index.html`, `src/` — game code; `data/` — worlds, hoppers, missions, difficulty (JSON) (relative paths only, so it works under `/Hopper/`)
- `vendor/three/` — vendored Three.js (MIT)
