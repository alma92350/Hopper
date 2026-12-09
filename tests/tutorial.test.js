import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Tutorial } from '../src/game/tutorial.js';
import { Flight } from '../src/physics/flight.js';
import { Mission } from '../src/game/mission.js';
import { createTerrain } from '../src/world/terrain.js';

const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const def = J('../data/missions/tut-01.json');
const world = J('../data/worlds/moon.json'), hopper = J('../data/hoppers/scout.json'), diff = J('../data/difficulty.json').cadet;
const terrain = createTerrain(world.terrain, [def.start, def.target]);
const idle = { pitch: 0, roll: 0, yaw: 0, thrust: 0 };

test('tutorial data: known step types, ends with land, has text', () => {
  const known = ['throttle', 'altitude', 'hover', 'input', 'hspeed', 'hspeedBelow', 'near', 'land'];
  for (const s of def.tutorial) { assert.ok(known.includes(s.type), s.type); assert.ok(s.text.length > 10); }
  assert.equal(def.tutorial.at(-1).type, 'land');
});

test('steps advance in order and only when their condition holds', () => {
  const f = new Flight({ hopper, world, difficulty: diff, terrain });
  const m = new Mission(def, diff, hopper);
  assert.equal(m.tutorial.index, 0);
  m.update(f, 1 / 120, idle);
  assert.equal(m.tutorial.index, 0, 'idle on the pad does nothing');
  f.throttle = 0.6; m.update(f, 1 / 120, idle);
  assert.equal(m.tutorial.index, 1);
  f.pos.y += 25; m.update(f, 1 / 120, idle); // altitude >= 20
  assert.equal(m.tutorial.index, 2);
  f.vel.set(0, 3, 0);                         // still climbing: hover timer must not run
  for (let i = 0; i < 120 * 5; i++) m.tutorial.update(f, m, idle, 1 / 120);
  assert.equal(m.tutorial.index, 2);
  f.vel.set(0, 0, 0);
  for (let i = 0; i < 120 * 4.1; i++) m.tutorial.update(f, m, idle, 1 / 120);
  assert.equal(m.tutorial.index, 3, 'hover for 4 s completes the step');
  m.tutorial.update(f, m, { ...idle, yaw: 1 }, 1 / 120);
  assert.equal(m.tutorial.index, 4);
  f.vel.set(7, 0, 0); m.tutorial.update(f, m, idle, 1 / 120);
  assert.equal(m.tutorial.index, 5);
  f.vel.set(0.5, 0, 0); m.tutorial.update(f, m, idle, 1 / 120);
  assert.equal(m.tutorial.index, 6);
  f.pos.set(def.target.x + 50, f.pos.y, def.target.z); m.tutorial.update(f, m, idle, 1 / 120);
  assert.ok(m.tutorial.onLast);
});

test('landing on the pad too early does not finish the tutorial', () => {
  const f = new Flight({ hopper, world, difficulty: diff, terrain });
  const m = new Mission(def, diff, hopper);
  f.reset(def.target.x, def.target.z, 0); // sitting on the target pad, tutorial at step 0
  for (let i = 0; i < 120 * 5; i++) { f.step(1 / 120, idle); m.update(f, 1 / 120, idle); }
  assert.equal(m.state, 'active');
});

test('final step: landing completes the mission and the tutorial', () => {
  const f = new Flight({ hopper, world, difficulty: diff, terrain });
  const m = new Mission(def, diff, hopper);
  m.tutorial.index = m.tutorial.steps.length - 1;
  f.reset(def.target.x, def.target.z, 0, 40);
  for (let i = 0; i < 120 * 120 && m.state === 'active'; i++) {
    let t = 0;
    if (!f.grounded) { const want = -Math.min(6, Math.max(0.8, f.agl * 0.15)); t = Math.max(0, Math.min(1, (f.gravity + (want - f.vel.y) * 1.5) * f.mass / f.thrustMax)); }
    f.throttle = t; f.step(1 / 120, idle); f.throttle = t; m.update(f, 1 / 120, idle);
  }
  assert.equal(m.state, 'success', m.failReason);
  assert.ok(m.tutorial.done);
});
