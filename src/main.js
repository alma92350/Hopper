import * as THREE from 'three';
import { Flight } from './physics/flight.js';
import { Mission } from './game/mission.js';
import { createTerrain } from './world/terrain.js';
import { buildWorld, Dust } from './render/world.js';
import { Controls } from './input/controls.js';
import { hud } from './ui/hud.js';
import { Sound } from './audio/engine.js';
import * as store from './core/storage.js';

const $ = (id) => document.getElementById(id);
$('ver').textContent = document.querySelector('meta[name=version]')?.content || 'dev';

const canvas = $('game');
const gl = canvas.getContext('webgl2');
if (!gl) { $('nogl').hidden = false; throw new Error('WebGL2 unavailable'); }

const V = new URL(import.meta.url).search; // ?v=<sha> on the deployed site, empty locally
const json = (p) => fetch(p + V).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
const [world, hopper, difficulties, missionDef] = await Promise.all([
  json('./data/worlds/moon.json'), json('./data/hoppers/scout.json'),
  json('./data/difficulty.json'), json('./data/missions/moon-01.json'),
]);

// ---- renderer / scene ----
const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 60000);
const pads = [missionDef.start, missionDef.target];
const terrain = createTerrain(world.terrain, pads);
buildWorld(scene, world, terrain, pads);
const dust = new Dust(scene);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---- game state ----
const controls = new Controls();
const save = store.load();
let sound = null;
let difficultyKey = save.settings.difficulty in difficulties ? save.settings.difficulty : 'cadet';
let flight, mission;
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
  const diff = difficulties[difficultyKey];
  flight = new Flight({ hopper, world, difficulty: diff, terrain });
  const s = missionDef.start, t = missionDef.target;
  flight.reset(s.x, s.z, Math.atan2(-(t.x - s.x), -(t.z - s.z)));
  mission = new Mission(missionDef, diff, hopper);
  window.__hopper = { flight, mission, terrain }; // handy for tests and tinkering
  showScreen('flying');
}

// ---- menu ----
function renderMenu() {
  $('m-title').textContent = missionDef.title.toUpperCase();
  $('m-brief').textContent = missionDef.briefing;
  const rec = save.missions[missionDef.id];
  $('m-meta').textContent = `${world.name} · ${hopper.name} · g ${world.gravity} m/s²` + (rec ? ` · best ${rec.best} (${rec.medal})` : '');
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
$('launch').onclick = () => { gesture(); sound.click(); startMission(); };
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
controls.on('Enter', () => { if (screen === 'menu') $('launch').click(); });

// ---- debrief ----
function debrief() {
  const ok = mission.state === 'success';
  $('d-title').textContent = ok ? 'TOUCHDOWN' : 'MISSION FAILED';
  $('d-title').className = ok ? 'win' : 'lose';
  $('d-reason').textContent = ok ? 'Smooth landing. Mission control is delighted.' : mission.failReason;
  const rows = [];
  if (ok) {
    const r = mission.result, t = mission.lastTouch;
    rows.push(['Touchdown speed', `${t.vV.toFixed(2)} m/s (${t.quality})`], ['Time', `${mission.time.toFixed(0)} s`],
      ['Fuel left', `${(100 * flight.fuel / flight.fuel0).toFixed(0)} %`], ['Landing', r.parts.landing], ['Softness', r.parts.softness],
      ['Fuel bonus', r.parts.fuel], ['Time bonus', r.parts.time], ['Perfect bonus', r.parts.perfect],
      [`Difficulty ×${r.multiplier}`, ''], ['SCORE', r.score]);
    const rec = store.recordResult(save, missionDef.id, difficultyKey, r.score, r.medal);
    $('d-medal').textContent = `Medal: ${r.medal.toUpperCase()}  ·  Best: ${rec.best}`;
  } else {
    rows.push(['Time', `${mission.time.toFixed(0)} s`]);
    $('d-medal').textContent = '';
    store.recordResult(save, missionDef.id, difficultyKey, 0, 'none');
  }
  $('d-table').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  sound?.[ok ? 'success' : 'fail']();
  showScreen('debrief');
}

// ---- main loop (fixed 120 Hz physics) ----
const STEP = 1 / 120;
let last = performance.now(), acc = 0, shake = 0;
const camQ = new THREE.Quaternion(), tiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3);
const up = new THREE.Vector3();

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
      mission.update(flight, STEP);
      acc -= STEP;
      if (mission.state !== 'active') { debrief(); break; }
    }
    dust.update(dt, flight, terrain);
    sound?.update(flight.throttle, Math.abs(input.pitch) + Math.abs(input.roll) + Math.abs(input.yaw), flight.density(), dt);
  }
  if (flight) {
    shake = flight.throttle * (flight.grounded ? 0.004 : 0.008);
    up.set(0, 1, 0).applyQuaternion(flight.q);
    camera.position.copy(flight.pos).addScaledVector(up, 0.9);
    camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake;
    camera.quaternion.copy(camQ.copy(flight.q).multiply(tiltQ));
    if (screen !== 'menu') hud.update(flight, mission, camera, THREE.Vector3, screen === 'flying' ? sound : null);
  } else {
    camera.position.set(-60, terrain.heightAt(-60, 80) + 25, 80);
    camera.lookAt(missionDef.target.x, 40, missionDef.target.z);
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);

renderMenu();
showScreen('menu');
