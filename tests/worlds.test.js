import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Flight } from '../src/physics/flight.js';
import { Mission } from '../src/game/mission.js';
import { createTerrain } from '../src/world/terrain.js';
import { createGeysers, WARN, ACTIVE } from '../src/game/geysers.js';

const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const diffs = J('../data/difficulty.json');
const missions = J('../data/missions/index.json').map((id) => J(`../data/missions/${id}.json`));
const mission = (id) => missions.find((m) => m.id === id);
const idle = { pitch: 0, roll: 0, yaw: 0, thrust: 0 };
const padsOf = (d) => [d.start, ...(d.pickup ? [d.pickup] : []), d.target];

function setup(def, diff = diffs.cadet) {
  const world = J(`../data/worlds/${def.world}.json`), hopper = J(`../data/hoppers/${def.hopper}.json`);
  const terrain = createTerrain(world.terrain, padsOf(def));
  return { world, hopper, terrain, flight: new Flight({ hopper, world, difficulty: diff, terrain }), mission: new Mission(def, diff, hopper) };
}

function descend(f, m, seconds = 300) {
  const dt = 1 / 120;
  for (let i = 0; i < seconds / dt && m.state === 'active'; i++) {
    let t = 0;
    if (!f.grounded) {
      const want = -Math.min(8, Math.max(0.8, f.agl * 0.15));
      t = Math.max(0, Math.min(1, (f.gravity + (want - f.vel.y) * 1.5) * f.mass / f.thrustMax));
    }
    f.throttle = t; f.step(dt, idle); f.throttle = t;
    m.update(f, dt);
  }
}

test('every pad is on dry land, or is a platform standing above the sea', () => {
  for (const d of missions) {
    const { terrain } = setup(d);
    for (const p of padsOf(d)) {
      const h = terrain.heightAt(p.x, p.z);
      assert.ok(terrain.seaLevel === null || h > terrain.seaLevel + 1, `${d.id} pad at (${p.x},${p.z}) is under water: ${h.toFixed(1)}`);
    }
  }
});

test('ocean: a platform pad is a hard-edged flat disc in open water', () => {
  const d = mission('oce-02'), { terrain } = setup(d);
  const p = d.target;
  assert.equal(terrain.heightAt(p.x, p.z), p.y);
  assert.equal(terrain.heightAt(p.x + p.r * 0.9, p.z), p.y);
  assert.ok(terrain.heightAt(p.x + p.r * 1.5, p.z) < terrain.seaLevel, 'sea around the platform');
});

test('ocean: touching the water destroys the hopper', () => {
  const d = mission('oce-01'), { flight, mission: m, terrain } = setup(d);
  let x = 200, z = 200; // somewhere clearly offshore
  for (let k = 0; terrain.heightAt(x, z) > -5 && k < 200; k++) { x += 40; z -= 25; }
  assert.ok(terrain.heightAt(x, z) < -5, 'found open water');
  flight.reset(x, z, 0, 30);
  for (let i = 0; i < 120 * 30 && m.state === 'active'; i++) { flight.step(1 / 120, idle); m.update(flight, 1 / 120); }
  assert.equal(m.state, 'fail');
  assert.match(m.failReason, /sank|Splashdown/);
});

test('ocean: radar altitude is measured to the sea surface', () => {
  const d = mission('oce-02'), { flight, terrain } = setup(d);
  let x = 200, z = 200;
  for (let k = 0; terrain.heightAt(x, z) > -5 && k < 200; k++) { x += 40; z -= 25; }
  flight.reset(x, z, 0, 40);
  assert.ok(Math.abs(flight.agl - 40) < 0.5, `agl ${flight.agl}`);
});

test('ice: a sideways landing slides, then friction stops it', () => {
  const d = mission('ice-01'), { flight } = setup(d, diffs.pilot);
  flight.reset(0, 0, 0, 0.5);
  flight.vel.set(1.0, -0.3, 0);
  const x0 = flight.pos.x;
  let touched = false;
  for (let i = 0; i < 120 * 60; i++) {
    flight.step(1 / 120, idle);
    if (flight.events.some((e) => e.type === 'touchdown')) touched = true;
    if (i === 120 * 3) assert.ok(touched && flight.grounded && flight.hSpeed > 0.3, `still sliding after 3 s: ${flight.hSpeed}`);
  }
  assert.ok(flight.hSpeed < 0.05, `friction stops the slide (${flight.hSpeed})`);
  assert.ok(flight.pos.x - x0 > 2, 'it moved while sliding');
});

test('ice: dry-regolith worlds still stop dead on touchdown', () => {
  const d = mission('moon-01'), { flight } = setup(d, diffs.pilot);
  flight.reset(0, 0, 0, 0.5);
  flight.vel.set(1.0, -0.3, 0);
  for (let i = 0; i < 120 * 2; i++) flight.step(1 / 120, idle);
  assert.equal(flight.hSpeed, 0);
});

test('ice: a mission is not complete while still sliding', () => {
  const d = mission('ice-01'), { flight, mission: m } = setup(d, diffs.pilot);
  flight.reset(d.target.x, d.target.z, 0, 0.4);
  flight.vel.set(0.9, -0.2, 0); // lands with a drift
  for (let i = 0; i < 120 * 1.5; i++) { flight.step(1 / 120, idle); m.update(flight, 1 / 120); }
  assert.equal(m.state, 'active');
  assert.ok(m.settle < 1.5);
});

test('geysers: deterministic, clear of pads, warn before they push, only push when active', () => {
  const d = mission('ice-02'), { terrain } = setup(d);
  const args = { terrain, seed: 7, count: d.hazards.geysers, start: d.start, target: d.target, pads: padsOf(d) };
  const a = createGeysers(args), b = createGeysers(args);
  assert.equal(a.list.length, d.hazards.geysers);
  assert.deepEqual(a.list.map((g) => [g.x, g.z]), b.list.map((g) => [g.x, g.z]));
  for (const g of a.list) for (const p of padsOf(d)) assert.ok(Math.hypot(g.x - p.x, g.z - p.z) > p.r * 2.6);
  const g = a.list[0];
  let sawWarn = false, sawActive = false, warnFirst = true;
  for (let t = 0; t < g.period * 2; t += 0.05) {
    const st = a.stateOf(g, t).state, push = a.accelAt(g.x, g.y + 5, g.z, t);
    if (st === 'warn') sawWarn = true;
    if (st === 'active') { sawActive = true; if (!sawWarn) warnFirst = false; assert.ok(push > 2); } else assert.equal(push, 0);
  }
  assert.ok(sawWarn && sawActive && warnFirst);
  assert.ok(a.accelAt(g.x + 200, g.y + 5, g.z, 0) === 0, 'no push outside the column');
  assert.equal(WARN, 4); assert.equal(ACTIVE, 5);
});

test('geysers lift a hovering hopper while erupting', () => {
  const d = mission('ice-02'), { terrain, flight } = setup(d, diffs.pilot);
  const gs = createGeysers({ terrain, seed: 7, count: 3, start: d.start, target: d.target, pads: padsOf(d) });
  const g = gs.list[0];
  flight.extraAccel = (p, t) => gs.accelAt(p.x, p.y, p.z, t);
  flight.reset(g.x, g.z, 0, 20);
  flight.time = (g.period - ACTIVE - WARN - g.phase + 100 * g.period) % g.period + (WARN) - 0.01; // just before eruption
  flight.time += 0; 
  const hover = flight.gravity * flight.mass / flight.thrustMax;
  let maxVy = 0;
  for (let i = 0; i < 120 * 3; i++) { flight.throttle = hover; flight.step(1 / 120, idle); flight.throttle = hover; maxVy = Math.max(maxVy, flight.vel.y); }
  assert.ok(maxVy > 1, `pushed up: ${maxVy}`);
});

test('Heavy Lifter can lift off Venus fully loaded; the Scout could not', () => {
  const d = mission('ven-02'), { flight, world, hopper } = setup(d, diffs.cadet);
  flight.payload = d.cargo.mass;
  assert.ok(hopper.maxThrust / flight.mass / world.gravity > 1.3);
  const sc = J('../data/hoppers/scout.json');
  assert.ok(sc.maxThrust / (sc.dryMass + sc.fuelCapacity) / world.gravity < 1.2, 'Scout is marginal at best: that is why Venus needs the Heavy Lifter');
});

test('Venus: thick air caps your fall speed', () => {
  const d = mission('ven-01'), { flight } = setup(d, diffs.pilot);
  flight.reset(0, 0, 0, 800);
  let vmax = 0;
  for (let i = 0; i < 120 * 40 && !flight.crashed; i++) { flight.step(1 / 120, idle); vmax = Math.max(vmax, -flight.vel.y); }
  const vacuum = Math.sqrt(2 * 800 * flight.gravity);
  assert.ok(vmax < vacuum * 0.6, `terminal ${vmax.toFixed(1)} vs vacuum ${vacuum.toFixed(1)}`);
});

test('the new worlds\' missions are winnable by a vertical descent onto the target', () => {
  for (const id of ['oce-01', 'oce-02', 'ice-01', 'ice-02', 'ven-01', 'ven-02']) {
    const d = mission(id), { flight, mission: m } = setup(d, diffs.cadet);
    flight.reset(d.target.x, d.target.z, 0, 60);
    if (d.cargo) { m.phase = 'deliver'; flight.payload = d.cargo.mass; }
    descend(flight, m);
    assert.equal(m.state, 'success', `${id}: ${m.failReason}`);
  }
});

test('gas giant: no ground, platforms only, crush depth, density by altitude', () => {
  const { world, terrain, flight: f } = setup(mission('gas-01'));
  assert.equal(terrain.platformAt(0, 0), 0);
  assert.equal(terrain.platformAt(200, 200), null);
  assert.ok(f.agl < 5 && f.density() > 0.9, 'starts on the platform in thick air');
  f.pos.x = 200; f.pos.z = 200; f.pos.y = 3000;
  assert.ok(f.density() < 0.7 && f.agl > 2000);
  // fall off the platform: crushed below the pressure limit
  f.grounded = false; f.pos.y = world.crushDepth + 20; f.vel.y = -30;
  for (let i = 0; i < 1200 && !f.crashed; i++) f.step(1 / 120, idle);
  assert.equal(f.crashed, true);
  assert.ok(f.events.some((e) => e.type === 'crash' && e.reason === 'crush'));
});

test('generated missions: pads are on land or platforms, and a descent onto the target wins', async () => {
  const { generateMission } = await import('../src/game/generator.js');
  const hoppers = J('../data/hoppers/index.json').map((id) => J(`../data/hoppers/${id}.json`));
  let n = 0;
  for (const wid of J('../data/worlds/index.json')) {
    const w = J(`../data/worlds/${wid}.json`);
    for (let seed = 1; seed <= 12; seed++) {
      const d = generateMission({ world: w, seed, hoppers, difficulties: diffs, tier: seed % 3 });
      const { flight, mission: m, terrain } = setup(d, diffs.cadet);
      for (const p of padsOf(d)) {
        const h = terrain.heightAt(p.x, p.z);
        assert.ok(terrain.gas ? terrain.platformAt(p.x, p.z) !== null : terrain.seaLevel === null || h > terrain.seaLevel + 1, `${d.id} pad placement`);
      }
      flight.reset(d.target.x, d.target.z, 0, 25);
      if (d.cargo) { m.phase = 'deliver'; flight.payload = d.cargo.mass; }
      descend(flight, m);
      assert.equal(m.state, 'success', `${d.id} (${d.type}): ${m.failReason}`);
      n++;
    }
  }
  assert.equal(n, 84);
});
