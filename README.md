# Hopper

First-person 3D hopper-lander for the browser (Three.js, no build step). See [PRD.md](PRD.md).

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

ES modules need an HTTP server; `file://` will not work.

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
