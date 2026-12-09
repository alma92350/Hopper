import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// minimal browser stubs so controls.js can be constructed under Node
const listeners = {};
globalThis.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
let pad = null;
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
Object.defineProperty(globalThis, 'document', { value: { documentElement: {} }, configurable: true });
const { Controls, DEFAULT_KEYS } = await import('../src/input/controls.js');
const i18n = await import('../src/core/i18n.js');
await import('../src/core/lang-fr.js');
const { Music } = await import('../src/audio/music.js');

const key = (type, code, extra = {}) => listeners[type].forEach((fn) => fn({ code, repeat: false, preventDefault() {}, ...extra }));
const J = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const padOf = (axes, buttons = {}) => ({ connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: !!buttons[i], value: buttons[i] || 0 })) });

test('default keys drive the axes; releasing clears them', () => {
  const c = new Controls();
  key('keydown', 'KeyW'); key('keydown', 'KeyD'); key('keydown', 'Space');
  assert.deepEqual([c.state.pitch, c.state.roll, c.state.thrust], [1, 1, 1]);
  key('keyup', 'KeyW'); key('keyup', 'KeyD'); key('keyup', 'Space');
  assert.deepEqual([c.state.pitch, c.state.roll, c.state.thrust], [0, 0, 0]);
});

test('remapped keys work, old keys stop working, one-shot actions follow bindings', () => {
  const c = new Controls({ pitchDown: 'KeyI', assist: 'KeyG' });
  key('keydown', 'KeyW'); assert.equal(c.state.pitch, 0); key('keyup', 'KeyW');
  key('keydown', 'KeyI'); assert.equal(c.state.pitch, 1); key('keyup', 'KeyI');
  let n = 0; c.on('assist', () => n++);
  key('keydown', 'KeyF'); assert.equal(n, 0);
  key('keydown', 'KeyG'); assert.equal(n, 1);
});

test('capture hands the next key to the callback and does not reach the game', () => {
  const c = new Controls(); let got = null, fired = 0;
  c.on('assist', () => fired++);
  c.capture((code) => { got = code; });
  key('keydown', 'KeyF');
  assert.equal(got, 'KeyF'); assert.equal(fired, 0);
  key('keydown', 'KeyF'); assert.equal(fired, 1, 'back to normal afterwards');
});

test('gamepad: sticks, triggers, deadzone and edge-triggered buttons', () => {
  const c = new Controls();
  pad = padOf([0.05, -0.05, 0.0, 0]);                 // inside the deadzone
  assert.deepEqual([c.state.roll, c.state.pitch, c.state.yaw], [0, -0, 0].map((v) => v + 0));
  pad = padOf([1, -1, 1, 0], { 7: 1 });               // roll right, stick forward, yaw right, RT
  const s = c.state;
  assert.equal(s.roll, 1); assert.equal(s.pitch, 1); assert.equal(s.yaw, -1); assert.equal(s.thrust, 1);
  pad = padOf([0, 0, 0, 0], { 6: 0.5 }); assert.equal(c.state.thrust, -0.5);
  let n = 0; c.on('assist', () => n++);
  pad = padOf([0, 0, 0, 0], { 3: 1 }); c.poll(); c.poll();   // held across two frames
  assert.equal(n, 1, 'fires once per press');
  pad = padOf([0, 0, 0, 0]); c.poll(); pad = padOf([0, 0, 0, 0], { 3: 1 }); c.poll();
  assert.equal(n, 2);
  pad = null;
});

test('every action has an English label and a French label', () => {
  for (const a of Object.keys(DEFAULT_KEYS)) assert.ok(i18n.EN[`act.${a}`], a);
  i18n.setLang('fr');
  for (const a of Object.keys(DEFAULT_KEYS)) assert.notEqual(i18n.t(`act.${a}`), `act.${a}`);
  i18n.setLang('en');
});

test('French covers every English UI key, and every mission has French text', () => {
  i18n.setLang('fr');
  const missing = Object.keys(i18n.EN).filter((k) => i18n.t(k) === i18n.EN[k] && !/^(menu\.missions|menu\.hangar|set\.audio|debrief\.menu|hangar\.max)$/.test(k) && !/^act\.(pause)$/.test(k));
  assert.deepEqual(missing, [], 'untranslated: ' + missing.join(', '));
  for (const id of J('../data/missions/index.json')) {
    const m = J(`../data/missions/${id}.json`);
    assert.ok(i18n.loc(m, 'title') !== m.title && i18n.loc(m, 'briefing') !== m.briefing, `${id} lacks FR text`);
  }
  i18n.setLang('en');
  assert.equal(i18n.loc(J('../data/missions/moon-01.json'), 'title'), 'First Hop');
  assert.equal(i18n.t('no.such.key'), 'no.such.key');
});

test('music: scales produce rising, in-range frequencies for every world', () => {
  const m = Object.create(Music.prototype);
  for (const id of J('../data/worlds/index.json')) {
    const mu = J(`../data/worlds/${id}.json`).music;
    assert.ok(mu && mu.root > 30 && mu.root < 200, id);
    const f = [0, 1, 2, 3, 4].map((d) => m.freq(mu.root, mu.scale, d));
    for (let i = 1; i < f.length; i++) assert.ok(f[i] > f[i - 1], `${id} ascending`);
    assert.ok(f[0] >= mu.root * 0.99 && m.freq(mu.root, mu.scale, 0, 2) === mu.root * 4);
  }
});

test('touch input merges with keyboard: strongest axis wins, buttons OR together', () => {
  const c = new Controls();
  c.touch = { roll: 0.6, pitch: -0.4, yaw: 0, thrust: 1, full: false, cut: true };
  let s = c.state;
  assert.equal(s.roll, 0.6); assert.equal(s.pitch, -0.4); assert.equal(s.thrust, 1); assert.equal(s.cut, true);
  listeners.keydown.forEach((fn) => fn({ code: DEFAULT_KEYS.rollLeft, preventDefault() {}, repeat: false }));
  s = c.state; assert.equal(s.roll, -1, 'keyboard full deflection beats a partial touch');
  listeners.keyup.forEach((fn) => fn({ code: DEFAULT_KEYS.rollLeft }));
});
