import { hashSeed } from './events.js?v=c124228';
import { isUnlocked } from './progression.js?v=c124228';

// Daily challenge: same mission and same event seed for everybody on a given UTC date.
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

export function dailyPick(missions, save, d = new Date()) {
  const key = dayKey(d);
  const pool = missions.filter((m) => m.type !== 'tutorial' && isUnlocked(m, save));
  if (!pool.length) return null;
  const h = hashSeed(`daily:${key}`);
  return { key, def: pool[h % pool.length], seed: hashSeed(`seed:${key}`) };
}

// Best score of the day is kept per date; old days are pruned so the save stays small.
export function recordDaily(save, key, score, medal) {
  const daily = save.daily ||= {};
  for (const k of Object.keys(daily)) if (k !== key) delete daily[k];
  const r = daily[key] ||= { best: 0, medal: 'none', plays: 0 };
  r.plays++;
  if (score > r.best) { r.best = score; r.medal = medal; }
  return r;
}
