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

Add content by dropping JSON into `data/` and listing mission ids in `data/missions/index.json`.

## Controls

Space/Shift throttle up/down, Z full, X cut, W/S pitch, A/D roll, Q/E yaw, F cycle flight assist, R restart, M mute, Esc pause.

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
