// Ice-moon geysers: a deterministic, time-based hazard. Each one idles, gives a visible WARN
// period, then erupts for ACTIVE seconds, pushing anything in its column upward.
// The warning is always shown before the push, so a reacting player can steer clear.
import { mulberry32 } from '../core/noise.js?v=c124228';

export const WARN = 4, ACTIVE = 5;

export function createGeysers({ terrain, seed, count, start, target, pads = [], radius = 14, height = 90, accel = 3.0 }) {
  const rnd = mulberry32(seed ^ 0x5bd1e995);
  const list = [];
  for (let tries = 0; list.length < count && tries < 500; tries++) {
    const t = 0.1 + rnd() * 0.8, side = (rnd() * 2 - 1) * 160;
    const dx = target.x - start.x, dz = target.z - start.z, len = Math.hypot(dx, dz);
    const x = start.x + dx * t - (dz / len) * side, z = start.z + dz * t + (dx / len) * side;
    if (pads.some((p) => Math.hypot(p.x - x, p.z - z) < p.r * 2.6 + radius + 10)) continue;
    if (list.some((g) => Math.hypot(g.x - x, g.z - z) < radius * 4)) continue;
    list.push({ x, z, y: terrain.heightAt(x, z), period: 24 + rnd() * 14, phase: rnd() * 40 });
  }
  const phaseOf = (g, t) => (t + g.phase) % g.period;

  // state of one geyser at time t: idle | warn | active, with progress k in 0..1
  const stateOf = (g, t) => {
    const c = phaseOf(g, t), a = g.period - WARN - ACTIVE;
    if (c < a) return { state: 'idle', k: 0 };
    if (c < a + WARN) return { state: 'warn', k: (c - a) / WARN };
    return { state: 'active', k: (c - a - WARN) / ACTIVE };
  };

  // upward acceleration (m/s^2) at a point
  const accelAt = (x, y, z, t) => {
    let up = 0;
    for (const g of list) {
      const r = Math.hypot(x - g.x, z - g.z);
      if (r > radius || y - g.y > height || stateOf(g, t).state !== 'active') continue;
      up += accel * (1 - 0.4 * (r / radius));
    }
    return up;
  };

  // closest geyser that is warning or erupting within `range` metres
  const nearestAlert = (x, z, t, range = 160) => {
    let best = null;
    for (const g of list) {
      const st = stateOf(g, t);
      if (st.state === 'idle') continue;
      const d = Math.hypot(x - g.x, z - g.z);
      if (d < range && (!best || d < best.dist)) best = { dist: d, state: st.state };
    }
    return best;
  };

  return { list, radius, height, stateOf, accelAt, nearestAlert };
}
