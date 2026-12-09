// Data-driven step sequence for the tutorial mission (pure logic).
// Step types: throttle, altitude, hover, input, hspeed, hspeedBelow, near, land.
export class Tutorial {
  constructor(steps) { this.steps = steps; this.index = 0; this.timer = 0; }

  get step() { return this.steps[this.index]; }
  get done() { return this.index >= this.steps.length; }
  get onLast() { return this.index === this.steps.length - 1; } // the "land" step: finished by the mission
  complete() { this.index = this.steps.length; }

  // Returns true when the current step was just completed.
  update(flight, mission, input, dt) {
    if (this.done || this.onLast) return false;
    const s = this.step;
    let ok = false;
    switch (s.type) {
      case 'throttle': ok = flight.throttle >= s.min; break;
      case 'altitude': ok = flight.agl >= s.min; break;
      case 'hover': {
        const inBand = flight.agl >= s.min && flight.agl <= s.max && Math.abs(flight.vel.y) <= s.vs;
        this.timer = inBand ? this.timer + dt : 0;
        ok = this.timer >= s.seconds;
        break;
      }
      case 'input': ok = Math.abs(input[s.axis] || 0) > 0; break;
      case 'hspeed': ok = flight.hSpeed >= s.min; break;
      case 'hspeedBelow': ok = flight.hSpeed <= s.max; break;
      case 'near': ok = mission.distanceToTarget(flight.pos) <= s.radius; break;
      default: throw new Error(`unknown tutorial step type: ${s.type}`);
    }
    if (ok) { this.index++; this.timer = 0; }
    return ok;
  }
}
