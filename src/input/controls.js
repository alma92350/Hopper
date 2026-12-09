// Keyboard + pointer-lock mouse input. Exposes normalised axes in `state`.
export class Controls {
  constructor(canvas, overlay) {
    this.keys = new Set();
    this.lookX = 0; this.lookY = 0;
    this.canvas = canvas;
    this.overlay = overlay;

    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    overlay.addEventListener('click', () => canvas.requestPointerLock());
    document.addEventListener('pointerlockchange', () => {
      overlay.hidden = document.pointerLockElement === canvas;
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.lookX += e.movementX; this.lookY += e.movementY;
    });
  }

  axis(pos, neg) { return (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0); }

  get state() {
    return {
      pitch: this.axis('KeyW', 'KeyS'),
      roll: this.axis('KeyD', 'KeyA'),
      yaw: this.axis('KeyQ', 'KeyE'),
      thrust: this.axis('Space', 'ShiftLeft'),
      lookX: this.lookX, lookY: this.lookY,
    };
  }

  consumeLook() { this.lookX = 0; this.lookY = 0; }
}
