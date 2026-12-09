// Random-but-seeded "surprises". Every dangerous event is telegraphed first (fairness rule):
//   gust front  -> HUD alert, then a strong wind for a few seconds
//   engine fault -> "ENGINE SPUTTER" alert, then reduced thrust for ~1-2 s
// Harmless wonders (meteors, a rare UFO fly-by) and radio chatter add flavour.
import { mulberry32 } from '../core/noise.js?v=c124228';

const RADIO = {
  generic: ['Base: copy, you are clear for hop.', 'Base: telemetry looks nominal. Nice flying.', 'Base: keep an eye on that fuel gauge.', 'Base: remember, soft is fast.'],
  airless: ['Base: no air out there. Nothing will slow you but your own engine.'],
  air: ['Base: wind is picking up. Brace yourself.'],
  ice: ['Base: ice below you. Do not touch down with sideways speed.'],
  ocean: ['Base: if you can see water you are not on the pad.'],
};

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function buildEvents({ world, difficulty, seed, duration = 420 }) {
  const rnd = mulberry32(seed), list = [], windy = world.atmosphere.surfaceDensity > 0 && world.atmosphere.wind > 0;
  const at = (lo, hi) => lo + rnd() * (hi - lo);

  if (windy) {
    const n = Math.round((duration / 90) * difficulty.events * 1.6);
    for (let i = 0; i < n; i++) list.push({ type: 'gust', t: at(20, duration), warn: 3, dur: 5 + rnd() * 4, mul: 1.8 + rnd() * 0.8 });
  }
  const faults = Math.round((duration / 60) * difficulty.failures * 0.8);
  for (let i = 0; i < faults; i++) list.push({ type: 'hiccup', t: at(25, duration), warn: 2, dur: 1 + rnd() * 1.2, factor: 0.2 + rnd() * 0.2 });
  if (!windy) for (let i = 0; i < 3 + Math.floor(rnd() * 3); i++) list.push({ type: 'meteor', t: at(8, duration) });
  if (rnd() < 0.15) list.push({ type: 'ufo', t: at(30, 240) });

  const pool = [...RADIO.generic, ...(windy ? RADIO.air : RADIO.airless)];
  if (world.friction !== undefined) pool.push(...RADIO.ice);
  if (world.terrain.seaLevel !== undefined) pool.push(...RADIO.ocean);
  for (let t = at(15, 35); t < duration; t += at(45, 90)) list.push({ type: 'radio', t, text: pool[Math.floor(rnd() * pool.length)] });

  return list.sort((a, b) => a.t - b.t);
}

export class Events {
  constructor(list) {
    this.list = list; this.next = 0; this.active = [];
    this.alert = ''; this.radio = null; // radio = { text, until }
  }

  // Applies/clears effects on the flight; returns spawn requests for visuals/sound: [{type}]
  update(flight) {
    const t = flight.time, spawns = [];
    while (this.next < this.list.length && this.list[this.next].t <= t) {
      const e = this.list[this.next++];
      if (e.type === 'radio') this.radio = { text: e.text, until: t + 7 };
      else if (e.type === 'meteor' || e.type === 'ufo') spawns.push({ type: e.type });
      else this.active.push({ ...e, start: e.t + e.warn, end: e.t + e.warn + e.dur });
    }
    let alert = '', wind = 1, engine = 1;
    this.active = this.active.filter((e) => t < e.end);
    for (const e of this.active) {
      if (t < e.start) alert = e.type === 'gust' ? 'GUST FRONT' : 'ENGINE SPUTTER';
      else if (e.type === 'gust') wind = Math.max(wind, e.mul);
      else engine = Math.min(engine, e.factor);
    }
    if (engine < 1 && !alert) alert = 'ENGINE FAULT';
    if (wind > 1 && !alert) alert = 'GUST!';
    this.alert = alert; flight.windMul = wind; flight.engineFactor = engine;
    if (this.radio && t > this.radio.until) this.radio = null;
    return spawns;
  }
}
