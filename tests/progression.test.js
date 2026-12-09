import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../src/game/progression.js';
import { migrate, DEFAULT_SETTINGS } from '../src/core/storage.js';
import { buildEvents, Events, hashSeed } from '../src/game/events.js';
import { Flight } from '../src/physics/flight.js';
import { createTerrain } from '../src/world/terrain.js';

const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const diffs = J('../data/difficulty.json');
const hoppers = J('../data/hoppers/index.json').map((id) => J(`../data/hoppers/${id}.json`));
const missions = J('../data/missions/index.json').map((id) => J(`../data/missions/${id}.json`));
const world = (id) => J(`../data/worlds/${id}.json`);
const fresh = () => migrate(null);

test('difficulty tiers get strictly harder', () => {
  const t = ['cadet', 'pilot', 'veteran', 'ace'].map((k) => diffs[k]);
  for (let i = 1; i < t.length; i++) {
    assert.ok(t[i].tolerance < t[i - 1].tolerance);
    assert.ok(t[i].fuel <= t[i - 1].fuel);
    assert.ok(t[i].wind >= t[i - 1].wind);
    assert.ok(t[i].score > t[i - 1].score);
    assert.ok(t[i].failures >= t[i - 1].failures);
    assert.ok(t[i].assist <= t[i - 1].assist);
  }
});

test('upgrades improve stats without mutating the base hopper', () => {
  const base = hoppers[0], before = JSON.stringify(base);
  const up = P.applyUpgrades(base, { tank: 2, engine: 3, gyros: 1, legs: 3 });
  assert.equal(JSON.stringify(base), before);
  assert.ok(up.fuelCapacity > base.fuelCapacity * 1.39 && up.maxThrust > base.maxThrust * 1.2);
  assert.ok(up.landing.soft > base.landing.soft && up.rcsTorque > base.rcsTorque);
});

test('buying: credits are checked, deducted, and levels are capped', () => {
  const s = fresh(); s.credits = 1000;
  assert.equal(P.buyUpgrade(s, 'scout', 'tank').ok, true); // 400
  assert.equal(s.credits, 600);
  assert.equal(P.buyUpgrade(s, 'scout', 'tank').reason, 'credits'); // the second level costs 800
  assert.equal(s.credits, 600);
  const s2 = fresh(); s2.credits = 99999;
  for (let i = 0; i < 3; i++) assert.ok(P.buyUpgrade(s2, 'scout', 'engine').ok);
  assert.equal(P.buyUpgrade(s2, 'scout', 'engine').reason, 'max');
  const mule = hoppers.find((h) => h.id === 'cargo-mule');
  const s3 = fresh(); s3.credits = 100;
  assert.equal(P.buyHopper(s3, mule).reason, 'credits');
  s3.credits = mule.price; assert.ok(P.buyHopper(s3, mule).ok);
  assert.equal(s3.credits, 0); assert.equal(P.buyHopper(s3, mule).reason, 'owned');
});

test('credits: 40% of score plus bonuses only for improved medals', () => {
  assert.equal(P.creditsFor(1000, 'none'), 400);
  assert.equal(P.creditsFor(1000, 'bronze', 'none'), 600);
  assert.equal(P.creditsFor(1000, 'bronze', 'bronze'), 400);
  assert.equal(P.creditsFor(2000, 'gold', 'none'), 800 + 200 + 400 + 700);
});

test('mission unlock chain works and is acyclic and fully reachable', () => {
  const s = fresh();
  const open = () => missions.filter((m) => P.isUnlocked(m, s)).map((m) => m.id);
  assert.deepEqual(open().sort(), ['moon-01', 'tut-01']);
  s.missions['moon-01'] = { medal: 'bronze', best: 1000 };
  assert.ok(open().includes('mars-01') && open().includes('ast-01'));
  // everything is reachable by clearing missions in order
  let progress = true;
  while (progress) { progress = false; for (const m of missions) if (P.isUnlocked(m, s) && !s.missions[m.id]) { s.missions[m.id] = { medal: 'bronze' }; progress = true; } }
  assert.equal(open().length, missions.length);
  s.missions = {}; s.settings.unlockAll = true;
  assert.equal(open().length, missions.length);
});

test('every mission can be flown by at least its loaner hopper', () => {
  for (const m of missions) {
    const h = hoppers.find((x) => x.id === m.hopper);
    for (const d of Object.values(diffs)) assert.equal(P.flightProblem(h, m, world(m.world), d), null, `${m.id} loaner on ${d.name}: ${P.flightProblem(h, m, world(m.world), d)}`);
  }
});

test('hopper restrictions make physical sense', () => {
  const by = (id) => hoppers.find((h) => h.id === id);
  const cadet = diffs.cadet;
  assert.ok(P.flightProblem(by('ion-skipper'), missions.find((m) => m.id === 'mars-01'), world('mars'), cadet), 'ion skipper cannot lift on Mars');
  assert.equal(P.flightProblem(by('ion-skipper'), missions.find((m) => m.id === 'ast-01'), world('asteroid'), cadet), null);
  assert.ok(P.flightProblem(by('scout'), missions.find((m) => m.id === 'mars-02'), world('mars'), cadet), 'scout cannot carry cargo');
  assert.equal(P.flightProblem(by('rocket-pack'), missions.find((m) => m.id === 'moon-01'), world('moon'), cadet), null);
});

test('save migration: v1 saves keep progress and gain new fields; garbage is survivable', () => {
  const v1 = { version: 1, settings: { difficulty: 'pilot' }, missions: { 'moon-01': { best: 1500, medal: 'silver', plays: 3 } } };
  const s = migrate(v1);
  assert.equal(s.version, 2); assert.equal(s.missions['moon-01'].best, 1500);
  assert.equal(s.settings.difficulty, 'pilot'); assert.equal(s.settings.master, DEFAULT_SETTINGS.master);
  assert.deepEqual(s.owned, ['scout']); assert.equal(s.credits, 0);
  for (const junk of [null, undefined, 5, 'x', [], {}]) assert.equal(migrate(junk).version, 2);
});

test('events: deterministic by seed, harder tiers get more faults, hiccups are telegraphed', () => {
  const w = world('mars');
  const a = buildEvents({ world: w, difficulty: diffs.ace, seed: 5 }), b = buildEvents({ world: w, difficulty: diffs.ace, seed: 5 });
  assert.deepEqual(a, b);
  const count = (d, type) => buildEvents({ world: w, difficulty: d, seed: 5 }).filter((e) => e.type === type).length;
  assert.equal(count(diffs.cadet, 'hiccup'), 0); assert.equal(count(diffs.pilot, 'hiccup'), 0);
  assert.ok(count(diffs.ace, 'hiccup') > count(diffs.veteran, 'hiccup') && count(diffs.veteran, 'hiccup') > 0);
  for (const e of a) if (e.type === 'hiccup' || e.type === 'gust') assert.ok(e.warn >= 2, 'warning before effect');
  assert.ok(buildEvents({ world: world('moon'), difficulty: diffs.ace, seed: 1 }).every((e) => e.type !== 'gust'), 'no gusts in vacuum');
  assert.notEqual(hashSeed('a'), hashSeed('b'));
});

test('events apply, then restore, engine and wind effects', () => {
  const w = world('mars'), hopper = hoppers[0];
  const terrain = createTerrain(w.terrain, []);
  const f = new Flight({ hopper, world: w, difficulty: diffs.ace, terrain });
  const ev = new Events([{ type: 'hiccup', t: 5, warn: 2, dur: 1.5, factor: 0.25 }, { type: 'gust', t: 20, warn: 3, dur: 5, mul: 2 }]);
  const seen = { alert: new Set(), engine: [], wind: [] };
  for (let t = 0; t < 40; t += 0.05) {
    f.time = t; ev.update(f);
    seen.alert.add(ev.alert); seen.engine.push(f.engineFactor); seen.wind.push(f.windMul);
  }
  assert.ok(seen.alert.has('ENGINE SPUTTER') && seen.alert.has('ENGINE FAULT') && seen.alert.has('GUST FRONT'));
  assert.ok(Math.min(...seen.engine) === 0.25 && seen.engine.at(-1) === 1);
  assert.ok(Math.max(...seen.wind) === 2 && seen.wind.at(-1) === 1);
});

test('hover barge: buoyancy lifts part of its weight, but never enough to float away', () => {
  const w = world('ocean'), barge = hoppers.find((h) => h.id === 'hover-barge');
  const terrain = createTerrain(w.terrain, []);
  const f = new Flight({ hopper: barge, world: w, difficulty: diffs.pilot, terrain });
  f.reset(0, 0, 0, 100);
  const idle = { pitch: 0, roll: 0, yaw: 0, thrust: 0 };
  for (let i = 0; i < 120 * 3; i++) f.step(1 / 120, idle);
  // falling slower than free-fall would
  const ff = w.gravity * 3;
  assert.ok(-f.vel.y < ff * 0.9 && -f.vel.y > 0, `vy ${f.vel.y}, free-fall ${ff}`);
});

test('daily challenge is deterministic per UTC date and tracks the best score', async () => {
  const D = await import('../src/game/daily.js');
  const s = fresh(); for (const m of missions) s.missions[m.id] = { medal: 'bronze' };
  const day = new Date('2026-03-05T23:59:00Z');
  const a = D.dailyPick(missions, s, day), b = D.dailyPick(missions, s, new Date('2026-03-05T00:01:00Z'));
  assert.equal(a.def.id, b.def.id); assert.equal(a.seed, b.seed);
  assert.notEqual(a.def.type, 'tutorial');
  const seeds = new Set(); for (let i = 1; i < 20; i++) seeds.add(D.dailyPick(missions, s, new Date(Date.UTC(2026, 2, i))).def.id);
  assert.ok(seeds.size > 3, 'varies across days');
  D.recordDaily(s, a.key, 900, 'silver'); const r = D.recordDaily(s, a.key, 700, 'bronze');
  assert.equal(r.best, 900); assert.equal(r.plays, 2);
  D.recordDaily(s, '2026-03-06', 100, 'bronze'); assert.deepEqual(Object.keys(s.daily), ['2026-03-06']);
  assert.equal(D.dailyPick(missions, fresh(), day).def.type !== 'tutorial', true);
});

test('generated missions are deterministic, in bounds and flyable by their loaner on every difficulty', async () => {
  const { generateMission } = await import('../src/game/generator.js');
  const worlds = ['moon', 'mars', 'asteroid', 'ocean', 'ice', 'venus', 'gas'].map(world);
  const types = new Set(); let n = 0;
  for (const w of worlds) for (let seed = 1; seed <= 40; seed++) for (const tier of [0, 1, 2]) {
    const g = generateMission({ world: w, seed, hoppers, difficulties: diffs, tier });
    assert.deepEqual(g, generateMission({ world: w, seed, hoppers, difficulties: diffs, tier }), 'deterministic');
    types.add(g.type); n++;
    const h = hoppers.find((x) => x.id === g.hopper);
    for (const d of Object.values(diffs)) assert.equal(P.flightProblem(h, g, w, d), null, `${g.id} ${d.name}`);
    for (const p of [g.start, g.pickup, g.target].filter(Boolean)) assert.ok(Math.hypot(p.x, p.z) < 800 && p.r >= 12, `${g.id} pad in range`);
    assert.ok(g.par.time > 60 && g.par.time < 600, `${g.id} par ${g.par.time}`);
    const pads = [g.start, g.pickup, g.target].filter(Boolean);
    for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) assert.ok(Math.hypot(pads[i].x - pads[j].x, pads[i].z - pads[j].z) > pads[i].r + pads[j].r + 60, `${g.id} pads apart`);
    assert.ok(g.title && g.briefing && g.i18n.fr.title);
  }
  assert.equal(types.size, 3, 'all mission types appear');
  assert.ok(n > 800);
});

test('replay ghost: recording interpolates, stores the best run only, and respects size limits', async () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
  const G = await import('../src/game/ghost.js');
  const { Vector3, Quaternion } = await import('../vendor/three/three.module.js');
  const f = { pos: new Vector3(), q: new Quaternion() };
  const rec = new G.Recorder();
  for (let i = 0; i < 600; i++) { f.pos.set(i * 0.1, 10, -i * 0.05); rec.step(f, 1 / 120); }   // 5 s
  const run = rec.result({ score: 900, hopper: 'scout' });
  assert.ok(run.d.length / 7 >= 25 && run.d.length / 7 <= 27, `samples ${run.d.length / 7}`);
  const track = new G.GhostTrack(run), p = new Vector3(), q = new Quaternion();
  assert.ok(track.at(2.5, p, q));
  assert.ok(Math.abs(p.x - 30) < 1 && Math.abs(p.y - 10) < 0.1, `${p.x} ${p.y}`);
  assert.ok(track.at(99, p, q), 'past the end holds the last pose');
  assert.equal(G.saveGhost('m1', run), true);
  assert.equal(G.saveGhost('m1', { ...run, score: 800 }), false, 'worse run does not replace');
  assert.equal(G.saveGhost('m1', { ...run, score: 1200 }), true);
  assert.equal(G.loadGhost('m1').score, 1200);
  assert.equal(G.loadGhost('nope'), null);
  const huge = { ...run, d: new Array(30000).fill(123456) };
  assert.equal(G.saveGhost('m2', huge), false, 'oversized ghost refused');
  const r2 = new G.Recorder(); r2.full = true; assert.equal(r2.result({}), null);
  store['hopper.ghosts.v1'] = '{not json'; assert.equal(G.loadGhost('m1'), null, 'corrupt storage is tolerated');
});
