import { Quaternion } from '../../vendor/three/three.module.js';

// Replay ghosts: your best run of a mission, recorded at 5 Hz and flown again as a translucent hopper.
// Storage is its own localStorage key so it never bloats (or breaks) the main save.
export const GHOST_DT = 0.2;
const KEY = 'hopper.ghosts.v1';
const MAX_SAMPLES = 4000;      // ~13 min
const MAX_CHARS = 120000;      // per ghost

export class Recorder {
  constructor() { this.t = 0; this.next = 0; this.d = []; this.full = false; }
  // call every physics step with the step length
  step(flight, dt) {
    this.t += dt;
    while (this.t >= this.next) {
      this.next += GHOST_DT;
      if (this.d.length >= MAX_SAMPLES * 7) { this.full = true; continue; }
      const p = flight.pos, q = flight.q;
      this.d.push(Math.round(p.x * 10), Math.round(p.y * 10), Math.round(p.z * 10), Math.round(q.x * 1000), Math.round(q.y * 1000), Math.round(q.z * 1000), Math.round(q.w * 1000));
    }
  }
  result(meta) { return this.full ? null : { ...meta, dt: GHOST_DT, time: Math.round(this.t * 10) / 10, d: this.d }; }
}

const _q1 = new Quaternion(), _q2 = new Quaternion();
export class GhostTrack {
  constructor(data) { this.data = data; this.n = Math.floor(data.d.length / 7); this.duration = (this.n - 1) * data.dt; }
  // writes interpolated pose into pos / quat; returns false when there is nothing to show
  at(t, pos, quat) {
    if (this.n < 2) return false;
    const f = Math.max(0, Math.min(this.n - 1, t / this.data.dt)), i = Math.min(this.n - 2, Math.floor(f)), u = f - i, d = this.data.d;
    const a = i * 7, b = a + 7;
    pos.set(((1 - u) * d[a] + u * d[b]) / 10, ((1 - u) * d[a + 1] + u * d[b + 1]) / 10, ((1 - u) * d[a + 2] + u * d[b + 2]) / 10);
    _q1.set(d[a + 3] / 1000, d[a + 4] / 1000, d[a + 5] / 1000, d[a + 6] / 1000).normalize();
    _q2.set(d[b + 3] / 1000, d[b + 4] / 1000, d[b + 5] / 1000, d[b + 6] / 1000).normalize();
    quat.copy(_q1).slerp(_q2, u);
    return true;
  }
}

const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const loadGhost = (id) => { const g = readAll()[id]; return g && Array.isArray(g.d) ? g : null; };

// Keeps only a faster-scoring run. Returns true if the ghost was replaced.
export function saveGhost(id, ghost) {
  if (!ghost || JSON.stringify(ghost.d).length > MAX_CHARS) return false;
  const all = readAll();
  if (all[id] && all[id].score >= ghost.score) return false;
  all[id] = ghost;
  try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; }
}
export const clearGhosts = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
