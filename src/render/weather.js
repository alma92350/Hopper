import * as THREE from 'three';
import { mulberry32 } from '../core/noise.js?v=c124228';

function softDot() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const c = cv.getContext('2d'), g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(cv);
}

// Rain streaks in a box around the camera. Streaks lean with the hopper's own motion.
export class Rain {
  constructor(scene, density = 0.6, count = 1400) {
    this.n = Math.round(count * Math.min(1, density) + 200);
    this.W = 90; this.H = 60;
    this.drops = new Float32Array(this.n * 3);
    const rnd = mulberry32(99);
    for (let i = 0; i < this.n; i++) this.drops.set([(rnd() - 0.5) * this.W, (rnd() - 0.5) * this.H, (rnd() - 0.5) * this.W], i * 3);
    this.pos = new Float32Array(this.n * 6);
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbcd4ea, transparent: true, opacity: 0.45, depthWrite: false, fog: false }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }

  update(dt, cam, vel, windX, windZ) {
    const fall = 32, d = this.drops, W = this.W, H = this.H;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      d[j] += (windX * 0.6 - vel.x) * dt; d[j + 1] += (-fall - vel.y) * dt; d[j + 2] += (windZ * 0.6 - vel.z) * dt;
      if (d[j] > W / 2) d[j] -= W; else if (d[j] < -W / 2) d[j] += W;
      if (d[j + 2] > W / 2) d[j + 2] -= W; else if (d[j + 2] < -W / 2) d[j + 2] += W;
      if (d[j + 1] < -H / 2) d[j + 1] += H; else if (d[j + 1] > H / 2) d[j + 1] -= H;
      const k = i * 6, x = cam.x + d[j], y = cam.y + d[j + 1], z = cam.z + d[j + 2];
      const rx = windX * 0.6 - vel.x, ry = -fall - vel.y, rz = windZ * 0.6 - vel.z, l = 0.05;
      this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
      this.pos[k + 3] = x - rx * l; this.pos[k + 4] = y - ry * l; this.pos[k + 5] = z - rz * l;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

// Random lightning flashes with a delayed thunder. Purely visual/audio: always harmless.
export class Lightning {
  constructor(meanInterval, seed = 5) {
    this.rnd = mulberry32(seed); this.mean = meanInterval;
    this.t = 0; this.next = 4 + this.rnd() * meanInterval * 0.5;
    this.flash = 0; this.queue = []; this.pendingThunder = [];
  }

  // returns { flash: 0..1, thunder: bool }
  update(dt) {
    this.t += dt;
    if (this.t >= this.next) {
      this.flash = 1;
      this.queue.push(this.t + 0.09 + this.rnd() * 0.08); // a quick second flicker
      this.pendingThunder.push(this.t + 0.4 + this.rnd() * 2.4);
      this.next = this.t + this.mean * (0.5 + this.rnd());
    }
    if (this.queue.length && this.t >= this.queue[0]) { this.queue.shift(); this.flash = Math.max(this.flash, 0.8); }
    this.flash = Math.max(0, this.flash - dt * 5);
    let thunder = false;
    if (this.pendingThunder.length && this.t >= this.pendingThunder[0]) { this.pendingThunder.shift(); thunder = true; }
    return { flash: this.flash, thunder };
  }
}

// Visible geyser plumes driven by game/geysers.js
export class GeyserView {
  constructor(scene, geysers) {
    this.g = geysers; this.items = [];
    const geo = new THREE.CylinderGeometry(geysers.radius * 0.55, geysers.radius, geysers.height, 20, 1, true).translate(0, geysers.height / 2, 0);
    for (const gy of geysers.list) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(gy.x, gy.y, gy.z); m.scale.y = 0.01;
      scene.add(m); this.items.push({ gy, m, mat });
    }
  }

  update(t) {
    for (const { gy, m, mat } of this.items) {
      const { state, k } = this.g.stateOf(gy, t);
      if (state === 'idle') { m.visible = false; continue; }
      m.visible = true;
      if (state === 'warn') { m.scale.y = 0.08 + 0.12 * k; mat.opacity = 0.25 + 0.2 * Math.sin(t * 14); }
      else { const e = Math.min(1, k * 6) * (1 - Math.max(0, k - 0.8) * 5); m.scale.y = 0.2 + 0.8 * Math.min(1, k * 5); mat.opacity = 0.45 * Math.max(0, e); }
    }
  }
}
