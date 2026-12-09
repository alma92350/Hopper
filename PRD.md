# Hopper — Product Requirements Document

**Status:** Draft v0.1 · **Owner:** alma92350 · **Date:** 2026-12-09
**Working title:** *Hopper* — a first-person 3D planetary hop-lander for the browser

---

## 1. Summary

Hopper is a static, no-backend, single-page web game. The player pilots a small
**hopper** (a short-range thruster craft that "hops" rather than orbits) in
**first person** across a set of procedurally generated worlds: moons, rocky
planets, ocean worlds and gas giants. Each world has its own gravity,
atmosphere, wind, weather and terrain. Missions range from *land safely* to
*carry cargo from A to B*, rescue, survey and more, with escalating difficulty,
multiple craft and random "surprises".

It is built with plain HTML/JS (ES modules + WebGL via Three.js), needs no build
step to run, and is deployed from this GitHub repository through **GitHub
Pages** (`gh-pages` branch).

> **Inspiration note:** the brief asks to use *SixthSky* as the technology and
> inspiration reference. The stack below (Three.js, procedural worlds, Web Audio,
> pure client-side) is my assumption of a comparable approach. I have not
> reviewed SixthSky's source; if you want specific mechanics or tech from it,
> list them and they will be folded into §6/§8.

## 2. Goals & non-goals

### Goals
1. Fun, readable, **physically-flavoured** flight: thrust, gravity, drag, wind, fuel, fragile landing.
2. **Variety**: ≥ 6 distinct worlds, ≥ 8 mission types, ≥ 4 hoppers at 1.0.
3. **Replayable**: difficulty tiers, procedural seeds, daily challenge, random events.
4. **Zero-install**: opens from a URL on desktop, 60 fps on mid-range hardware; playable on tablet/phone (stretch).
5. **Trivial deployment**: push to GitHub → live on `https://<user>.github.io/Hopper/`.

### Non-goals (v1)
- Multiplayer, accounts, server-side leaderboards.
- Realistic orbital mechanics / full n-body simulation.
- Open-universe exploration beyond the mission world set.
- VR (possible later via WebXR).

## 3. Target players

| Persona | Wants |
|---|---|
| Casual browser gamer | Quick 3–5 min missions, forgiving *Easy* mode, instant start |
| Lander/sim fan | Precise physics, *Hard/Expert*, fuel & wind management, scoring |
| Kids / family | Fun surprises, cute craft, no reading-heavy UI |

## 4. Core gameplay loop

1. **Mission select** (world map / planet carousel) → choose mission, difficulty, hopper.
2. **Briefing** (objective, conditions: gravity, atmosphere, wind, time-of-day).
3. **Flight** in first person: take off, navigate, land / pick up / drop / survey.
4. **Debrief**: score, medals (bronze/silver/gold), credits, XP, unlocks.
5. Spend credits on **hopper upgrades / new hoppers**; repeat.

## 5. Functional requirements

Priority: **P0** = MVP, **P1** = v1.0, **P2** = post-1.0.

### 5.1 Flight model & controls
- **F-1 (P0)** 6-DOF rigid-body-lite model: position, velocity, orientation, angular velocity.
- **F-2 (P0)** Forces: main thruster (along craft up-axis), RCS attitude control (pitch/roll/yaw), per-world gravity, atmospheric drag ∝ density·v², wind force.
- **F-3 (P0)** Fuel (mass decreases as it burns), thruster heat/overheat on some hoppers.
- **F-4 (P0)** Landing evaluation: vertical speed, horizontal speed, tilt, and surface slope at contact → *perfect / hard / crash*. Tolerances depend on hopper + difficulty.
- **F-5 (P0)** Controls — desktop: `W/S` pitch, `A/D` roll, `Q/E` yaw, `Space`/`Shift` thrust up/down (or throttle), mouse look/aim (pointer lock), `F` toggle flight-assist (auto-stabilise), `R` reset to checkpoint, `Esc` pause.
- **F-6 (P1)** Gamepad support (Gamepad API); touch controls with virtual sticks (P2 for polish).
- **F-7 (P1)** Flight-assist levels: *Full assist* (attitude hold, hover hold) → *Manual* (Expert).
- **F-8 (P1)** Cargo mass and swinging/sling load affect handling.
- **F-9 (P2)** Rotating-world effects (Coriolis for tiny moons), tidal locking day/night.

### 5.2 First-person cockpit & HUD
- **H-1 (P0)** First-person camera inside a cockpit frame (glass reflections, slight head-bob/shake from thrust and turbulence).
- **H-2 (P0)** HUD: altitude (radar + barometric), vertical/horizontal speed, fuel, throttle, attitude horizon, wind vector, landing-pad guidance arrow/range, mission objective text.
- **H-3 (P0)** Landing aid: colour-coded **speed gauge** (green/amber/red) and projected touchdown marker.
- **H-4 (P1)** Damage/warning panel: master alarm, low fuel, overheat, ground proximity ("PULL UP"), high wind.
- **H-5 (P1)** Settings: FOV, HUD opacity, invert Y, key remap, colour-blind-safe palette.
- **H-6 (P2)** Optional external chase-cam (photo mode / replay).

### 5.3 Worlds
Each world is data-driven (`worlds/*.json`) + procedurally generated terrain from a seed.

| Parameter | Effect |
|---|---|
| Radius / gravity | Hop height, fall speed, fuel need |
| Atmosphere density & composition | Drag, sky colour, sound propagation, engine efficiency |
| Wind profile & gusts | Lateral force, turbulence, storms |
| Liquid level | Oceans/lakes (water landing, buoyancy, splash) |
| Surface type | Rock, ice, sand, regolith, metal → friction, dust plumes |
| Day length / light | Lighting, visibility, temperature |

**Launch roster (P1; P0 ships the first two):**
1. **Moon-like airless satellite** — low gravity, no drag, long shadows. *(P0, tutorial)*
2. **Mars-like desert planet** — thin atmosphere, dust storms, canyons. *(P0)*
3. **Tiny asteroid/moon** — near-zero gravity, bouncing, rotation.
4. **Ocean world** — water landings, floating platforms, waves, fog.
5. **Ice moon** — low friction slides, geysers (surprise), crevasses.
6. **Venus-like hell world** — dense atmosphere, heavy drag, acid haze, heat.
7. **Gas giant (cloud layer)** — no surface: float on **floating platforms/stations**, strong vertical winds, crushing-depth hazard. *(P2 or late P1)*
8. **Earth-like** — green hills, medium gravity, birds/clouds; easy-mode home base.

- **W-1 (P0)** Terrain: chunked heightmap (simplex/fBm noise) with LOD; flat landing pads placed deterministically.
- **W-2 (P0)** Sky: procedural gradient/Rayleigh-style scattering, sun disc, stars at altitude, planet/moon in sky.
- **W-3 (P1)** Weather: dust storms, rain/snow particles, fog, lightning, aurora.
- **W-4 (P1)** Water: animated shader surface with fresnel/reflection; landing on water rules.
- **W-5 (P1)** Gas-giant layers: density vs altitude drives buoyancy/drag; storm bands.

### 5.4 Missions
Each mission = objectives + failure conditions + par values (time/fuel) + reward. Data-driven (`missions/*.json`).

| Type | Description | Phase |
|---|---|---|
| **Safe Landing** | Touch down on the pad within tolerances | P0 |
| **Precision Landing** | Land within N metres of a target in wind/dark | P0 |
| **Cargo Transport** | Pick up crates at A, deliver to B (hook/magnet or cargo bay) | P1 |
| **Fuel Run** | Deliver fuel/water to a stranded base with limited own fuel | P1 |
| **Rescue / Evacuation** | Land near stranded astronauts, carry back (mass changes) | P1 |
| **Survey / Scan** | Fly a path or visit N points, hover to scan | P1 |
| **Obstacle Course / Canyon Run** | Time-trial through rings/gates | P1 |
| **Emergency Landing** | Start with failure (engine out / low fuel) | P1 |
| **Storm Delivery** | Deliver cargo through a storm window | P2 |
| **Sling-Load / Station Docking** | Dock to floating platform or orbital stub | P2 |
| **Freeplay / Sandbox** | Explore a world, no objectives | P1 |

- **M-1 (P0)** Mission state machine: briefing → active → success/fail → debrief; checkpoints and retry.
- **M-2 (P0)** Scoring: base + bonuses (fuel left, landing softness, time, no damage) × difficulty multiplier; medals vs. par.
- **M-3 (P1)** Campaign: linear-ish progression across worlds, branching unlocks by medals.
- **M-4 (P1)** Daily challenge: seed from date → fixed world/mission/conditions, local best score.
- **M-5 (P2)** Procedural mission generator (random world + type + difficulty).

### 5.5 Hoppers (craft)
Data-driven (`hoppers/*.json`): mass, thrust, fuel capacity, attitude torque, drag area, cargo capacity, landing-gear tolerance, cockpit model, sound profile.

| Hopper | Character |
|---|---|
| **Scout** | Light, nimble, small tank, forgiving — default |
| **Cargo Mule** | Heavy, big payload, sluggish, strong legs |
| **Rocket Pack / Jetpack Hopper** | Very agile, tiny fuel, fragile, expert-fun |
| **Heavy Lifter** | Twin engines, slings, high thrust, high fuel burn |
| **Ion Skipper** | Tiny thrust, huge efficiency, shines on low-g worlds |
| **Hover Barge (gas/ocean)** | Buoyancy-based, great on gas giants / water |

- **HP-1 (P0)** Two hoppers (Scout + Cargo Mule). **HP-2 (P1)** ≥ 4. **HP-3 (P1)** Upgrades (fuel tank, thrust, gyros, landing legs, radar, cargo magnet) purchased with credits. **HP-4 (P2)** Paint/cockpit cosmetics.

### 5.6 Difficulty
| Tier | Effects |
|---|---|
| **Cadet** | Full flight-assist, wide landing tolerance, no wind gusts, generous fuel, no random failures |
| **Pilot** | Partial assist, normal tolerances, steady wind, normal fuel |
| **Veteran** | Light assist, tight tolerances, gusts, limited fuel, occasional failures |
| **Ace** | Manual only, very tight tolerances, storms, one-life, random failures |

- **D-1 (P0)** Tier modifies tolerances, assist, wind scale, fuel, fail-rate, score multiplier. **D-2 (P1)** Custom difficulty sliders.

### 5.7 Surprises & events (random, seeded)
- **S-1 (P1)** Event system with weights per world/difficulty: sudden gusts, dust devils, meteor shower, geyser eruption (ice), engine hiccup, fuel leak, radio message from base, wildlife/alien fly-by, UFO "easter egg", comms blackout, earthquake shaking the pad, pad moved/occupied (diversion), rainbow/aurora (harmless wonder).
- **S-2 (P1)** Each event has telegraph (sound/HUD cue) → effect → resolution; always survivable if player reacts (fairness rule).
- **S-3 (P2)** Hidden collectibles / secret locations / achievements ("Land on a floating rock", "Skim the waves").

### 5.8 Audio
Web Audio API, **synthesised where possible** (keeps repo small) with a few small Opus/OGG samples.
- **A-1 (P0)** Thruster: noise + filtered rumble; pitch/gain follow throttle; lowpass with atmosphere density (muffled/absent in vacuum — cockpit-conducted rumble only).
- **A-2 (P0)** Touchdown thud / crash crunch / success chime; warning beeps, voice-less "computer" tones.
- **A-3 (P1)** Wind (filtered noise ∝ airspeed + wind), rain, thunder, water splash, geyser hiss.
- **A-4 (P1)** Ambient music per world (generative/adaptive), duck during events; separate music/SFX/master volume.
- **A-5 (P1)** Spatial audio (PannerNode) for pads, events, wildlife.
- **A-6 (P2)** Optional radio-chatter / mission-control voice lines (TTS or recorded).
- Audio unlocks on first user gesture (browser autoplay policy).

### 5.9 Menus, progression, persistence
- **U-1 (P0)** Title → mission select → briefing → game → debrief, plus pause menu.
- **U-2 (P0)** Persistence in `localStorage`: unlocked missions, medals, credits, upgrades, settings, best scores. Versioned schema + export/import JSON.
- **U-3 (P1)** Interactive tutorial missions (thrust, attitude, landing, wind).
- **U-4 (P1)** Localization-ready strings (EN first; FR next).
- **U-5 (P2)** Replay ghost of best run; shareable seed/URL.

## 6. Technical requirements

### 6.1 Stack
- **Language:** vanilla ES modules (no framework). TypeScript optional (JSDoc type-checking acceptable).
- **Rendering:** **Three.js** (WebGL2), vendored or from a pinned CDN/import-map; custom GLSL for sky, terrain, water, atmospheric fog.
- **Physics:** custom fixed-timestep (e.g. 120 Hz) integrator for the hopper; terrain collision via heightfield sampling; no external physics engine for P0 (evaluate Rapier/cannon-es WASM for cargo/sling in P2).
- **Audio:** Web Audio API.
- **Input:** Pointer Lock + Keyboard + Gamepad (+ touch P2).
- **Build:** none required to run. Optional Vite for dev/minify; if used, CI builds into `dist/` for Pages. Decision: **start no-build** (open `index.html` via any static server) and add Vite only if bundle size or TS demands it.
- **Assets:** procedural first; glTF (Draco/meshopt) for hopper/cockpit models; textures ≤ 1024², KTX2/WebP where possible. Licenses recorded in `ASSETS.md` (CC0/own work only).

### 6.2 Architecture (modules)
```
/index.html
/src
  main.js            boot, loop, state machine
  core/              clock, events bus, rng(seeded), storage, i18n
  render/            scene, camera, sky, terrain(chunks/LOD), water, particles, post-fx
  physics/           flight model, collision, wind field, atmosphere
  game/              missions, objectives, scoring, events/surprises, difficulty
  entities/          hopper, cargo, pads, props, NPCs
  ui/                hud, menus, briefing, debrief, settings
  audio/             engine, synth voices, music, mixer
  input/             keyboard, mouse(pointerlock), gamepad, touch
/data
  worlds/*.json  hoppers/*.json  missions/*.json  events/*.json
/assets  (models, textures, audio)
/tests
/.github/workflows/pages.yml
```
- Data-driven content: adding a world/mission/hopper = adding a JSON file (+ optional assets).
- Deterministic: all randomness through a seeded PRNG (`mulberry32`) so seeds/daily challenge/replays work.

### 6.3 Performance & compatibility
- **N-1** ≥ 60 fps at 1080p on integrated GPU (e.g. Intel Iris Xe) at *Medium*; auto quality scaler (render scale, shadow res, particle count, view distance).
- **N-2** Initial load ≤ 5 MB transferred, time-to-interactive ≤ 3 s on broadband; lazy-load world assets.
- **N-3** Browsers: latest 2 versions of Chrome, Edge, Firefox, Safari (WebGL2). Graceful message if WebGL2 unavailable.
- **N-4** Fixed physics step decoupled from render; no GC spikes in the hot loop (object pooling, no per-frame allocations).
- **N-5** Accessibility: remappable keys, reduced-motion (no shake), colour-blind-safe HUD, audio-cue + visual-cue redundancy, subtitles for any voice.

### 6.4 Deployment (GitHub Pages)
- Repo: `alma92350/Hopper`. Served at `https://alma92350.github.io/Hopper/`.
- **All asset paths must be relative** (project sites live under `/Hopper/`).
- Pipeline: GitHub Actions workflow `pages.yml` — on push to `main`: (optional build) → publish to `gh-pages` branch (or `actions/deploy-pages`). Settings → Pages → source = `gh-pages` / root. `.nojekyll` file at root.
- Cache-busting via hashed filenames or `?v=<commit>` query on module imports; versions shown on title screen.
- Pull-request preview: optional (artifact or separate preview branch).

### 6.5 Quality & testing
- Unit tests (Vitest or Node test runner) for pure logic: flight integrator, scoring, mission state machine, PRNG, atmosphere model, storage migration.
- Golden-value physics tests (e.g. free-fall time on each world within ε; terminal velocity).
- Playwright smoke test in CI: page loads, no console errors, canvas renders, a scripted landing completes.
- Lint/format (ESLint + Prettier).
- Manual playtest checklist per release (§10).

## 7. Content & art direction
- Stylised low-poly/flat-shaded terrain with strong atmospheric colour grading per world (readable, fast, small). Not photoreal.
- Cockpit: chunky, tactile, analogue-meets-digital; a different cockpit silhouette per hopper.
- Tone: light-hearted sci-fi with moments of awe; friendly "mission control" text.
- Audio identity: warm analogue synth drones, tactile mechanical SFX.

## 8. Milestones

| Milestone | Scope | Exit criteria |
|---|---|---|
| **M0 – Skeleton** (wk 1) | Repo, Pages workflow, Three.js scene, game loop, input, FPS counter | Live URL shows a flying camera over noise terrain |
| **M1 – Vertical slice** (wk 2–4) | Flight model, Moon world, Scout hopper, HUD, thruster audio, *Safe Landing* + Cadet/Pilot, debrief, localStorage | A complete, fun, repeatable landing mission, 60 fps |
| **M2 – Alpha** (wk 5–8) | Mars + asteroid worlds, wind/atmosphere, Cargo Mule, *Precision Landing*, *Cargo Transport*, scoring/medals, mission select, tutorial | 3 worlds, 4 mission types, playtestable end-to-end |
| **M3 – Beta** (wk 9–13) | Ocean + ice + Venus worlds, weather, events/surprises, 4 hoppers, upgrades, all difficulty tiers, music, settings, gamepad | Content-complete for v1.0 minus polish |
| **M4 – 1.0** (wk 14–16) | Gas giant, daily challenge, perf pass, accessibility, bug-bash, README | All P0+P1 met; Lighthouse perf ≥ 80; no P1 bugs |
| **Post-1.0** | Touch controls, replays/ghosts, sling load, procedural missions, VR, mission editor | — |

## 9. Success metrics
- Load-to-first-hop < 10 s for a new visitor.
- Median session ≥ 8 min; ≥ 40 % of players start a second mission.
- Tutorial completion ≥ 70 %.
- Crash-free (no uncaught JS errors) ≥ 99 % of sessions (local error counter / opt-in only; no third-party analytics by default).

## 10. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Flight feels floaty / unfair | Early playtests; tunable constants in JSON; generous Cadet assist; deterministic replays for tuning |
| Terrain LOD seams / pop-in | Skirts + geomorphing; fixed chunk size; fog to hide far plane |
| Perf on low-end GPUs | Dynamic resolution scaling, quality presets, instancing, few shaders |
| Mobile/touch hard to fly | Mark mobile as P2; assist-heavy touch scheme |
| Audio autoplay blocked | Start on first gesture ("Click to launch") |
| Asset licensing | Procedural/CC0 only; track in `ASSETS.md` |
| Pages path/caching bugs | Relative paths, hashed assets, CI smoke test on deployed URL |
| Scope creep (many worlds × missions) | Data-driven content, vertical slice first, strict P0/P1/P2 |

## 11. Open questions
1. Which specific SixthSky mechanics/tech do you want mirrored (controls, art style, physics feel)?
2. Realism target: arcade-forgiving vs. Kerbal/lunar-lander-style sim — or selectable?
3. Build step: stay pure no-build, or accept Vite/TypeScript?
4. Voice-over / mission-control chatter in scope, or text + tones only?
5. Should the game be free of any analytics, and is the license MIT (code) + CC0/CC-BY (assets)?
6. Language(s) at launch: EN only, or EN + FR?
7. Is mobile/touch a requirement for v1.0 or a later bonus?

## 12. Appendix — Example mission definition (illustrative)

```json
{
  "id": "mars-cargo-01",
  "world": "mars-like-desert",
  "type": "cargo_transport",
  "title": "Dust Run",
  "briefing": "Carry 3 sample crates from the Ridge Camp to Base Delta before the storm closes in.",
  "hopper_allowed": ["cargo-mule", "heavy-lifter"],
  "start": { "pad": "ridge-camp", "fuel": 0.8 },
  "objectives": [
    { "type": "pickup", "target": "crate", "count": 3, "at": "ridge-camp" },
    { "type": "deliver", "at": "base-delta", "landing": "pad" }
  ],
  "conditions": { "wind": { "mean": 6, "gust": 3 }, "weather": "dust-storm-incoming", "time": "dusk" },
  "par": { "time": 240, "fuel_left": 0.15 },
  "events": ["gust-front", "engine-hiccup"],
  "reward": { "credits": 400, "unlocks": ["mars-precision-02"] },
  "difficulty_scaling": { "cadet": { "wind": 0.3 }, "ace": { "wind": 1.5, "fuel": 0.7 } }
}
```
