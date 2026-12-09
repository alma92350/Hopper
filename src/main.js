import * as THREE from 'three';
import { Flight } from './physics/flight.js';
import { Mission } from './game/mission.js';
import { createTerrain } from './world/terrain.js';
import { buildWorld, Dust } from './render/world.js';
import { Controls } from './input/controls.js';
import { hud } from './ui/hud.js';
import { Sound } from './audio/engine.js';
import { Rain, Lightning, GeyserView } from './render/weather.js';
import { createGeysers } from './game/geysers.js';
import * as store from './core/storage.js';

const $ = (id) => document.getElementById(id);
$('ver').textContent = document.querySelector('meta[name=version]')?.content || 'dev';

const canvas = $('game');
const gl = canvas.getContext('webgl2');
if (!gl) { $('nogl').hidden = false; throw new Error('WebGL2 unavailable'); }

const V = new URL(import.meta.url).search; // ?v=<sha> on the deployed site, empty locally
const json = (p) => fetch(p + V).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
const cache = new Map();
const data = (kind, id) => {
  const k = `${kind}/${id}`;
  if (!cache.has(k)) cache.set(k, json(`./data/${kind}/${id}.json`));
  return cache.get(k);
};
const [difficulties, missionIds] = await Promise.all([json('./data/difficulty.json'), json('./data/missions/index.json')]);
const missions = await Promise.all(missionIds.map((id) => data('missions', id)));

// ---- renderer / scene ----
const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 60000);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// The loaded mission: its world, hopper, terrain and scene. Rebuilt only when the mission changes.
let ctx = null; // { def, world, hopper, terrain, scene, dust }
async function loadMission(def) {
  if (ctx?.def === def) return ctx;
  const [world, hopper] = await Promise.all([data('worlds', def.world), data('hoppers', def.hopper)]);
  if (ctx) ctx.scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  const pads = [{ ...def.start, role: 'start' }, ...(def.pickup ? [{ ...def.pickup, role: 'pickup' }] : []), { ...def.target, role: 'target' }];
  const terrain = createTerrain(world.terrain, pads);
  const scene = new THREE.Scene();
  const built = buildWorld(scene, world, terrain, pads);
  const geysers = def.hazards?.geysers
    ? createGeysers({ terrain, seed: world.terrain.seed, count: def.hazards.geysers, start: def.start, target: def.target, pads })
    : null;
  const wx = world.weather;
  ctx = {
    def, world, hopper, terrain, scene, sky: built.sky, spin: built.spin, water: built.water, hemi: built.hemi, baseAmbient: built.baseAmbient,
    dust: new Dust(scene, world.dust.color),
    geysers, geyserView: geysers ? new GeyserView(scene, geysers) : null,
    rain: wx?.type === 'rain' ? new Rain(scene, wx.density) : null,
    lightning: wx?.lightning ? new Lightning(wx.lightning, world.terrain.seed) : null,
  };
  return ctx;
}

// ---- game state ----
const controls = new Controls();
const save = store.load();
let sound = null;
let difficultyKey = save.settings.difficulty in difficulties ? save.settings.difficulty : 'cadet';
let flight, mission, selected = save.missions['tut-01'] ? missions.find((m) => m.id !== 'tut-01') : missions[0];
let lastStep = 0, prevGeyser = null;
let screen = 'menu'; // menu | flying | paused | debrief

function showScreen(name) {
  screen = name;
  $('menu').hidden = name !== 'menu';
  $('pause').hidden = name !== 'paused';
  $('debrief').hidden = name !== 'debrief';
  hud.show(name === 'flying' || name === 'paused');
  $('cockpit').hidden = name === 'menu';
}

function startMission() {
  const diff = difficulties[difficultyKey], { def, world, hopper, terrain } = ctx;
  flight = new Flight({ hopper, world, difficulty: diff, terrain });
  const s = def.start, t = def.pickup || def.target;
  flight.reset(s.x, s.z, Math.atan2(-(t.x - s.x), -(t.z - s.z)));
  flight.extraAccel = ctx.geysers ? (p, tt) => ctx.geysers.accelAt(p.x, p.y, p.z, tt) : null;
  prevGeyser = null;
  if (def.fuelScale) flight.fuel = flight.fuel0 = flight.fuel * def.fuelScale;
  lastStep = 0;
  mission = new Mission(def, diff, hopper);
  window.__hopper = { flight, mission, terrain, geysers: ctx.geysers }; // handy for tests and tinkering
  showScreen('flying');
}

// ---- menu ----
const MEDAL = { none: '', bronze: ' \u00b7 bronze', silver: ' \u00b7 silver', gold: ' \u00b7 GOLD' };
async function renderMenu() {
  const def = selected, rec = save.missions[def.id];
  const list = $('m-list'); list.innerHTML = '';
  for (const m of missions) {
    const b = document.createElement('button');
    const r = save.missions[m.id];
    b.className = 'ghost mcard' + (m === def ? ' sel' : '');
    b.innerHTML = `${m.title.toUpperCase()}<small>${m.world} \u00b7 ${m.hopper}${r ? ` \u00b7 best ${r.best}${MEDAL[r.medal]}` : ''}</small>`;
    b.onclick = () => { selected = m; sound?.click(); renderMenu(); };
    list.append(b);
  }
  const launch = $('launch'); launch.disabled = true; launch.textContent = 'LOADING...';
  const c = await loadMission(def);
  if (def !== selected) return; // selection changed while loading
  launch.disabled = false; launch.textContent = 'LAUNCH';
  $('m-title').textContent = def.title.toUpperCase();
  $('m-brief').textContent = def.briefing;
  $('m-meta').textContent = `${c.world.name} \u00b7 ${c.hopper.name} \u00b7 g ${c.world.gravity} m/s\u00b2` + (c.world.atmosphere.surfaceDensity ? ' \u00b7 atmosphere + wind' : ' \u00b7 vacuum') + (rec ? ` \u00b7 best ${rec.best}${MEDAL[rec.medal]}` : '');
  const box = $('m-diff'); box.innerHTML = '';
  for (const [k, d] of Object.entries(difficulties)) {
    const b = document.createElement('button');
    b.textContent = d.name.toUpperCase(); b.className = 'ghost' + (k === difficultyKey ? ' sel' : '');
    b.onclick = () => { difficultyKey = k; save.settings.difficulty = k; store.save(save); sound?.click(); renderMenu(); };
    box.append(b);
  }
  $('m-blurb').textContent = difficulties[difficultyKey].blurb;
}
function gesture() { if (!sound) sound = new Sound(); sound.resume(); }
$('launch').onclick = () => { if (!ctx || ctx.def !== selected) return; gesture(); sound.click(); startMission(); };
$('resume').onclick = () => togglePause();
$('quit').onclick = () => { renderMenu(); showScreen('menu'); };
$('retry').onclick = () => { gesture(); startMission(); };
$('tomenu').onclick = () => { renderMenu(); showScreen('menu'); };

function togglePause() {
  if (screen === 'flying') showScreen('paused'); else if (screen === 'paused') showScreen('flying');
}
controls.on('Escape', togglePause);
controls.on('KeyP', togglePause);
controls.on('KeyF', () => { if (screen === 'flying') flight.assist = (flight.assist + 1) % 3; });
controls.on('KeyR', () => { if (screen === 'flying' || screen === 'debrief') startMission(); });
controls.on('KeyM', () => { if (sound) sound.setVolume(sound.master.gain.value > 0 ? 0 : 0.7); });
controls.on('Enter', () => { if (screen === 'menu' && !$('launch').disabled) $('launch').click(); });

// ---- debrief ----
function debrief() {
  const ok = mission.state === 'success';
  const tut = ctx.def.type === 'tutorial';
  $('d-title').textContent = ok ? (tut ? 'FLIGHT SCHOOL COMPLETE' : 'TOUCHDOWN') : 'MISSION FAILED';
  $('d-title').className = ok ? 'win' : 'lose';
  $('d-reason').textContent = ok ? (tut ? 'You can fly. Try the real missions next.' : 'Smooth landing. Mission control is delighted.') : mission.failReason;
  const rows = [];
  if (ok) {
    const r = mission.result, t = mission.lastTouch;
    rows.push(['Touchdown speed', `${t.vV.toFixed(2)} m/s (${t.quality})`], ['Time', `${mission.time.toFixed(0)} s`],
      ['Fuel left', `${(100 * flight.fuel / flight.fuel0).toFixed(0)} %`], ['Landing', r.parts.landing], ['Softness', r.parts.softness],
      ['Fuel bonus', r.parts.fuel], ['Time bonus', r.parts.time], ['Perfect bonus', r.parts.perfect],
      [`Difficulty ×${r.multiplier}`, ''], ['SCORE', r.score]);
    const rec = store.recordResult(save, ctx.def.id, difficultyKey, r.score, r.medal);
    $('d-medal').textContent = `Medal: ${r.medal.toUpperCase()}  ·  Best: ${rec.best}`;
  } else {
    rows.push(['Time', `${mission.time.toFixed(0)} s`]);
    $('d-medal').textContent = '';
    store.recordResult(save, ctx.def.id, difficultyKey, 0, 'none');
  }
  $('d-table').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  sound?.[ok ? 'success' : 'fail']();
  showScreen('debrief');
}

// ---- main loop (fixed 120 Hz physics) ----
const STEP = 1 / 120;
let last = performance.now(), acc = 0, shake = 0;
const camQ = new THREE.Quaternion(), tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3);
const up = new THREE.Vector3(), ZERO = new THREE.Vector3();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (screen === 'flying') {
    acc += dt;
    const input = controls.state;
    let n = 0;
    while (acc >= STEP && n++ < 20) {
      flight.step(STEP, input);
      const hadTouch = flight.events.some((e) => e.type === 'touchdown');
      const hadCrash = flight.events.some((e) => e.type === 'crash');
      if (hadTouch) sound?.touchdown(flight.lastImpact.quality === 'hard');
      if (hadCrash) sound?.crash();
      mission.update(flight, STEP, input);
      if (mission.tutorial && mission.tutorial.index !== lastStep) { lastStep = mission.tutorial.index; if (mission.state === 'active') sound?.success(); }
      acc -= STEP;
      if (mission.state !== 'active') { debrief(); break; }
    }
    ctx.dust.update(dt, flight, ctx.terrain);
    const air = Math.hypot(flight.vel.x - flight.windX, flight.vel.y, flight.vel.z - flight.windZ);
    sound?.update(flight.throttle, Math.abs(input.pitch) + Math.abs(input.roll) + Math.abs(input.yaw), flight.density(), dt, air);
  }
  if (flight && screen !== 'menu') {
    shake = flight.throttle * (flight.grounded ? 0.004 : 0.008);
    up.set(0, 1, 0).applyQuaternion(flight.q);
    camera.position.copy(flight.pos).addScaledVector(up, 0.9);
    camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake;
    camera.quaternion.copy(camQ.copy(flight.q).multiply(tiltQ));
    let extra = '';
    const tm = ctx.terrain;
    if (tm.seaLevel !== null && !flight.grounded && flight.agl < 40 && tm.heightAt(flight.pos.x, flight.pos.z) < tm.seaLevel) extra = 'NO LANDING: WATER';
    if (ctx.geysers && screen === 'flying') {
      const al = ctx.geysers.nearestAlert(flight.pos.x, flight.pos.z, flight.time);
      if (al && !extra) extra = al.state === 'active' ? 'GEYSER ERUPTING' : 'GEYSER WARNING';
      if (al?.state === 'active' && prevGeyser !== 'active') sound?.hiss();
      prevGeyser = al?.state ?? null;
    }
    hud.update(flight, mission, camera, THREE.Vector3, screen === 'flying' ? sound : null, extra);
  } else if (ctx) {
    const { terrain, def } = ctx; // menu backdrop
    camera.position.set(def.start.x - 60, terrain.heightAt(def.start.x - 60, def.start.z + 80) + 25, def.start.z + 80);
    camera.lookAt(def.target.x, 40, def.target.z);
  }
  if (ctx) {
    const live = flight && screen !== 'menu';
    const tNow = live ? flight.time : now / 1000;
    ctx.sky.rotation.y = tNow * ctx.spin;
    if (ctx.water) ctx.water.material.uniforms.time.value = tNow;
    ctx.geyserView?.update(tNow);
    if (ctx.rain) ctx.rain.update(dt, camera.position, live ? flight.vel : ZERO, live ? flight.windX : 4, live ? flight.windZ : 4);
    if (ctx.lightning && screen !== 'paused') {
      const l = ctx.lightning.update(dt);
      $('flash').style.opacity = (l.flash * 0.35).toFixed(2);
      ctx.hemi.intensity = ctx.baseAmbient * (1 + l.flash * 4);
      if (l.thunder && live) sound?.thunder();
    }
    renderer.render(ctx.scene, camera);
  }
}
renderer.setAnimationLoop(frame);

showScreen('menu');
renderMenu();
