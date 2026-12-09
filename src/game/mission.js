import { Tutorial } from './tutorial.js?v=c124228';
// Mission state machine + scoring (pure logic).
export const SETTLE_TIME = 2;

export function computeScore({ quality, vV, tol, fuelFrac, time, par, multiplier, medals, scoring = {}, centerFrac = 0 }) {
  const soft = Math.max(0, 1 - vV / tol.soft);
  const parts = {
    landing: 1000,
    softness: Math.round(500 * soft),
    fuel: Math.round(500 * fuelFrac),
    time: Math.round(300 * Math.min(1, par / Math.max(time, 1))),
    perfect: quality === 'perfect' ? 200 : 0,
    accuracy: scoring.accuracy ? Math.round(300 * Math.max(0, centerFrac)) : 0,
    cargo: scoring.cargo || 0,
  };
  const raw = Object.values(parts).reduce((a, b) => a + b, 0);
  const score = Math.round(raw * multiplier);
  const medal = score >= medals.gold ? 'gold' : score >= medals.silver ? 'silver' : score >= medals.bronze ? 'bronze' : 'none';
  return { score, medal, parts, multiplier };
}

export class Mission {
  constructor(def, difficulty, hopper) {
    this.def = def;
    this.difficulty = difficulty;
    this.hopper = hopper;
    this.restart();
  }

  restart() {
    this.state = 'active';
    this.time = 0;
    this.settle = 0;
    this.onPad = false;
    this.message = '';
    this.failReason = '';
    this.result = null;
    this.lastTouch = null;
    this.phase = this.def.cargo ? 'pickup' : 'deliver';
    this.tutorial = this.def.tutorial ? new Tutorial(this.def.tutorial) : null;
  }

  // The pad the player should currently be heading for.
  get goal() { return this.phase === 'pickup' ? this.def.pickup : this.def.target; }

  get objective() {
    if (this.phase === 'pickup') return 'Land on the BLUE pad to load cargo';
    return this.def.cargo ? 'Deliver the cargo to the GREEN pad' : 'Land on the GREEN pad';
  }

  distanceToTarget(pos) {
    return Math.hypot(this.goal.x - pos.x, this.goal.z - pos.z);
  }

  fail(reason) { this.state = 'fail'; this.failReason = reason; }

  update(flight, dt, input = {}) {
    if (this.state !== 'active') return;
    this.time += dt;

    for (const ev of flight.events) {
      if (ev.type === 'touchdown') {
        this.lastTouch = ev;
        this.message = this.distanceToTarget(flight.pos) <= this.goal.r
          ? '' : 'Touchdown off the pad: hop to the marker';
      } else if (ev.type === 'crash') {
        this.fail(ev.reason === 'tilt' ? 'The hopper tipped over.' : ev.reason === 'crush' ? 'Crushed: you sank below the pressure limit. Stay above the clouds.' : ev.reason === 'water' ? 'Splashdown: the hopper sank. Land on a pad, not the sea.' : 'Impact too fast: the hopper was destroyed.');
      } else if (ev.type === 'fuelEmpty') {
        this.message = 'OUT OF FUEL';
      }
    }
    flight.events.length = 0;
    if (this.state !== 'active') return;

    this.tutorial?.update(flight, this, input, dt);
    this.onPad = flight.grounded && this.distanceToTarget(flight.pos) <= this.goal.r;
    this.settle = this.onPad && flight.hSpeed < 0.3 ? this.settle + dt : 0; // sliding on ice does not count as holding still

    if (this.phase === 'pickup') {
      if (this.settle >= SETTLE_TIME) {
        this.phase = 'deliver';
        flight.payload = this.def.cargo.mass;
        this.lastTouch = null; // the delivery needs its own touchdown
        this.settle = 0; this.onPad = false;
        this.message = `Cargo loaded (${this.def.cargo.mass} kg). Deliver it to the green pad`;
      }
    } else if (this.settle >= SETTLE_TIME && this.lastTouch && (!this.tutorial || this.tutorial.onLast)) {
      this.state = 'success';
      this.tutorial?.complete();
      this.result = computeScore({
        quality: this.lastTouch.quality,
        vV: this.lastTouch.vV,
        tol: flight.tol,
        fuelFrac: flight.fuel / flight.fuel0,
        time: this.time,
        par: this.def.par.time,
        multiplier: this.difficulty.score,
        medals: this.def.medals,
        scoring: this.def.scoring,
        centerFrac: 1 - this.distanceToTarget(flight.pos) / this.def.target.r,
      });
    }
    if (this.state !== 'active') return;

    if (flight.fuel <= 0 && flight.grounded && !this.onPad) {
      this.fail('Stranded off the pad with no fuel.');
    } else if (Math.hypot(flight.pos.x, flight.pos.z) > flight.terrain.extent * 0.97) {
      this.fail('You flew out of the mission area.');
    }
  }
}
