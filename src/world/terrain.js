import { makeNoise2D, fbm, mulberry32 } from '../core/noise.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Pure, deterministic terrain: rolling fBm + craters, flattened around pads.
export function createTerrain(cfg, pads = []) {
  const noise = makeNoise2D(cfg.seed);
  const rnd = mulberry32(cfg.seed ^ 0x9e3779b9);
  const craters = [];
  for (let tries = 0; craters.length < (cfg.craters ?? 0) && tries < 2000; tries++) {
    const r = 15 + Math.pow(rnd(), 2) * 130;
    const x = (rnd() * 2 - 1) * cfg.extent, z = (rnd() * 2 - 1) * cfg.extent;
    if (pads.some(p => Math.hypot(p.x - x, p.z - z) < r * 1.6 + p.r * 3)) continue;
    craters.push({ x, z, r, depth: r * 0.16 });
  }
  const base = (x, z) => {
    let h = cfg.amplitude * fbm(noise, x * cfg.frequency, z * cfg.frequency, 5);
    for (const c of craters) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d > c.r * 1.6) continue;
      const u = d / c.r;
      if (u < 1) h -= c.depth * (1 - u * u);
      h += c.depth * 0.35 * Math.exp(-(((u - 1) / 0.18) ** 2));
    }
    return h;
  };
  const padH = pads.map(p => base(p.x, p.z));
  const heightAt = (x, z) => {
    let h = base(x, z);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i], d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r * 2.6) h = padH[i] + (h - padH[i]) * smooth(p.r * 1.05, p.r * 2.6, d);
    }
    return h;
  };
  const normalAt = (x, z, out = { x: 0, y: 1, z: 0 }) => {
    const e = 1.5;
    const dx = heightAt(x + e, z) - heightAt(x - e, z);
    const dz = heightAt(x, z + e) - heightAt(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out.x = -dx / l; out.y = 2 * e / l; out.z = -dz / l;
    return out;
  };
  return { heightAt, normalAt, craters, extent: cfg.extent, padHeights: padH };
}
