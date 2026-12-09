import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Flight } from '../src/physics/flight.js';
import { Mission } from '../src/game/mission.js';
import { createTerrain } from '../src/world/terrain.js';

const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const world = J('../data/worlds/moon.json');
const hopper = J('../data/hoppers/scout.json');
const diffs = J('../data/difficulty.json');
const mdef = J('../data/missions/moon-01.json');
const flat = { heightAt: () => 0, normalAt: () => ({ x: 0, y: 1, z: 0 }), extent: 1500 };
const idle = { pitch: 0, roll: 0, yaw: 0, thrust: 0 };

test('free fall time matches sqrt(2h/g)', () => {
  const f = new Flight({ hopper, world, difficulty: diffs.pilot, terrain: flat });
  f.reset(0, 0, 0, 100);
  f.pos.y = 100 + hopper.legHeight;
  let t = 0;
  while (!f.crashed && !f.grounded && t < 60) { f.step(1 / 120, idle); t += 1 / 120; }
  assert.ok(f.crashed, 'impact at ~18 m/s is a crash');
  assert.ok(Math.abs(t - Math.sqrt(200 / world.gravity)) < 0.1, `t=${t}`);
});

test('terrain is deterministic and pads are flat', () => {
  const pads = [mdef.start, mdef.target];
  const a = createTerrain(world.terrain, pads), b = createTerrain(world.terrain, pads);
  assert.equal(a.heightAt(123, -77), b.heightAt(123, -77));
  const h0 = a.heightAt(mdef.target.x, mdef.target.z);
  for (const [dx, dz] of [[10, 0], [0, -15], [-12, 12]]) {
    assert.ok(Math.abs(a.heightAt(mdef.target.x + dx, mdef.target.z + dz) - h0) < 0.01);
  }
});

test('hover throttle holds altitude; vertical landing on the pad wins the mission', () => {
  const terrain = createTerrain(world.terrain, [mdef.start, mdef.target]);
  const diff = diffs.pilot;
  const f = new Flight({ hopper, world, difficulty: diff, terrain });
  f.reset(mdef.target.x, mdef.target.z, 0, 80);
  const m = new Mission(mdef, diff, hopper);
  const dt = 1 / 120;
  for (let i = 0; i < 120 * 120 && m.state === 'active'; i++) {
    // simple descent controller: target vertical speed proportional to altitude
    const want = -Math.min(8, Math.max(0.8, f.agl * 0.15));
    const err = want - f.vel.y;
    const thrust = Math.max(0, Math.min(1, (f.gravity + err * 1.5) * f.mass / hopper.maxThrust));
    f.throttle = thrust; // direct throttle (controller bypasses the ramp)
    f.step(dt, { ...idle, thrust: 0 });
    f.throttle = thrust;
    m.update(f, dt);
  }
  assert.equal(m.state, 'success', m.failReason);
  assert.ok(m.result.score >= mdef.medals.bronze);
});

test('cadet auto-level recovers from a tilt', () => {
  const f = new Flight({ hopper, world, difficulty: diffs.cadet, terrain: flat });
  f.reset(0, 0, 0, 200);
  f.w.set(0.8, 0, 0.5);
  for (let i = 0; i < 120 * 12; i++) f.step(1 / 120, idle);
  assert.ok(f.tilt < 0.05, `tilt=${f.tilt}`);
});

test('thrust above weight lifts off; fuel burns', () => {
  const f = new Flight({ hopper, world, difficulty: diffs.pilot, terrain: flat });
  const fuel0 = f.fuel;
  for (let i = 0; i < 120 * 6; i++) f.step(1 / 120, { ...idle, thrust: 1 });
  assert.ok(!f.grounded && f.pos.y > 5);
  assert.ok(f.fuel < fuel0);
});
