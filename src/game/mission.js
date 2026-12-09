// Mission state machine + scoring (pure logic).
export const SETTLE_TIME = 2;

export function computeScore({ quality, vV, tol, fuelFrac, time, par, multiplier, medals }) {
  const soft = Math.max(0, 1 - vV / tol.soft);
  const parts = {
    landing: 1000,
    softness: Math.round(500 * soft),
    fuel: Math.round(500 * fuelFrac),
    time: Math.round(300 * Math.min(1, par / Math.max(time, 1))),
    perfect: quality === 'perfect' ? 200 : 0,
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
  }

  distanceToTarget(pos) {
    return Math.hypot(this.def.target.x - pos.x, this.def.target.z - pos.z);
  }

  fail(reason) { this.state = 'fail'; this.failReason = reason; }

  update(flight, dt) {
    if (this.state !== 'active') return;
    this.time += dt;

    for (const ev of flight.events) {
      if (ev.type === 'touchdown') {
        this.lastTouch = ev;
        this.message = this.distanceToTarget(flight.pos) <= this.def.target.r
          ? '' : 'Touchdown off the pad: hop to the green marker';
      } else if (ev.type === 'crash') {
        this.fail(ev.reason === 'tilt' ? 'The hopper tipped over.' : 'Impact too fast: the hopper was destroyed.');
      } else if (ev.type === 'fuelEmpty') {
        this.message = 'OUT OF FUEL';
      }
    }
    flight.events.length = 0;
    if (this.state !== 'active') return;

    this.onPad = flight.grounded && this.distanceToTarget(flight.pos) <= this.def.target.r;
    this.settle = this.onPad ? this.settle + dt : 0;

    if (this.settle >= SETTLE_TIME && this.lastTouch) {
      this.state = 'success';
      this.result = computeScore({
        quality: this.lastTouch.quality,
        vV: this.lastTouch.vV,
        tol: flight.tol,
        fuelFrac: flight.fuel / flight.fuel0,
        time: this.time,
        par: this.def.par.time,
        multiplier: this.difficulty.score,
        medals: this.def.medals,
      });
    } else if (flight.fuel <= 0 && flight.grounded && !this.onPad) {
      this.fail('Stranded off the pad with no fuel.');
    } else if (Math.hypot(flight.pos.x, flight.pos.z) > flight.terrain.extent * 0.97) {
      this.fail('You flew out of the mission area.');
    }
  }
}
