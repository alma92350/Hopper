// On-screen touch controls: left stick (roll/pitch), right throttle strip, yaw / FULL / CUT / assist / pause buttons.
// Writes into controls.touch, which Controls.state merges with keyboard and gamepad.
export const isTouchDevice = () => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in globalThis;

export function createTouch(controls, root = document.body) {
  const T = controls.touch = { roll: 0, pitch: 0, yaw: 0, thrust: 0, full: false, cut: false };
  const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; };
  const wrap = el('tc'); wrap.hidden = true;
  const stick = el('tc-stick', '<i></i>'), knob = stick.firstChild;
  const thr = el('tc-thr', '<b>THR</b><i></i>'), thrKnob = thr.querySelector('i');
  const btn = (cls, label, down, up) => {
    const b = el('tc-btn ' + cls, label);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); down(); });
    const end = () => { b.classList.remove('on'); up?.(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    return b;
  };
  const act = (a) => () => controls.handlers.get(a)?.();
  wrap.append(stick, thr,
    btn('yl', '&#8630;', () => { T.yaw = 1; }, () => { T.yaw = 0; }),
    btn('yr', '&#8631;', () => { T.yaw = -1; }, () => { T.yaw = 0; }),
    btn('full', 'FULL', () => { T.full = true; }, () => { T.full = false; }),
    btn('cut', 'CUT', () => { T.cut = true; }, () => { T.cut = false; }),
    btn('assist', 'ASSIST', act('assist')),
    btn('pause', '&#10074;&#10074;', act('pause')));
  root.append(wrap);

  // generic drag: reports offset from the touch-down point, clamped to `max` px
  const drag = (node, max, move, end) => {
    let id = null, ox = 0, oy = 0;
    node.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; node.setPointerCapture(id); ox = e.clientX; oy = e.clientY; move(0, 0); });
    node.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      move(Math.max(-1, Math.min(1, (e.clientX - ox) / max)), Math.max(-1, Math.min(1, (e.clientY - oy) / max)));
    });
    const up = (e) => { if (e.pointerId !== id) return; id = null; end(); };
    node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
  };
  drag(stick, 55, (x, y) => { T.roll = x; T.pitch = -y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; },
    () => { T.roll = T.pitch = 0; knob.style.transform = ''; });
  drag(thr, 60, (x, y) => { T.thrust = -y; thrKnob.style.transform = `translateY(${y * 50}px)`; },
    () => { T.thrust = 0; thrKnob.style.transform = ''; });

  return {
    show(on) { wrap.hidden = !on; if (!on) { Object.assign(T, { roll: 0, pitch: 0, yaw: 0, thrust: 0, full: false, cut: false }); } },
    enable() { document.body.classList.add('touch'); },
  };
}
