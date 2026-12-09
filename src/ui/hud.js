const $ = (id) => document.getElementById(id);
const el = {
  alt: $('h-alt'), vs: $('h-vs'), hs: $('h-hs'), tilt: $('h-tilt'), fuel: $('h-fuel'), thr: $('h-thr'), lim: $('h-lim'),
  dist: $('h-dist'), timer: $('timer'), msg: $('msg'), warn: $('warn'), assist: $('assist'),
  marker: $('marker'), adi: $('adi'), obj: $('obj'), wind: $('h-wind'), warrow: $('h-warrow'), windRow: $('wind-row'),
};
const ctx = el.adi.getContext('2d');
const ASSIST = ['MANUAL', 'RATE DAMPING', 'AUTO-LEVEL'];

function setClass(node, cls) { node.classList.remove('ok', 'caution', 'bad'); node.classList.add(cls); }

function drawADI(pitch, roll) {
  const w = 140, c = w / 2;
  ctx.clearRect(0, 0, w, w);
  ctx.save();
  ctx.beginPath(); ctx.arc(c, c, c - 2, 0, 7); ctx.clip();
  ctx.translate(c, c); ctx.rotate(-roll);
  const off = pitch * 110;
  ctx.fillStyle = '#16314d'; ctx.fillRect(-w, -w * 2 + off, w * 2, w * 2);
  ctx.fillStyle = '#4a3a28'; ctx.fillRect(-w, off, w * 2, w * 2);
  ctx.strokeStyle = '#cfe'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-w, off); ctx.lineTo(w, off); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffb030'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(c - 34, c); ctx.lineTo(c - 10, c); ctx.lineTo(c, c + 8); ctx.lineTo(c + 10, c); ctx.lineTo(c + 34, c); ctx.stroke();
}

export const hud = {
  show(v) { $('hud').hidden = !v; },

  update(flight, mission, camera, V3, sound, extraWarn = '') {
    const f = flight, tol = f.tol, vs = f.vel.y, agl = f.agl, hs = f.hSpeed, tilt = f.tilt * 180 / Math.PI;
    el.alt.textContent = Math.max(0, agl).toFixed(0);
    el.vs.textContent = vs.toFixed(1);
    el.hs.textContent = hs.toFixed(1);
    el.tilt.textContent = tilt.toFixed(0);
    el.fuel.style.width = (100 * f.fuel / f.fuel0).toFixed(0) + '%';
    el.fuel.style.background = f.fuel / f.fuel0 < 0.15 ? 'var(--bad)' : 'var(--fg)';
    el.thr.style.width = (100 * f.throttle).toFixed(0) + '%';

    const down = -vs;
    const near = agl < 150;
    setClass(el.vs, !near || down <= tol.soft ? 'ok' : down <= tol.hard ? 'caution' : 'bad');
    setClass(el.hs, hs <= tol.horizontal || !near ? 'ok' : hs <= tol.horizontal * 1.8 ? 'caution' : 'bad');
    setClass(el.tilt, f.tilt <= tol.tilt ? 'ok' : f.tilt <= tol.tilt * 1.5 ? 'caution' : 'bad');
    el.lim.textContent = `SAFE TOUCHDOWN: V<${tol.soft.toFixed(1)}  H<${tol.horizontal.toFixed(1)}  TILT<${(tol.tilt * 180 / Math.PI).toFixed(0)}°`;

    const wsp = Math.hypot(f.windX, f.windZ);
    el.windRow.hidden = f.world.atmosphere.surfaceDensity === 0;
    el.wind.textContent = wsp.toFixed(0);
    const fwd = new V3(0, 0, -1).applyQuaternion(f.q), rgt = new V3(1, 0, 0).applyQuaternion(f.q);
    el.warrow.style.transform = `rotate(${Math.atan2(f.windX * rgt.x + f.windZ * rgt.z, f.windX * fwd.x + f.windZ * fwd.z) * 57.3}deg)`;
    const tut = mission.tutorial;
    if (tut && !tut.done) {
      const st = tut.step, extra = st.type === 'hover' ? ` (${Math.min(st.seconds, tut.timer).toFixed(0)}/${st.seconds} s)` : '';
      el.obj.innerHTML = `<span>TUTORIAL ${tut.index + 1}/${tut.steps.length} \u00b7 ${st.text}${extra}</span>`;
    } else {
      el.obj.innerHTML = `<span>${mission.objective}${f.payload ? ` \u00b7 cargo ${f.payload} kg` : ''}</span>`;
    }
    el.dist.textContent = mission.distanceToTarget(f.pos).toFixed(0);
    const t = Math.floor(mission.time);
    el.timer.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    el.assist.textContent = `ASSIST: ${ASSIST[f.assist]}  [F]`;

    let msg = mission.message;
    if (mission.onPad && mission.state === 'active') msg = 'On the pad: hold still...';
    el.msg.textContent = msg;

    let warn = '';
    if (f.fuel / f.fuel0 < 0.15 && f.fuel > 0) warn = 'LOW FUEL';
    if (f.fuel <= 0) warn = 'NO FUEL';
    if (!f.grounded && near && down > tol.hard && agl < Math.max(15, down * 3)) warn = 'PULL UP';
    if (!warn && f.grounded && f.world.friction !== undefined && hs > 0.3) warn = 'SLIDING';
    if (!warn) warn = extraWarn;
    el.warn.textContent = warn;
    if (warn && sound) sound.beep(warn === 'PULL UP' ? 0.25 : 0.9);

    // attitude indicator
    const fw = new V3(0, 0, -1).applyQuaternion(f.q), rt = new V3(1, 0, 0).applyQuaternion(f.q);
    drawADI(Math.asin(Math.max(-1, Math.min(1, fw.y))), Math.asin(Math.max(-1, Math.min(1, rt.y))));

    // target marker projected on screen (clamped to the edge when off-screen)
    const goal = mission.goal, mc = mission.phase === 'pickup' ? '#4aa8ff' : '#33ff88';
    el.marker.style.color = mc; el.marker.firstElementChild.style.borderColor = mc;
    const p = new V3(goal.x, f.terrain.heightAt(goal.x, goal.z) + 30, goal.z).project(camera);
    const behind = p.z > 1;
    let x = p.x, y = p.y;
    if (behind) { x = -x; y = -y; }
    const m = 0.9, k = Math.max(Math.abs(x) / m, Math.abs(y) / m, 1);
    x /= k; y /= k;
    el.marker.hidden = false;
    el.marker.style.transform = `translate(${((x + 1) / 2) * innerWidth - 9}px, ${((1 - y) / 2) * innerHeight - 9}px)`;
    el.marker.lastElementChild.textContent = `${mission.distanceToTarget(f.pos).toFixed(0)} m`;
  },
};
