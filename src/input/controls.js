// Keyboard (remappable) + gamepad input.
//   state       continuous axes, merged from keyboard and the first connected gamepad
//   on(action)  one-shot actions: assist, restart, pause, mute (keyboard or gamepad buttons)
export const DEFAULT_KEYS = {
  pitchDown: 'KeyW', pitchUp: 'KeyS', rollRight: 'KeyD', rollLeft: 'KeyA', yawLeft: 'KeyQ', yawRight: 'KeyE',
  throttleUp: 'Space', throttleDown: 'ShiftLeft', full: 'KeyZ', cut: 'KeyX',
  assist: 'KeyF', restart: 'KeyR', pause: 'Escape', mute: 'KeyM',
};
const ALIASES = { pause: ['KeyP'], pitchDown: ['ArrowUp'], pitchUp: ['ArrowDown'], rollRight: ['ArrowRight'], rollLeft: ['ArrowLeft'] };
const PAD_BUTTONS = { 3: 'assist', 9: 'pause', 2: 'restart' }; // Y, Start, X
const dead = (v, d = 0.15) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

export class Controls {
  constructor(keys = {}) {
    this.keys = new Set();
    this.handlers = new Map();
    this.padPrev = [];
    this.capturing = null;
    this.touch = null; // filled in by createTouch()
    this.setBindings(keys);
    addEventListener('keydown', (e) => {
      if (this.capturing) { e.preventDefault(); const cb = this.capturing; this.capturing = null; cb(e.code); return; }
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const [action, code] of Object.entries(this.bind)) {
        if ((code === e.code || ALIASES[action]?.includes(e.code)) && this.handlers.has(action)) this.handlers.get(action)();
      }
      if (e.code === 'Enter') this.handlers.get('enter')?.();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  setBindings(keys) { this.bind = { ...DEFAULT_KEYS, ...keys }; }
  on(action, fn) { this.handlers.set(action, fn); }
  capture(cb) { this.capturing = cb; }           // next key press is passed to cb instead of the game
  cancelCapture() { this.capturing = null; }

  held(action) {
    return this.keys.has(this.bind[action]) || (ALIASES[action] || []).some((c) => this.keys.has(c));
  }
  axis(pos, neg) { return (this.held(pos) ? 1 : 0) - (this.held(neg) ? 1 : 0); }

  pad() {
    const pads = navigator.getGamepads?.() || [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  // Call once per frame: fires one-shot gamepad button actions on press.
  poll() {
    const p = this.pad();
    if (!p) { this.padPrev = []; return; }
    for (const [i, action] of Object.entries(PAD_BUTTONS)) {
      const down = !!p.buttons[i]?.pressed;
      if (down && !this.padPrev[i]) this.handlers.get(action)?.();
      this.padPrev[i] = down;
    }
  }

  get state() {
    const k = {
      pitch: this.axis('pitchDown', 'pitchUp'), roll: this.axis('rollRight', 'rollLeft'), yaw: this.axis('yawLeft', 'yawRight'),
      thrust: this.axis('throttleUp', 'throttleDown'), full: this.held('full'), cut: this.held('cut'),
    };
    const pick = (a, b) => (Math.abs(b) > Math.abs(a) ? b : a);
    const t = this.touch;
    if (t) {
      k.roll = pick(k.roll, t.roll); k.pitch = pick(k.pitch, t.pitch); k.yaw = pick(k.yaw, t.yaw); k.thrust = pick(k.thrust, t.thrust);
      k.full = k.full || t.full; k.cut = k.cut || t.cut;
    }
    const p = this.pad();
    if (p) {
      k.roll = pick(k.roll, dead(p.axes[0] || 0));
      k.pitch = pick(k.pitch, -dead(p.axes[1] || 0));   // stick forward = nose down
      k.yaw = pick(k.yaw, -dead(p.axes[2] || 0));       // right stick right = yaw right
      k.thrust = pick(k.thrust, (p.buttons[7]?.value || 0) - (p.buttons[6]?.value || 0));
      k.full = k.full || !!p.buttons[0]?.pressed;       // A
      k.cut = k.cut || !!p.buttons[1]?.pressed;         // B
    }
    return k;
  }
}
