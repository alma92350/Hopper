// Hopper flight model: pure logic (no DOM). Runs at a fixed timestep.
// Body frame: +Y is the thrust axis ("up"), -Z is forward, +X is right.
import { Vector3, Quaternion } from '../../vendor/three/three.module.js';

export const G0 = 9.80665;
const WORLD_UP = new Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const _up = new Vector3(), _f = new Vector3(), _u = new Vector3(), _axis = new Vector3();
const _dq = new Quaternion(), _inv = new Quaternion(), _foot = new Vector3();
const _n = { x: 0, y: 1, z: 0 };

export function landingTolerances(hopper, difficulty) {
  const k = difficulty.tolerance, l = hopper.landing;
  return { soft: l.soft * k, hard: l.hard * k, horizontal: l.horizontal * k, tilt: (l.tilt * k * Math.PI) / 180 };
}

// perfect | hard | crash
export function classifyTouchdown(tol, { vV, vH, tilt }) {
  if (vV <= tol.soft && vH <= tol.horizontal && tilt <= tol.tilt) return 'perfect';
  if (vV <= tol.hard && vH <= tol.horizontal * 1.8 && tilt <= tol.tilt * 1.5) return 'hard';
  return 'crash';
}

export class Flight {
  constructor({ hopper, world, difficulty, terrain }) {
    this.hopper = hopper;
    this.world = world;
    this.difficulty = difficulty;
    this.terrain = terrain;
    this.tol = landingTolerances(hopper, difficulty);
    this.pos = new Vector3();
    this.vel = new Vector3();
    this.q = new Quaternion();
    this.w = new Vector3(); // body-space angular velocity (rad/s)
    this.events = [];
    this.reset(0, 0, 0);
  }

  // Place the hopper on the ground at (x, z) facing `heading` (rad about +Y).
  reset(x, z, heading, airborneAgl = 0) {
    const h = this.hopper;
    const surface = this.terrain.surfaceAt ? this.terrain.surfaceAt(x, z) : this.terrain.heightAt(x, z);
    this.pos.set(x, surface + h.legHeight + airborneAgl, z);
    this.vel.set(0, 0, 0);
    this.q.setFromAxisAngle(WORLD_UP, heading);
    this.w.set(0, 0, 0);
    this.fuel = h.fuelCapacity * this.difficulty.fuel;
    this.fuel0 = this.fuel;
    this.throttle = 0;
    this.grounded = airborneAgl === 0;
    this.crashed = false;
    this.hull = 1;
    this.assist = this.difficulty.assist;
    this.fuelOutSent = false;
    this.extraAccel = this.extraAccel || null; // optional (pos, t) => vertical accel, e.g. geysers
    this.payload = 0; // kg of cargo on board
    this.time = 0;
    this.windX = 0; this.windZ = 0; this.windY = 0;
    this.engineFactor = 1; // < 1 during an engine fault
    this.windMul = 1;      // > 1 during a gust front
    this.events.length = 0;
    this.lastImpact = null;
  }

  get mass() { return this.hopper.dryMass + this.fuel + this.payload; }
  get gravity() { return this.world.gravity; }
  get ground() { return this.terrain.surfaceAt ? this.terrain.surfaceAt(this.pos.x, this.pos.z) : this.terrain.heightAt(this.pos.x, this.pos.z); }
  get agl() {
    if (this.terrain.gas) { const pl = this.terrain.platformAt(this.pos.x, this.pos.z); return this.pos.y - this.hopper.legHeight - (pl ?? 0); }
    return this.pos.y - this.hopper.legHeight - this.ground;
  }
  get hSpeed() { return Math.hypot(this.vel.x, this.vel.z); }
  get tilt() { return Math.acos(clamp(_up.set(0, 1, 0).applyQuaternion(this.q).y, -1, 1)); }
  // Some worlds (e.g. the asteroid) cap the throttle so gentle hovering is possible.
  get thrustMax() { return this.hopper.maxThrust * (this.world.throttleCap ?? 1); }
  get twr() { return (this.thrustMax / this.mass) / this.gravity; }

  density() {
    const a = this.world.atmosphere;
    // gas giants have no ground: density follows altitude above the cloud-deck datum (and grows below it)
    if (this.terrain.gas) return a.surfaceDensity * Math.exp(-this.pos.y / a.scaleHeight);
    return a.surfaceDensity * Math.exp(-Math.max(0, this.agl) / a.scaleHeight);
  }

  // Mean wind plus deterministic gusts (two summed sines), scaled by difficulty.
  updateWind() {
    const a = this.world.atmosphere, k = this.difficulty.wind;
    if (!a.wind || !k) { this.windX = this.windZ = this.windY = 0; return; }
    const t = this.time;
    const s = a.wind * k * this.windMul * (1 + (a.gust || 0) * (0.6 * Math.sin(t * 0.37) + 0.4 * Math.sin(t * 1.3 + 2)));
    this.windX = Math.cos(a.windDir || 0) * s;
    this.windZ = Math.sin(a.windDir || 0) * s;
    this.windY = (a.updraft || 0) * k * Math.sin(t * 0.21 + 1) * this.windMul;
  }

  step(dt, input) {
    if (this.crashed) return;
    this.time += dt;
    this.updateWind();
    const h = this.hopper, g = this.gravity;

    // --- throttle & fuel ---
    if (input.cut) this.throttle = 0;
    else if (input.full) this.throttle = 1;
    else this.throttle = clamp(this.throttle + input.thrust * h.throttleRate * dt, 0, 1);
    if (this.fuel <= 0) {
      this.throttle = 0;
      if (!this.fuelOutSent) { this.fuelOutSent = true; this.events.push({ type: 'fuelEmpty' }); }
    }
    const thrust = this.thrustMax * this.throttle * this.engineFactor;
    this.fuel = Math.max(0, this.fuel - (thrust / (h.isp * G0)) * dt);
    const mass = this.mass;

    _up.set(0, 1, 0).applyQuaternion(this.q);

    // --- takeoff / resting on the ground ---
    if (this.grounded) {
      if ((thrust / mass) * _up.y > g * 1.02) {
        this.grounded = false;
      } else {
        if (this.world.friction === undefined) this.vel.set(0, 0, 0);
        else this.slide(dt);
        this.w.set(0, clamp(input.yaw, -1, 1) * 0.5, 0);
        this.rotate(dt);
        if (this.tilt > this.tol.tilt * 1.6) this.crash('tilt', { vV: 0, vH: 0, tilt: this.tilt });
        return;
      }
    }

    if (this.world.crushDepth !== undefined && this.pos.y < this.world.crushDepth) { this.crash('crush', { vV: 0, vH: this.hSpeed, tilt: this.tilt }); return; }
    this.updateAttitude(dt, input);

    // --- translation ---
    _up.set(0, 1, 0).applyQuaternion(this.q);
    let ax = (_up.x * thrust) / mass, ay = (_up.y * thrust) / mass - g, az = (_up.z * thrust) / mass;
    const rho = this.density();
    if (rho > 0) {
      const rx = this.vel.x - this.windX, ry = this.vel.y - this.windY, rz = this.vel.z - this.windZ;
      const s = (-0.5 * rho * h.cd * h.area * Math.hypot(rx, ry, rz)) / mass;
      ax += s * rx; ay += s * ry; az += s * rz;
    }
    ay += this.buoyAccel();
    if (this.extraAccel) ay += this.extraAccel(this.pos, this.time);
    this.vel.x += ax * dt; this.vel.y += ay * dt; this.vel.z += az * dt;
    this.pos.addScaledVector(this.vel, dt);

    this.collide();
  }

  // Envelope lift scales with air density, capped so the hull can never float away.
  get lift() {
    const h = this.hopper, d0 = this.world.atmosphere.surfaceDensity;
    if (!h.buoyancy || !(d0 > 0)) return 0;
    return Math.min(h.buoyancy * (this.density() / d0), 0.9) * h.dryMass * this.gravity;
  }
  buoyAccel() { return this.lift / this.mass; }

  // Resting on a low-friction surface (ice): slide downhill, bleed speed off slowly.
  slide(dt) {
    const n = this.terrain.normalAt(this.pos.x, this.pos.z, _n), g = this.gravity;
    this.vel.x += g * n.y * n.x * dt;
    this.vel.z += g * n.y * n.z * dt;
    const k = Math.exp(-this.world.friction * dt);
    this.vel.x *= k; this.vel.z *= k; this.vel.y = 0;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this.pos.y = this.ground + this.hopper.legHeight;
  }

  updateAttitude(dt, input) {
    const a = this.hopper.rcsTorque / this.hopper.inertia, da = a * dt, w = this.w;
    const noPitch = Math.abs(input.pitch) < 0.05, noRoll = Math.abs(input.roll) < 0.05;
    w.x -= input.pitch * da;  // W: nose down
    w.z -= input.roll * da;   // D: roll right
    w.y += input.yaw * da;    // Q: yaw left

    if (this.assist >= 1) {
      if (Math.abs(input.yaw) < 0.05) w.y -= clamp(w.y, -da, da);
      if (this.assist === 1) {
        if (noPitch) w.x -= clamp(w.x, -da, da);
        if (noRoll) w.z -= clamp(w.z, -da, da);
      } else {
        // auto-level: command a rate proportional to the tilt error
        _inv.copy(this.q).invert();
        _u.copy(WORLD_UP).applyQuaternion(_inv); // world up in body axes
        const ex = clamp(_u.z * 2, -1, 1), ez = clamp(-_u.x * 2, -1, 1);
        if (noPitch) w.x += clamp(ex - w.x, -da, da);
        if (noRoll) w.z += clamp(ez - w.z, -da, da);
      }
    }
    w.x = clamp(w.x, -3, 3); w.y = clamp(w.y, -3, 3); w.z = clamp(w.z, -3, 3);
    this.rotate(dt);
  }

  rotate(dt) {
    const m = this.w.length();
    if (m < 1e-6) return;
    _axis.copy(this.w).divideScalar(m);
    this.q.multiply(_dq.setFromAxisAngle(_axis, m * dt)).normalize();
  }

  collide() {
    const h = this.hopper, s = h.legSpan;
    const sea = this.terrain.seaLevel ?? -Infinity;
    let worst = 0, water = false;
    for (let i = 0; i < 4; i++) {
      _foot.set(i & 1 ? s : -s, -h.legHeight, i & 2 ? s : -s).applyQuaternion(this.q).add(this.pos);
      const land = this.terrain.heightAt(_foot.x, _foot.z), pen = Math.max(land, sea) - _foot.y;
      if (pen > worst) { worst = pen; water = land < sea; }
    }
    if (worst <= 0) return;
    this.pos.y += worst;
    if (water) { this.crash('water', { vV: Math.max(0, -this.vel.y), vH: this.hSpeed, tilt: this.tilt }); return; }

    const n = this.terrain.normalAt(this.pos.x, this.pos.z, _n);
    const vn = this.vel.x * n.x + this.vel.y * n.y + this.vel.z * n.z;
    const impact = {
      vV: Math.max(0, -vn),
      vH: Math.hypot(this.vel.x - n.x * vn, this.vel.y - n.y * vn, this.vel.z - n.z * vn),
      tilt: Math.acos(clamp(_up.set(0, 1, 0).applyQuaternion(this.q).dot(_u.set(n.x, n.y, n.z)), -1, 1)),
    };
    impact.quality = classifyTouchdown(this.tol, impact);
    this.lastImpact = impact;
    if (impact.quality === 'crash') {
      this.crash(impact.tilt > this.tol.tilt * 1.5 ? 'tilt' : 'impact', impact);
      return;
    }
    if (impact.quality === 'hard') this.hull = Math.max(0.05, this.hull - 0.3);
    this.grounded = true;
    const keep = this.world.friction !== undefined; // on ice the horizontal speed carries on as a slide
    this.vel.set(keep ? this.vel.x : 0, 0, keep ? this.vel.z : 0);
    this.w.set(0, 0, 0);
    this.events.push({ type: 'touchdown', ...impact });
  }

  crash(reason, impact) {
    this.crashed = true;
    this.vel.set(0, 0, 0);
    this.w.set(0, 0, 0);
    this.throttle = 0;
    this.events.push({ type: 'crash', reason, ...impact });
  }
}
