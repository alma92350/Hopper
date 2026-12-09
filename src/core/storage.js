const KEY = 'hopper.save.v1';
const blank = () => ({ version: 1, settings: { difficulty: 'cadet' }, missions: {} });

export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.version === 1) return { ...blank(), ...d };
  } catch { /* corrupt or unavailable */ }
  return blank();
}

export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ }
}

const RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };
export function recordResult(data, missionId, difficulty, score, medal) {
  const m = data.missions[missionId] ||= { best: 0, medal: 'none', plays: 0 };
  m.plays++;
  if (score > m.best) m.best = score;
  if (RANK[medal] > RANK[m.medal]) m.medal = medal;
  m.lastDifficulty = difficulty;
  save(data);
  return m;
}
