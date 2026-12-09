import { DEFAULT_KEYS } from '../input/controls.js?v=c124228';
import { exportSave, importSave } from '../core/storage.js?v=c124228';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const NICE = { ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Space: 'Space', Escape: 'Esc', ArrowUp: '\u2191', ArrowDown: '\u2193', ArrowLeft: '\u2190', ArrowRight: '\u2192' };
const keyName = (c) => NICE[c] || c.replace(/^Key/, '').replace(/^Digit/, '');

// The settings tab: sliders, toggles, key remapping, save export/import.
export function settingsPanel({ app, controls, apply, rerender }) {
  const { t, save } = app, S = save.settings;
  return (box) => {
    box.innerHTML = '';
    const row = (label, ctrl) => { const r = el('label', 'srow'); r.append(el('span', '', label), ctrl); box.append(r); return r; };
    const slider = (key, min, max, step, fmt = (v) => v) => {
      const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = S[key];
      const out = el('b', '', fmt(S[key]));
      i.oninput = () => { S[key] = +i.value; out.textContent = fmt(S[key]); apply(); app.persist(); };
      const w = el('span', 'ctl'); w.append(i, out); return w;
    };
    const toggle = (key) => {
      const i = el('input'); i.type = 'checkbox'; i.checked = !!S[key];
      i.onchange = () => { S[key] = i.checked; apply(); app.persist(); rerender(); };
      return i;
    };
    const select = (key, options) => {
      const s = el('select');
      for (const [v, l] of options) { const o = el('option', '', l); o.value = v; s.append(o); }
      s.value = S[key];
      s.onchange = () => { S[key] = s.value; apply(); app.persist(); rerender(); };
      return s;
    };

    box.append(el('h3', '', t('set.audio')));
    row(t('set.master'), slider('master', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'));
    row(t('set.music'), slider('music', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'));
    box.append(el('h3', '', t('set.display')));
    row(t('set.fov'), slider('fov', 60, 100, 1, (v) => v + '°'));
    row(t('set.hud'), slider('hudOpacity', 0.3, 1, 0.05, (v) => Math.round(v * 100) + '%'));
    row(t('set.quality'), select('quality', [['auto', 'Auto'], ['high', t('set.high')], ['low', t('set.low')]]));
    row(t('set.fps'), toggle('showFps'));
    box.append(el('h3', '', t('set.access')));
    row(t('set.motion'), toggle('reducedMotion'));
    row(t('set.ghost'), toggle('showGhost'));
    row(t('set.cb'), toggle('colorblind'));
    row(t('set.unlock'), toggle('unlockAll'));
    row(t('set.lang'), select('lang', [['en', 'English'], ['fr', 'Français']]));

    box.append(el('h3', '', t('set.keys')));
    const grid = el('div', 'keygrid');
    for (const action of Object.keys(DEFAULT_KEYS)) {
      const b = el('button', 'ghost keybtn', keyName(controls.bind[action]));
      b.onclick = () => {
        b.textContent = t('set.press');
        controls.capture((code) => {
          if (code === 'Escape' && action !== 'pause') { rerender(); return; }
          const other = Object.keys(DEFAULT_KEYS).find((a) => a !== action && controls.bind[a] === code);
          const old = controls.bind[action];
          S.keys[action] = code; if (other) S.keys[other] = old;   // swap on conflict
          controls.setBindings(S.keys); app.persist(); rerender();
        });
      };
      grid.append(el('span', '', t('act.' + action)), b);
    }
    box.append(grid);
    const reset = el('button', 'ghost', t('set.resetKeys'));
    reset.onclick = () => { S.keys = {}; controls.setBindings({}); app.persist(); rerender(); };
    box.append(reset);

    box.append(el('h3', '', t('set.data')));
    const ex = el('button', 'ghost', t('set.export'));
    ex.onclick = () => {
      const a = el('a'); a.href = URL.createObjectURL(new Blob([exportSave(save)], { type: 'application/json' })); a.download = 'hopper-save.json'; a.click();
    };
    const im = el('button', 'ghost', t('set.import')), file = el('input'); file.type = 'file'; file.accept = 'application/json'; file.hidden = true;
    im.onclick = () => file.click();
    file.onchange = async () => {
      try {
        const data = importSave(await file.files[0].text());
        for (const k of Object.keys(save)) delete save[k];
        Object.assign(save, data); app.persist(); apply(); rerender();
      } catch { alert(t('set.badfile')); }
    };
    const wipe = el('button', 'ghost', t('set.reset'));
    wipe.onclick = () => {
      if (!confirm(t('set.confirm'))) return;
      const fresh = importSave('null');
      for (const k of Object.keys(save)) delete save[k];
      Object.assign(save, fresh); app.persist(); apply(); rerender();
    };
    box.append(ex, im, file, wipe);
  };
}
