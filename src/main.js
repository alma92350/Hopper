import * as THREE from 'three';
import { makeNoise2D, fbm } from './core/noise.js';
import { Controls } from './input/controls.js';

const VERSION = document.querySelector('meta[name=version]')?.content || 'dev';
document.getElementById('ver').textContent = VERSION;

const canvas = document.getElementById('game');
const gl = canvas.getContext('webgl2');
if (!gl) {
  document.getElementById('nogl').hidden = false;
  throw new Error('WebGL2 unavailable');
}

const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b6d8);
scene.fog = new THREE.Fog(0x87b6d8, 200, 1500);

const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 3000);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x4a3b2a, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(300, 500, 200);
scene.add(sun);

// ---- Terrain: heightmap from seeded fBm noise (single patch for M0) ----
const SEED = 1337;
const noise = makeNoise2D(SEED);
const heightAt = (x, z) => 60 * fbm(noise, x * 0.003, z * 0.003, 5);

const SIZE = 4000, SEG = 200;
const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
geo.rotateX(-Math.PI / 2);
const pos = geo.attributes.position;
const colors = new Float32Array(pos.count * 3);
const c = new THREE.Color();
for (let i = 0; i < pos.count; i++) {
  const h = heightAt(pos.getX(i), pos.getZ(i));
  pos.setY(i, h);
  c.setHSL(0.08 + h * 0.0006, 0.35, 0.28 + Math.min(0.3, Math.max(0, h) * 0.004));
  colors.set([c.r, c.g, c.b], i * 3);
}
geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
geo.computeVertexNormals();
scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

// ---- Flying camera (placeholder for the M1 flight model) ----
camera.position.set(0, heightAt(0, 0) + 30, 0);
const controls = new Controls(canvas, document.getElementById('start'));
const vel = new THREE.Vector3();
const fwd = new THREE.Vector3(), right = new THREE.Vector3();

function update(dt) {
  const k = controls.state;
  camera.rotation.y -= k.lookX * 0.0022;
  camera.rotation.x = Math.max(-1.5, Math.min(1.5, camera.rotation.x - k.lookY * 0.0022));
  camera.rotation.y += (k.yaw) * dt * 1.5;
  controls.consumeLook();

  camera.getWorldDirection(fwd);
  right.crossVectors(fwd, camera.up).normalize();
  const speed = 40;
  vel.set(0, 0, 0)
    .addScaledVector(fwd, k.pitch * speed)
    .addScaledVector(right, k.roll * speed);
  vel.y += k.thrust * speed;
  camera.position.addScaledVector(vel, dt);
  const floor = heightAt(camera.position.x, camera.position.z) + 2;
  if (camera.position.y < floor) camera.position.y = floor;
}

// ---- Loop & FPS ----
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const fpsEl = document.getElementById('fps');
const readout = document.getElementById('readout');
let last = performance.now(), frames = 0, acc = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  update(dt);
  renderer.render(scene, camera);
  frames++; acc += dt;
  if (acc >= 0.5) {
    fpsEl.textContent = `${Math.round(frames / acc)} fps`;
    frames = 0; acc = 0;
    const p = camera.position;
    readout.textContent = `alt ${(p.y - heightAt(p.x, p.z)).toFixed(0)} m`;
  }
});
