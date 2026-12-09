import { mulberry32 } from '../core/noise.js?v=c124228';
import { hashSeed } from './events.js?v=c124228';
import { flightProblem } from './progression.js?v=c124228';

// Procedural missions: (world, seed) -> a normal mission definition that the rest of the game flies unchanged.
// Same inputs give the same mission; loaner hoppers are chosen so every difficulty can fly it.
const ADJ = ['Quiet', 'Rusty', 'Silent', 'Bright', 'Long', 'Lonely', 'Swift', 'Cold', 'Distant', 'Final', 'Crooked', 'Golden', 'Hidden', 'Narrow'];
const NOUN = { safe_landing: ['Touchdown', 'Descent', 'Hop', 'Arrival'], precision_landing: ['Needle', 'Bullseye', 'Pinpoint', 'Keyhole'], cargo_transport: ['Delivery', 'Haul', 'Run', 'Shipment'] };
const FR_TYPE = { safe_landing: 'Atterrissage', precision_landing: 'Précision', cargo_transport: 'Livraison' };
const ORDER = ['scout', 'cargo-mule', 'heavy-lifter', 'hover-barge'];
const MEDALS = { safe_landing: [1000, 1600, 2100], precision_landing: [1100, 1700, 2300], cargo_transport: [1200, 1800, 2400] };
export const TIERS = ['easy', 'medium', 'hard'];

const pick = (r, a) => a[Math.floor(r() * a.length)];
const round10 = (v) => Math.round(v / 10) * 10;

export function generateMission({ world, seed, hoppers, difficulties, tier = 1 }) {
  const r = mulberry32(hashSeed(`gen:${world.id}:${seed}`));
  const gas = !!world.terrain.gas, ocean = world.terrain.seaLevel !== undefined && world.terrain.seaLevel !== null;
  const ref = Object.values(difficulties);

  // mission type; cargo needs a hopper that can lift it
  const flyable = (h, def) => ref.every((d) => flightProblem(h, def, world, d) === null);
  const cargoMass = Math.round((200 + r() * 300) / 50) * 50;
  const probe = (type) => (type === 'cargo_transport' ? { cargo: { mass: cargoMass } } : {});
  const types = ['safe_landing', 'precision_landing', 'cargo_transport'].filter((t) => hoppers.some((h) => ORDER.includes(h.id) && flyable(h, probe(t))));
  const type = pick(r, types.length ? types : ['safe_landing']);
  const hopper = ORDER.map((id) => hoppers.find((h) => h.id === id)).find((h) => h && flyable(h, probe(type))) || hoppers[0];

  // geometry: distances grow with tier, everything stays well inside the terrain extent
  const lerp = (a, b) => a + (b - a) * (0.5 * tier / 2 + 0.5 * r());
  const leg = lerp(320, type === 'cargo_transport' ? 520 : 780);
  const ang = r() * Math.PI * 2, bend = (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.9);
  const at = (a, d) => ({ x: Math.round(Math.cos(a) * d), z: Math.round(Math.sin(a) * d) });
  const y = (lo, hi) => Math.round(lo + r() * (hi - lo));
  const padR = (base) => Math.round(base - tier * 2 - r() * 2);

  const start = { x: 0, z: 0, r: padR(gas ? 34 : 30) };
  let pickup = null, target;
  if (type === 'cargo_transport') {
    pickup = { ...at(ang, leg * 0.75), r: padR(26) };
    target = { ...at(ang + bend, leg), r: padR(26) };
  } else {
    target = { ...at(ang, leg), r: type === 'precision_landing' ? Math.max(gas ? 20 : 12, 16 - tier * 2 + Math.round(r() * 2)) : padR(26) };
  }
  if (gas) { start.y = 0; start.platform = true; for (const p of [pickup, target]) if (p) { p.platform = true; p.y = y(0, 35); } }
  else if (ocean) { start.y = 6; for (const p of [pickup, target]) if (p) { p.platform = true; p.y = y(4, 12); } }

  const path = pickup ? Math.hypot(pickup.x, pickup.z) + Math.hypot(target.x - pickup.x, target.z - pickup.z) : Math.hypot(target.x, target.z);
  const slow = 1 + Math.min(1, world.gravity / 8) * 0.3 + (gas || world.atmosphere?.wind > 10 ? 0.15 : 0);
  const def = {
    id: `gen-${world.id}-${seed}`, generated: true, world: world.id, hopper: hopper.id, type, seed,
    title: `${pick(r, ADJ)} ${pick(r, NOUN[type])}`, start, target,
    par: { time: round10((70 + path * 0.26 * slow) * (pickup ? 1.1 : 1)) },
    medals: { bronze: MEDALS[type][0], silver: MEDALS[type][1], gold: MEDALS[type][2] },
  };
  if (pickup) { def.pickup = pickup; def.cargo = { mass: cargoMass }; def.scoring = { cargo: 300 }; }
  if (type === 'precision_landing') def.scoring = { accuracy: true };
  if (world.id === 'ice' && r() < 0.6) def.hazards = { geysers: 3 + Math.floor(r() * 4) };

  const dist = Math.round(path), where = world.name.split(' ')[0];
  const verb = pickup
    ? `Pick up ${cargoMass} kg at the blue pad and deliver it to the green pad. Total flight about ${dist} m.`
    : type === 'precision_landing' ? `Land as close to the centre of the small green pad as you can, ${dist} m away.` : `Fly ${dist} m and land softly on the green pad.`;
  def.briefing = `Generated contract on ${where}, seed ${seed}. ${verb} Loaner: ${hopper.name}.`;
  const frVerb = pickup
    ? `Récupérez ${cargoMass} kg sur la plateforme bleue et livrez-les sur la verte. Vol d'environ ${dist} m.`
    : type === 'precision_landing' ? `Posez-vous au plus près du centre du petit pad vert, à ${dist} m.` : `Parcourez ${dist} m et posez-vous en douceur sur le pad vert.`;
  def.i18n = { fr: { title: `${FR_TYPE[type]} #${seed}`, briefing: `Contrat généré sur ${where}, graine ${seed}. ${frVerb} Hopper prêté : ${hopper.name}.` } };
  return def;
}

export const randomSeed = () => 1 + Math.floor(Math.random() * 99999);
