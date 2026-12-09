import * as THREE from 'three';
import { mulberry32, makeNoise2D, fbm } from '../core/noise.js?v=c124228';

// Builds the static scene for a world: terrain, rocks, pads, sky.
export function buildWorld(scene, world, terrain, pads) {
  const rnd = mulberry32(world.terrain.seed + 7);
  const base = new THREE.Color(world.ground.base);

  // Near terrain (10 m cells) + a coarse outer ring so the horizon never ends.
  const mesh = (size, seg, y) => {
    const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const h = terrain.heightAt(p.getX(i), p.getZ(i));
      p.setY(i, h + y);
      const shade = 0.78 + 0.22 * Math.sin(p.getX(i) * 0.37) * Math.cos(p.getZ(i) * 0.41) + (rnd() - 0.5) * 0.18;
      if (terrain.seaLevel !== null && h < terrain.seaLevel + 3.5) c.set(h < terrain.seaLevel - 0.5 ? world.ground.seabed : world.ground.shore).multiplyScalar(0.8 + 0.2 * shade);
      else c.copy(base).multiplyScalar(Math.min(1.25, Math.max(0.5, shade + h * 0.004)));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  };
  if (!terrain.gas) { scene.add(mesh(3200, 320, 0)); scene.add(mesh(40000, 160, -1.5)); }

  // Boulders: give the eye something to judge speed and height against.
  const N = terrain.gas ? 0 : 2500;
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x6e6a63, flatShading: true }), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), t = new THREE.Vector3();
  let n = 0;
  while (n < N) {
    const x = (rnd() * 2 - 1) * 1500, z = (rnd() * 2 - 1) * 1500;
    if (pads.some(p => Math.hypot(p.x - x, p.z - z) < p.r * 2.4)) continue;
    const r = 0.4 + Math.pow(rnd(), 3) * 5;
    e.set(rnd() * 6, rnd() * 6, rnd() * 6);
    q.setFromEuler(e);
    s.set(r * (0.8 + rnd() * 0.5), r * (0.6 + rnd() * 0.4), r * (0.8 + rnd() * 0.5));
    t.set(x, terrain.heightAt(x, z) + r * 0.2, z);
    rocks.setMatrixAt(n++, m.compose(t, q, s));
  }
  scene.add(rocks);

  // Water: one big plane, waves are done in the fragment shader (no vertex cost)
  let water = null;
  if (terrain.seaLevel !== null) {
    water = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }, deep: { value: new THREE.Color(world.water.deep) }, shallow: { value: new THREE.Color(world.water.shallow) },
        sky: { value: new THREE.Color(world.sky.horizon) }, sunDir: { value: new THREE.Vector3(...world.sun.dir).normalize() },
        fogColor: { value: new THREE.Color(world.sky.horizon) }, fogRange: { value: new THREE.Vector2(...(world.sky.fog || [1e5, 2e5])) },
      },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        uniform float time; uniform vec3 deep, shallow, sky, sunDir, fogColor; uniform vec2 fogRange; varying vec3 vW;
        void main(){
          vec2 p = vW.xz; float t = time;
          float dx = cos(p.x*0.045 + t*0.9)*0.5 + cos(p.x*0.11 + p.y*0.07 - t*1.3)*0.3 + cos(p.x*0.3 + p.y*0.2 + t*2.1)*0.12;
          float dz = cos(p.y*0.05 - t*0.8)*0.5 + cos(p.y*0.12 - p.x*0.05 + t*1.1)*0.3 + cos(p.y*0.27 + p.x*0.31 - t*1.9)*0.12;
          vec3 n = normalize(vec3(-dx*0.18, 1.0, -dz*0.18));
          vec3 v = normalize(cameraPosition - vW);
          float f = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          vec3 col = mix(mix(deep, shallow, 0.25 + 0.25*dx), sky, clamp(f*0.85, 0.0, 1.0));
          col += vec3(1.0, 0.95, 0.85) * pow(max(dot(reflect(-sunDir, n), v), 0.0), 90.0) * 0.9;
          float d = length(cameraPosition - vW);
          col = mix(col, fogColor, smoothstep(fogRange.x, fogRange.y, d));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    water.position.y = terrain.seaLevel;
    scene.add(water);
  }

  // Gas giant: stacked translucent cloud decks give height cues; there is no ground at all
  const clouds = [];
  if (world.clouds) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const cx = cv.getContext('2d'), img = cx.createImageData(256, 256), nz = makeNoise2D(world.terrain.seed + 3);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const v = fbm(nz, x / 40, y / 40, 4) * 0.5 + 0.5, a = Math.max(0, Math.min(1, (v - 0.35) * 2.2));
      const k = (y * 256 + x) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = a * 255;
    }
    cx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 10);
    world.clouds.levels.forEach((y, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: tex, color: world.clouds.colors[i % world.clouds.colors.length], transparent: true, opacity: 0.55 + 0.12 * i, depthWrite: false, fog: true }));
      m.position.y = y; scene.add(m); clouds.push(m);
    });
    // opaque deep haze far below: the dark you fall into
    const deep = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: world.sky.top, fog: true }));
    deep.position.y = world.crushDepth ?? -400; scene.add(deep);
  }

  // Pads
  const padObjs = [];
  pads.forEach((p, i) => {
    const role = p.role || (i === pads.length - 1 ? 'target' : 'start');
    const target = role !== 'start';
    const y = terrain.heightAt(p.x, p.z);
    const g = new THREE.Group();
    g.position.set(p.x, y, p.z);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.3, 48), new THREE.MeshLambertMaterial({ color: 0x3a3d42 }));
    disc.position.y = 0.1;
    const ringCol = role === 'target' ? 0x33ff88 : role === 'pickup' ? 0x4aa8ff : 0xffb030;
    const ring = new THREE.Mesh(new THREE.RingGeometry(p.r * 0.82, p.r * 0.93, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ringCol }));
    ring.position.y = 0.27;
    const cross = new THREE.Mesh(new THREE.RingGeometry(p.r * 0.08, p.r * 0.16, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ringCol }));
    cross.position.y = 0.27;
    g.add(disc, ring, cross);
    if (p.platform) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.12, p.r * 0.2, 70, 12), new THREE.MeshLambertMaterial({ color: 0x55595f }));
      leg.position.y = -35; g.add(leg);
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 1.05, p.r * 1.05, 0.8, 48), new THREE.MeshLambertMaterial({ color: 0x4a4e54 }));
      deck.position.y = -0.4; g.add(deck);
    }
    if (target) {
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 60, 8), new THREE.MeshBasicMaterial({ color: ringCol }));
      beacon.position.y = 30;
      g.add(beacon);
      padObjs.push({ beacon });
    }
    scene.add(g);
  });

  // Sky: stars + a distant planet (optionally ringed). The group can spin to suggest a rotating body.
  const sky = new THREE.Group();
  if (world.sky.stars) {
    const pts = new Float32Array(3000 * 3), v = new THREE.Vector3();
    for (let i = 0; i < 3000; i++) {
      v.set(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5).normalize().multiplyScalar(30000);
      pts.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }));
    stars.frustumCulled = false;
    sky.add(stars);
  }
  const pl = world.sky.planet;
  if (pl) {
    const planet = new THREE.Mesh(new THREE.SphereGeometry(pl.radius, 32, 24), new THREE.MeshLambertMaterial({ color: pl.color, emissive: pl.emissive }));
    planet.position.set(...pl.pos);
    sky.add(planet);
    if (pl.ring) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(pl.radius * pl.ring.inner, pl.radius * pl.ring.outer, 96),
        new THREE.MeshBasicMaterial({ color: pl.ring.color, side: THREE.DoubleSide, transparent: true, opacity: 0.55, fog: false }));
      ring.position.copy(planet.position);
      ring.rotation.x = Math.PI / 2 - 0.35; // tilted ring plane
      sky.add(ring);
    }
  }
  scene.add(sky);

  scene.background = new THREE.Color(world.sky.color);
  if (world.sky.top) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(25000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(world.sky.top) }, hor: { value: new THREE.Color(world.sky.horizon) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y, 0.0, 1.0); gl_FragColor = vec4(mix(hor, top, pow(h, 0.5)), 1.0);\n#include <colorspace_fragment>\n}',
    }));
    dome.renderOrder = -1;
    scene.add(dome);
  }
  if (world.sky.fog) scene.fog = new THREE.Fog(world.sky.horizon || world.sky.color, ...world.sky.fog);
  const sun = new THREE.DirectionalLight(world.sun.color, world.sun.intensity);
  sun.position.set(...world.sun.dir).multiplyScalar(1000);
  const amb = world.ambient;
  const hemi = new THREE.HemisphereLight(new THREE.Color(amb.sky), new THREE.Color(amb.ground), amb.intensity);
  scene.add(sun, hemi);
  return { padObjs, clouds, sky, spin: world.sky.spin || 0, water, hemi, baseAmbient: amb.intensity };
}

// Ballistic dust kicked up by the engine plume (airless: no drag, just gravity).
export class Dust {
  constructor(scene, color = '#c9c2b4', count = 500) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.next = 0;
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -1e5;
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color(color), map: new THREE.CanvasTexture(cv), size: 2.4, transparent: true, opacity: 0.55, depthWrite: false }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(dt, flight, terrain) {
    const g = flight.gravity, a = flight.agl, drag = Math.exp(-dt * 1.2 * Math.min(1, flight.density() * 4));
    const power = flight.throttle * (flight.world.throttleCap ?? 1); // actual engine output 0..1
    const hasGround = !terrain.gas || terrain.platformAt(flight.pos.x, flight.pos.z) !== null;
    if (!flight.crashed && hasGround && power > 0.02 && a < 30) {
      const rate = 260 * power * (1 - a / 30);
      for (let k = Math.random() < (rate * dt) % 1 ? 1 : 0, c = Math.floor(rate * dt) + k; c > 0; c--) this.spawn(flight, terrain);
    }
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j] *= drag; this.vel[j + 2] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag - g * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.life[i] <= 0 || this.pos[j + 1] < terrain.heightAt(this.pos[j], this.pos[j + 2])) { this.life[i] = 0; this.pos[j + 1] = -1e5; }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  spawn(flight, terrain) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    const j = i * 3, ang = Math.random() * Math.PI * 2, sp = (4 + Math.random() * 14) * (1 + flight.throttle * (flight.world.throttleCap ?? 1));
    this.pos[j] = flight.pos.x + Math.cos(ang) * 2; this.pos[j + 2] = flight.pos.z + Math.sin(ang) * 2;
    this.pos[j + 1] = terrain.heightAt(this.pos[j], this.pos[j + 2]) + 0.3;
    this.vel[j] = Math.cos(ang) * sp; this.vel[j + 2] = Math.sin(ang) * sp; this.vel[j + 1] = 1 + Math.random() * 3;
    this.life[i] = (3 + Math.random() * 2) * Math.min(1, 1.5 * Math.sqrt(flight.gravity / 1.62)); // low gravity: shorter life, or puffs hang forever
  }
}
