const KEY = 'hopper.save.v1'; // key kept stable; the payload is versioned and migrated
export const DEFAULT_SETTINGS = {
  difficulty: 'cadet', master: 0.7, music: 0.5, fov: 75, hudOpacity: 1, reducedMotion: false, colorblind: false,
  unlockAll: false, showGhost: true, quality: 'auto', lang: 'en', keys: {},
};
const blank = () => ({ version: 2, settings: { ...DEFAULT_SETTINGS }, missions: {}, credits: 0, owned: ['scout'], upgrades: {}, hopper: {}, daily: {} });

// Bring any older save up to the current shape; never throws.
export function migrate(d) {
  const out = blank();
  if (!d || typeof d !== 'object') return out;
  if (d.settings) out.settings = { ...DEFAULT_SETTINGS, ...d.settings };
  if (d.missions) out.missions = d.missions;
  if (d.version >= 2) {
    out.credits = d.credits | 0;
    out.owned = Array.isArray(d.owned) && d.owned.length ? d.owned : ['scout'];
    out.upgrades = d.upgrades || {}; out.hopper = d.hopper || {}; out.daily = d.daily || {};
  }
  return out;
}

export function load() {
  try { return migrate(JSON.parse(localStorage.getItem(KEY))); } catch { return blank(); }
}

export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ }
}

export const exportSave = (data) => JSON.stringify(data, null, 1);
export function importSave(text) { return migrate(JSON.parse(text)); }

const RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };
// Returns { rec, previousMedal } so callers can award credits for improving.
export function recordResult(data, missionId, difficulty, score, medal) {
  const m = data.missions[missionId] ||= { best: 0, medal: 'none', plays: 0 };
  const previousMedal = m.medal;
  m.plays++;
  if (score > m.best) m.best = score;
  if (RANK[medal] > RANK[m.medal]) m.medal = medal;
  m.lastDifficulty = difficulty;
  save(data);
  return { rec: m, previousMedal };
}
