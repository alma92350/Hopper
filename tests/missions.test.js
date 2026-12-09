import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Flight } from '../src/physics/flight.js';
import { Mission } from '../src/game/mission.js';
import { createTerrain } from '../src/world/terrain.js';

const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const diffs = J('../data/difficulty.json');
const ids = J('../data/missions/index.json');
const missions = ids.map((id) => J(`../data/missions/${id}.json`));
const idle = { pitch: 0, roll: 0, yaw: 0, thrust: 0 };

function setup(def, diff) {
  const world = J(`../data/worlds/${def.world}.json`), hopper = J(`../data/hoppers/${def.hopper}.json`);
  const pads = [def.start, ...(def.pickup ? [def.pickup] : []), def.target];
  const terrain = createTerrain(world.terrain, pads);
  const flight = new Flight({ hopper, world, difficulty: diff, terrain });
  return { world, hopper, terrain, flight, mission: new Mission(def, diff, hopper) };
}

// Simple descent autopilot (vertical landing); writes throttle directly, idles once down.
function descend(f, mission, seconds = 150) {
  const dt = 1 / 120;
  for (let i = 0; i < seconds / dt && mission.state === 'active'; i++) {
    let t = 0;
    if (!f.grounded) {
      const want = -Math.min(8, Math.max(0.8, f.agl * 0.15));
      t = Math.max(0, Math.min(1, (f.gravity + (want - f.vel.y) * 1.5) * f.mass / f.thrustMax));
    }
    f.throttle = t; f.step(dt, idle); f.throttle = t;
    mission.update(f, dt);
  }
}

test('every mission references real data and has sane pads/medals', () => {
  for (const m of missions) {
    const world = J(`../data/worlds/${m.world}.json`), hopper = J(`../data/hoppers/${m.hopper}.json`);
    assert.ok(world && hopper, m.id);
    assert.ok(m.medals.bronze < m.medals.silver && m.medals.silver < m.medals.gold, m.id);
    const pads = [m.start, m.pickup, m.target].filter(Boolean);
    for (const p of pads) assert.ok(Math.hypot(p.x, p.z) < world.terrain.extent * 0.9, `${m.id} pad out of bounds`);
    for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) {
      assert.ok(Math.hypot(pads[i].x - pads[j].x, pads[i].z - pads[j].z) > (pads[i].r + pads[j].r) * 3, `${m.id} pads overlap`);
    }
  }
});

test('Scout can hover on Mars with room to climb', () => {
  const { flight, hopper, world } = setup(missions.find((m) => m.id === 'mars-01'), diffs.pilot);
  assert.ok(hopper.maxThrust / flight.mass / world.gravity > 1.2);
});

test('Cargo Mule can lift off fully loaded on Mars (and on any difficulty)', () => {
  for (const d of Object.values(diffs)) {
    const { flight, hopper, world } = setup(missions.find((m) => m.id === 'mars-02'), d);
    flight.payload = hopper.cargoCapacity;
    const twr = hopper.maxThrust / flight.mass / world.gravity;
    assert.ok(twr > 1.15, `loaded TWR ${twr.toFixed(2)}`);
  }
});

test('Mars wind is deterministic, gusty and scaled by difficulty', () => {
  const def = missions.find((m) => m.id === 'mars-01');
  const a = setup(def, diffs.pilot).flight, b = setup(def, diffs.pilot).flight, c = setup(def, diffs.cadet).flight;
  const speeds = [];
  for (let i = 0; i < 120 * 20; i++) { a.step(1 / 120, idle); b.step(1 / 120, idle); c.step(1 / 120, idle); speeds.push(Math.hypot(a.windX, a.windZ)); }
  assert.equal(a.windX, b.windX);
  assert.ok(Math.max(...speeds) - Math.min(...speeds) > 4, 'gusts vary the wind');
  assert.ok(Math.max(...speeds) > 5, 'pilot wind is strong');
  const cadetMax = 14 * diffs.cadet.wind * 1.6;
  assert.ok(Math.hypot(c.windX, c.windZ) <= cadetMax + 1e-9, 'cadet wind is scaled down');
});

test('wind pushes a hovering hopper downwind', () => {
  const def = missions.find((m) => m.id === 'mars-01');
  const { flight } = setup(def, diffs.pilot);
  flight.reset(0, 0, 0, 60);
  for (let i = 0; i < 120 * 10; i++) {
    const t = Math.max(0, Math.min(1, flight.gravity * flight.mass / flight.thrustMax));
    flight.throttle = t; flight.step(1 / 120, idle); flight.throttle = t;
  }
  const along = flight.vel.x * Math.cos(0.6) + flight.vel.z * Math.sin(0.6);
  assert.ok(along > 0.2, `drift ${along.toFixed(2)} m/s downwind`);
});

test('cargo transport: pick up, then deliver (needs its own landing)', () => {
  const def = missions.find((m) => m.id === 'mars-02');
  const { flight, mission, hopper } = setup(def, diffs.cadet); // cadet: the vertical-only autopilot ignores wind
  flight.reset(def.pickup.x, def.pickup.z, 0); // sitting on the pickup pad
  assert.equal(mission.phase, 'pickup');
  for (let i = 0; i < 120 * 3; i++) { flight.step(1 / 120, idle); mission.update(flight, 1 / 120); }
  assert.equal(mission.phase, 'deliver');
  assert.equal(flight.payload, def.cargo.mass);
  assert.equal(mission.state, 'active', 'loading alone does not finish the mission');
  // fly to the target and land there
  flight.reset(def.target.x, def.target.z, 0, 80);
  flight.payload = def.cargo.mass;
  descend(flight, mission);
  assert.equal(mission.state, 'success', mission.failReason);
  assert.ok(mission.result.parts.cargo === 300 && mission.result.score >= def.medals.bronze);
});

test('precision landing: accuracy bonus favours the pad centre', () => {
  const def = missions.find((m) => m.id === 'mars-01');
  const score = (off) => {
    const { flight, mission } = setup(def, diffs.cadet);
    flight.reset(def.target.x + off, def.target.z, 0, 60);
    descend(flight, mission);
    assert.equal(mission.state, 'success', mission.failReason);
    return mission.result.parts.accuracy;
  };
  assert.ok(score(0) > score(8));
});

test('asteroid: throttle cap makes gentle hovering possible', () => {
  const def = missions.find((m) => m.id === 'ast-01');
  const { flight, world, hopper } = setup(def, diffs.pilot);
  assert.ok(world.throttleCap < 0.5);
  assert.ok(flight.thrustMax < hopper.maxThrust);
  flight.reset(0, 0, 0, 50);
  const hover = flight.gravity * flight.mass / flight.thrustMax;
  assert.ok(hover > 0.15 && hover < 0.7, `hover throttle ${hover.toFixed(2)} should be in the usable middle of the range`);
  for (let i = 0; i < 120 * 20; i++) { flight.throttle = hover; flight.step(1 / 120, idle); flight.throttle = hover; }
  assert.ok(Math.abs(flight.vel.y) < 0.2, `vs ${flight.vel.y.toFixed(3)}`);
});

test('asteroid missions are winnable: vertical landing and cargo with the Mule', () => {
  for (const id of ['ast-01', 'ast-02']) {
    const def = missions.find((m) => m.id === id);
    const { flight, mission } = setup(def, diffs.cadet);
    flight.reset(def.target.x, def.target.z, 0, 60);
    if (def.cargo) { mission.phase = 'deliver'; flight.payload = def.cargo.mass; }
    descend(flight, mission, 400);
    assert.equal(mission.state, 'success', `${id}: ${mission.failReason}`);
  }
});
