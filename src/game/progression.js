// Credits, hoppers, upgrades and mission unlocks (pure logic).
export const MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };
export const MAX_LEVEL = 3;

export const UPGRADES = {
  tank:   { name: 'Fuel tank',  blurb: '+20% fuel per level',            apply: (h, n) => { h.fuelCapacity *= 1 + 0.2 * n; } },
  engine: { name: 'Engine',     blurb: '+8% thrust per level',           apply: (h, n) => { h.maxThrust *= 1 + 0.08 * n; } },
  gyros:  { name: 'Gyros',      blurb: '+15% turning torque per level',  apply: (h, n) => { h.rcsTorque *= 1 + 0.15 * n; } },
  legs:   { name: 'Landing legs', blurb: '+12% landing tolerance per level', apply: (h, n) => { const k = 1 + 0.12 * n; h.landing.soft *= k; h.landing.hard *= k; h.landing.horizontal *= 1 + 0.06 * n; } },
};

export const upgradeCost = (level) => 400 * (level + 1); // cost of going from `level` to `level + 1`

// Returns a new hopper object with upgrades applied (the base data is never mutated).
export function applyUpgrades(hopper, ups = {}) {
  const h = structuredClone(hopper);
  for (const [k, def] of Object.entries(UPGRADES)) if (ups[k]) def.apply(h, ups[k]);
  return h;
}

// Thrust-to-weight at full mass, counting buoyancy and any world throttle cap.
export function effectiveTwr(hopper, world, difficulty, cargo = 0) {
  const g = world.gravity;
  const mass = hopper.dryMass + hopper.fuelCapacity * difficulty.fuel + cargo;
  const thrust = hopper.maxThrust * (world.throttleCap ?? 1);
  const rho0 = world.atmosphere.surfaceDensity;
  const buoy = hopper.buoyancy && rho0 > 0 ? Math.min(hopper.buoyancy, 0.9) * hopper.dryMass * g : 0;
  return (thrust + buoy) / (mass * g);
}

// Why a hopper can not fly a mission (null if it can)
export function flightProblem(hopper, def, world, difficulty) {
  const cargo = def.cargo?.mass || 0;
  if (cargo && !(hopper.cargoCapacity >= cargo)) return `can not carry ${cargo} kg`;
  const twr = effectiveTwr(hopper, world, difficulty, cargo);
  if (twr < 1.12) return `too weak for ${world.name.split(' ')[0]} gravity`;
  return null;
}

export function isUnlocked(def, save) {
  if (save.settings.unlockAll || !def.unlock) return true;
  const rec = save.missions[def.unlock.mission];
  return !!rec && MEDAL_RANK[rec.medal] >= MEDAL_RANK[def.unlock.medal || 'bronze'];
}

const MEDAL_BONUS = { bronze: 200, silver: 400, gold: 700 };

// Credits for a finished mission: 40% of the score, plus bonuses for improving your best medal.
export function creditsFor(score, medal, previousMedal = 'none') {
  let c = Math.round(score * 0.4);
  for (const m of ['bronze', 'silver', 'gold']) if (MEDAL_RANK[medal] >= MEDAL_RANK[m] && MEDAL_RANK[previousMedal] < MEDAL_RANK[m]) c += MEDAL_BONUS[m];
  return c;
}

export function buyHopper(save, hopper) {
  if (save.owned.includes(hopper.id)) return { ok: false, reason: 'owned' };
  if (save.credits < hopper.price) return { ok: false, reason: 'credits' };
  save.credits -= hopper.price; save.owned.push(hopper.id);
  return { ok: true };
}

export function buyUpgrade(save, hopperId, kind) {
  const ups = (save.upgrades[hopperId] ||= {}), lvl = ups[kind] || 0;
  if (!UPGRADES[kind]) return { ok: false, reason: 'unknown' };
  if (lvl >= MAX_LEVEL) return { ok: false, reason: 'max' };
  const cost = upgradeCost(lvl);
  if (save.credits < cost) return { ok: false, reason: 'credits' };
  save.credits -= cost; ups[kind] = lvl + 1;
  return { ok: true, cost };
}
