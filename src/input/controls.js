// Keyboard input. `state` gives continuous axes; `on(code, fn)` gives one-shot key presses.
export class Controls {
  constructor() {
    this.keys = new Set();
    this.handlers = new Map();
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.handlers.get(e.code)?.();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  on(code, fn) { this.handlers.set(code, fn); }
  axis(pos, neg) { return (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0); }

  get state() {
    const k = this.keys;
    return {
      pitch: this.axis('KeyW', 'KeyS') || this.axis('ArrowUp', 'ArrowDown'),
      roll: this.axis('KeyD', 'KeyA') || this.axis('ArrowRight', 'ArrowLeft'),
      yaw: this.axis('KeyQ', 'KeyE'),
      thrust: this.axis('Space', 'ShiftLeft'),
      full: k.has('KeyZ'),
      cut: k.has('KeyX'),
    };
  }
}
