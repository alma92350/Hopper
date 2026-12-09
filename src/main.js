import { recordDaily } from './game/daily.js?v=c124228';
import * as THREE from 'three';
import { Flight } from './physics/flight.js?v=c124228';
import { Mission } from './game/mission.js?v=c124228';
import { createTerrain } from './world/terrain.js?v=c124228';
import { buildWorld, Dust } from './render/world.js?v=c124228';
import { Controls } from './input/controls.js?v=c124228';
import { hud } from './ui/hud.js?v=c124228';
import { createMenus } from './ui/menus.js?v=c124228';
import { Sound } from './audio/engine.js?v=c124228';
import { Rain, Lightning, GeyserView } from './render/weather.js?v=c124228';
import { SkyFx } from './render/fx.js?v=c124228';
import { createTouch, isTouchDevice } from './input/touch.js?v=c124228';
import { Recorder, GhostTrack, loadGhost, saveGhost } from './game/ghost.js?v=c124228';
import { createGhostMesh } from './render/ghost.js?v=c124228';
import { createGeysers } from './game/geysers.js?v=c124228';
import { Events, buildEvents, hashSeed } from './game/events.js?v=c124228';
import * as P from './game/progression.js?v=c124228';
import * as store from './core/storage.js?v=c124228';
import { t, setLang, loc } from './core/i18n.js?v=c124228';
import './core/lang-fr.js';
import { Music } from './audio/music.js?v=c124228';
import { settingsPanel } from './ui/settings.js?v=c124228';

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
const [difficulties, missionIds, hopperIds, worldIds] = await Promise.all([
  json('./data/difficulty.json'), json('./data/missions/index.json'), json('./data/hoppers/index.json'), json('./data/worlds/index.json'),
]);
const [missions, hopperList, worldList] = await Promise.all([
  Promise.all(missionIds.map((id) => data('missions', id))),
  Promise.all(hopperIds.map((id) => data('hoppers', id))),
  Promise.all(worldIds.map((id) => data('worlds', id))),
]);
const missionById = Object.fromEntries(missions.map((m) => [m.id, m]));
const hopperById = Object.fromEntries(hopperList.map((h) => [h.id, h]));
const worldById = Object.fromEntries(worldList.map((w) => [w.id, w]));

// ---- renderer ----
const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 60000);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// The loaded mission scene. Rebuilt only when the mission changes.
let ctx = null;
async function loadMission(def) {
  if (ctx?.def === def) return ctx;
  const world = worldById[def.world];
  if (ctx) ctx.scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  const pads = [{ ...def.start, role: 'start' }, ...(def.pickup ? [{ ...def.pickup, role: 'pickup' }] : []), { ...def.target, role: 'target' }];
  const terrain = createTerrain(world.terrain, pads);
  const scene = new THREE.Scene();
  const built = buildWorld(scene, world, terrain, pads);
  const geysers = def.hazards?.geysers
    ? createGeysers({ terrain, seed: world.terrain.seed, count: def.hazards.geysers, start: def.start, target: def.target, pads })
    : null;
  const wx = world.weather;
  music?.setWorld(world.music);
  ctx = {
    def, world, terrain, scene, sky: built.sky, spin: built.spin, water: built.water, hemi: built.hemi, baseAmbient: built.baseAmbient,
    dust: new Dust(scene, world.dust.color), fx: new SkyFx(scene),
    geysers, geyserView: geysers ? new GeyserView(scene, geysers) : null,
    rain: wx?.type === 'rain' ? new Rain(scene, wx.density) : null,
    lightning: wx?.lightning ? new Lightning(wx.lightning, world.terrain.seed) : null,
  };
  return ctx;
}

// ---- state ----
const save = store.load();
const S = save.settings;
let touch = null;
const controls = new Controls(S.keys);
if (isTouchDevice() || new URLSearchParams(location.search).has('touch')) { touch = createTouch(controls); touch.enable(); }
const persist = () => store.save(save);
let sound = null, music = null;
let flight, mission, events, hopperUsed, diffKey, runCount = 0;
let dailyRun = null;
let recorder = null, ghostTrack = null, ghostMesh = null, ghostPrev = null;
const _gp = new THREE.Vector3(), _gq = new THREE.Quaternion();
let screen = 'menu'; // menu | flying | paused | debrief
let lastStep = 0, prevGeyser = null, last = performance.now(), acc = 0;

function showScreen(name) {
  screen = name;
  $('menu').hidden = name !== 'menu';
  $('pause').hidden = name !== 'paused';
  $('debrief').hidden = name !== 'debrief';
  hud.show(name === 'flying' || name === 'paused');
  $('cockpit').hidden = name === 'menu';
  touch?.show(name === 'flying');
}
function gesture() {
  if (!sound) { sound = new Sound(); music = new Music(sound); applyAll(); music.setWorld(ctx?.world.music); }
  sound.resume();
}

// ---- settings -> live state ----
function applyAll() {
  setLang(S.lang);
  camera.fov = S.fov; camera.updateProjectionMatrix();
  $('hud').style.opacity = S.hudOpacity;
  document.body.toggleAttribute('data-cb', !!S.colorblind);
  document.body.toggleAttribute('data-rm', !!S.reducedMotion);
  $('fps').hidden = !S.showFps;
  controls.setBindings(S.keys);
  sound?.setVolume(S.master); music?.setVolume(S.music);
  setQualityMode();
  $('p-title').textContent = t('pause.title'); $('resume').textContent = t('pause.resume'); $('quit').textContent = t('pause.quit');
  $('retry').textContent = t('debrief.again'); $('tomenu').textContent = t('debrief.menu');
  $('keys-help').innerHTML = t('keys.help');
}

// ---- adaptive render quality ----
const BASE_PR = Math.min(devicePixelRatio, 2);
const LEVELS = [BASE_PR, BASE_PR * 0.8, BASE_PR * 0.65, BASE_PR * 0.5];
let qLevel = 0, qCool = 0, ema = 1 / 60, fpsTimer = 0;
function setQualityMode() {
  if (S.quality === 'high') qLevel = 0; else if (S.quality === 'low') qLevel = 2;
  renderer.setPixelRatio(LEVELS[qLevel]); resize();
}
function adaptQuality(dt) {
  ema = ema * 0.95 + dt * 0.05;
  qCool -= dt;
  if (S.quality !== 'auto' || screen !== 'flying' || qCool > 0) return;
  if (ema > 1 / 38 && qLevel < LEVELS.length - 1) { qLevel++; qCool = 3; renderer.setPixelRatio(LEVELS[qLevel]); resize(); }
  else if (ema < 1 / 57 && qLevel > 0) { qLevel--; qCool = 10; renderer.setPixelRatio(LEVELS[qLevel]); resize(); }
}

function startMission(def, hopperId, key, seedOverride, daily = null) {
  diffKey = key; dailyRun = daily;
  const diff = difficulties[key], { world, terrain } = ctx;
  const base = hopperById[hopperId];
  hopperUsed = save.owned.includes(hopperId) ? P.applyUpgrades(base, save.upgrades[hopperId]) : base;
  flight = new Flight({ hopper: hopperUsed, world, difficulty: diff, terrain });
  const s = def.start, tg = def.pickup || def.target;
  flight.reset(s.x, s.z, Math.atan2(-(tg.x - s.x), -(tg.z - s.z)));
  if (def.fuelScale) flight.fuel = flight.fuel0 = flight.fuel * def.fuelScale;
  flight.extraAccel = ctx.geysers ? (p, tt) => ctx.geysers.accelAt(p.x, p.y, p.z, tt) : null;
  mission = new Mission(def, diff, hopperUsed);
  runCount++;
  events = new Events(buildEvents({ world, difficulty: diff, seed: seedOverride ?? hashSeed(`${def.id}:${runCount}`), duration: def.par.time * 2.5 }));
  lastStep = 0; prevGeyser = null; acc = 0;
  // replay ghost: your best recorded run of this mission (not for generated or daily runs)
  if (ghostMesh) { ghostMesh.parent?.remove(ghostMesh); ghostMesh = null; }
  recorder = new Recorder();
  ghostPrev = def.generated || daily ? null : loadGhost(def.id);
  ghostTrack = ghostPrev ? new GhostTrack(ghostPrev) : null;
  if (ghostTrack) { ghostMesh = createGhostMesh(hopperUsed); ctx.scene.add(ghostMesh); }
  window.__hopper = { flight, mission, terrain, geysers: ctx.geysers, events, get ghost() { return ghostMesh; } };
  showScreen('flying');
}
const relaunch = () => { gesture(); startMission(ctx.def, hopperUsed.id, diffKey, dailyRun?.seed, dailyRun); };

// ---- menus ----
const menuApp = {
  save, persist, missions, missionById, hopperList, worlds: worldById, difficulties, t, sound: () => sound,
  initial: save.missions['tut-01'] ? missions.find((m) => m.id !== 'tut-01') : missions[0],
  load: loadMission,
  launch: ({ def, hopperId, diffKey: key, daily }) => { gesture(); sound.click(); startMission(def, hopperId, key, daily?.seed, daily); },
};
const menus = createMenus(menuApp);
menus.addPanel('settings', () => t('menu.settings'), settingsPanel({ app: menuApp, controls, apply: applyAll, rerender: () => menus.render() }));
applyAll();
$('resume').onclick = () => togglePause();
$('quit').onclick = () => { menus.render(); showScreen('menu'); };
$('retry').onclick = relaunch;
$('tomenu').onclick = () => { menus.render(); showScreen('menu'); };

function togglePause() {
  if (screen === 'flying') showScreen('paused'); else if (screen === 'paused') showScreen('flying');
}
controls.on('pause', togglePause);
controls.on('assist', () => { if (screen === 'flying') flight.assist = (flight.assist + 1) % 3; });
controls.on('restart', () => { if (screen === 'flying' || screen === 'debrief') relaunch(); });
controls.on('mute', () => { if (sound) sound.setVolume(sound.master.gain.value > 0 ? 0 : S.master); });
controls.on('enter', () => { if (screen === 'menu' && !$('launch').disabled) $('launch').click(); });

// ---- debrief ----
function debrief() {
  const def = ctx.def, ok = mission.state === 'success', tut = def.type === 'tutorial';
  $('d-title').textContent = ok ? (tut ? t('debrief.tut') : t('debrief.win')) : t('debrief.fail');
  $('d-title').className = ok ? 'win' : 'lose';
  $('d-reason').textContent = ok ? (tut ? 'You can fly. Try the real missions next.' : 'Smooth landing. Mission control is delighted.') : mission.failReason;
  const rows = [];
  $('d-credits').textContent = '';
  if (ok) {
    const r = mission.result, tch = mission.lastTouch;
    rows.push(['Hopper', hopperUsed.name], ['Touchdown speed', `${tch.vV.toFixed(2)} m/s (${tch.quality})`], ['Time', `${mission.time.toFixed(0)} s`],
      ['Fuel left', `${(100 * flight.fuel / flight.fuel0).toFixed(0)} %`], ['Landing', r.parts.landing], ['Softness', r.parts.softness],
      ['Fuel bonus', r.parts.fuel], ['Time bonus', r.parts.time], ['Perfect bonus', r.parts.perfect],
      ...(r.parts.accuracy ? [['Accuracy bonus', r.parts.accuracy]] : []), ...(r.parts.cargo ? [['Cargo bonus', r.parts.cargo]] : []),
      [`Difficulty ×${r.multiplier}`, ''], ['SCORE', r.score]);
    // generated contracts are not stored in the save (one per seed); they pay half credits so they cannot be farmed
    // replay ghost: keep the best-scoring run of each mission
    if (!def.generated && !dailyRun) {
      const run = recorder.result({ score: r.score, hopper: hopperUsed.id, diff: diffKey });
      const beat = !ghostPrev || r.score > ghostPrev.score;
      if (ghostPrev) rows.push(['Ghost run', `${ghostPrev.time.toFixed(0)} s · ${ghostPrev.score}${beat ? '  (beaten!)' : ''}`]);
      if (beat && saveGhost(def.id, run)) rows.push(['New ghost saved', '']);
    }
    const { rec, previousMedal } = def.generated ? { rec: { best: r.score }, previousMedal: 'none' } : store.recordResult(save, def.id, diffKey, r.score, r.medal);
    const credits = def.generated ? Math.round(P.creditsFor(r.score, r.medal, 'none') / 2) : P.creditsFor(r.score, r.medal, previousMedal);
    save.credits += credits;
    if (dailyRun) { const d = recordDaily(save, dailyRun.key, r.score, r.medal); rows.push(['Daily best', d.best]); }
    persist();
    $('d-medal').textContent = `Medal: ${r.medal.toUpperCase()}  ·  Best: ${rec.best}`;
    $('d-credits').textContent = `+${credits} ${t('debrief.credits')}  (${t('debrief.balance')} ${save.credits})`;
  } else {
    rows.push(['Time', `${mission.time.toFixed(0)} s`]);
    $('d-medal').textContent = '';
    if (!def.generated) store.recordResult(save, def.id, diffKey, 0, 'none');
  }
  $('d-table').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  sound?.[ok ? 'success' : 'fail']();
  showScreen('debrief');
}

// ---- main loop (fixed 120 Hz physics) ----
const STEP = 1 / 120;
const camQ = new THREE.Quaternion(), tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3);
const up = new THREE.Vector3(), ZERO = new THREE.Vector3();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  controls.poll();
  adaptQuality(dt);
  fpsTimer += dt;
  if (fpsTimer > 0.5) { fpsTimer = 0; if (S.showFps) $('fps').textContent = `${Math.round(1 / ema)} fps \u00b7 q${qLevel}`; }
  if (screen === 'flying') {
    acc += dt;
    const input = controls.state;
    let n = 0;
    while (acc >= STEP && n++ < 20) {
      flight.step(STEP, input);
      recorder.step(flight, STEP);
      for (const sp of events.update(flight)) {
        if (sp.type === 'meteor') ctx.fx.meteor(camera.position); else { ctx.fx.ufo(camera.position); sound?.hiss(); }
      }
      if (flight.events.some((e) => e.type === 'touchdown')) sound?.touchdown(flight.lastImpact.quality === 'hard');
      if (flight.events.some((e) => e.type === 'crash')) sound?.crash();
      mission.update(flight, STEP, input);
      if (mission.tutorial && mission.tutorial.index !== lastStep) { lastStep = mission.tutorial.index; if (mission.state === 'active') sound?.success(); }
      acc -= STEP;
      if (mission.state !== 'active') { debrief(); break; }
    }
    ctx.dust.update(dt, flight, ctx.terrain);
    ctx.fx.update(dt);
    if (ghostMesh) {
      const on = S.showGhost !== false && ghostTrack.at(recorder.t, _gp, _gq);
      ghostMesh.visible = !!on && _gp.distanceTo(flight.pos) > 4;
      if (on) { ghostMesh.position.copy(_gp); ghostMesh.quaternion.copy(_gq); }
    }
    const air = Math.hypot(flight.vel.x - flight.windX, flight.vel.y, flight.vel.z - flight.windZ);
    sound?.update(flight.throttle, Math.abs(input.pitch) + Math.abs(input.roll) + Math.abs(input.yaw), flight.density(), dt, air);
  }
  if (flight && screen !== 'menu') {
    const shake = S.reducedMotion ? 0 : flight.throttle * (flight.grounded ? 0.004 : 0.008);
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
    if (!extra) extra = events.alert;
    music?.setDuck(!!extra);
    $('radio').textContent = events.radio?.text ?? '';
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
      const fl = S.reducedMotion ? 0 : l.flash;
      $('flash').style.opacity = (fl * 0.35).toFixed(2);
      ctx.hemi.intensity = ctx.baseAmbient * (1 + fl * 4);
      if (l.thunder && live) sound?.thunder();
    }
    renderer.render(ctx.scene, camera);
  }
}
renderer.setAnimationLoop(frame);

showScreen('menu');
menus.render();
