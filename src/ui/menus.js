import { dailyPick } from '../game/daily.js?v=c124228';
import { generateMission, randomSeed } from '../game/generator.js?v=c124228';
import { loadGhost } from '../game/ghost.js?v=c124228';
import * as P from '../game/progression.js?v=c124228';
import { loc } from '../core/i18n.js?v=c124228';

const $ = (id) => document.getElementById(id);
const MEDAL = { none: '', bronze: ' · bronze', silver: ' · silver', gold: ' · GOLD' };
const WORLD_LABEL = { moon: 'MOON', mars: 'MARS', asteroid: 'ASTEROID', ocean: 'OCEAN WORLD', ice: 'ICE MOON', venus: 'VENUS', gas: 'GAS GIANT' };

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

// Tabbed main menu. `app` supplies data and callbacks (see main.js).
export function createMenus(app) {
  const panels = new Map(); // name -> { label, render(container) }
  let tab = 'missions', selected = app.initial, hopperPick = null, seq = 0;

  const cadet = () => app.difficulties[app.save.settings.difficulty] || app.difficulties.cadet;
  const hopperFor = (def) => {
    const pref = app.save.hopper[def.id];
    return pref && (app.save.owned.includes(pref) || pref === def.hopper) ? pref : def.hopper;
  };
  const available = (def) => {   // hoppers shown for a mission: the free loaner plus anything you own
    const ids = new Set([def.hopper, ...app.save.owned]);
    return app.hopperList.filter((h) => ids.has(h.id));
  };

  function renderCredits() { $('credits').textContent = `${app.save.credits} cr`; }

  function renderTabs() {
    const nav = $('tabs'); nav.innerHTML = '';
    const order = ['missions', 'hangar', ...[...panels.keys()]];
    for (const name of order) {
      const b = el('button', 'ghost' + (name === tab ? ' sel' : ''), name === 'missions' ? app.t('menu.missions') : name === 'hangar' ? app.t('menu.hangar') : panels.get(name).label());
      b.onclick = () => { tab = name; app.sound()?.click(); render(); };
      nav.append(b);
    }
    for (const name of ['missions', 'hangar', ...panels.keys()]) { const t = $(`tab-${name}`); if (t) t.hidden = name !== tab; }
  }

  // ---------------- missions ----------------
  // on narrow screens the selected-mission card sits above the list: bring it into view
  const toTop = () => { if (matchMedia('(max-width: 700px)').matches) document.getElementById('menu').scrollTo({ top: 0, behavior: 'smooth' }); };
  async function renderMissions() {
    const me = ++seq, def = selected;
    const list = $('m-list'); list.innerHTML = '';
    const daily = dailyPick(app.missions, app.save);
    if (daily) {
      const rec = app.save.daily?.[daily.key];
      const b = el('button', 'ghost mcard daily' + (app.dailyActive && selected === daily.def ? ' sel' : ''),
        `★ ${app.t('menu.daily')}: ${loc(daily.def, 'title').toUpperCase()}<small>${rec ? `best today ${rec.best}${MEDAL[rec.medal]}` : app.t('menu.dailyBlurb')}</small>`);
      b.onclick = () => { selected = daily.def; hopperPick = null; toTop(); app.dailyActive = daily; app.sound()?.click(); renderMissions(); };
      list.append(b);
    }
    // procedural contracts: pick a world (or any) and get a fresh, flyable mission
    const unlockedWorlds = [...new Set(app.missions.filter((m) => P.isUnlocked(m, app.save)).map((m) => m.world))];
    const gen = el('div', 'gen');
    gen.append(el('div', 'group-label', `🎲 ${app.t('menu.random')}`));
    const grow = el('div', 'choices wrap');
    for (const w of ['any', ...unlockedWorlds]) {
      const b = el('button', 'ghost chip' + (selected.generated && (w === 'any' ? app.genAny : app.genAny === false && selected.world === w) ? ' sel' : ''), w === 'any' ? app.t('menu.any') : (WORLD_LABEL[w] || w).toUpperCase());
      b.onclick = () => {
        const wid = w === 'any' ? unlockedWorlds[Math.floor(Math.random() * unlockedWorlds.length)] : w;
        const diffIdx = Object.keys(app.difficulties).indexOf(app.save.settings.difficulty);
        selected = generateMission({ world: app.worlds[wid], seed: randomSeed(), hoppers: app.hopperList, difficulties: app.difficulties, tier: Math.max(0, Math.min(2, diffIdx - 1)) });
        app.genAny = w === 'any'; hopperPick = null; app.dailyActive = null; app.sound()?.click(); toTop(); renderMissions();
      };
      grow.append(b);
    }
    gen.append(grow); list.append(gen);
    const groups = new Map();
    for (const m of app.missions) (groups.get(m.world) || groups.set(m.world, []).get(m.world)).push(m);
    for (const [w, ms] of groups) {
      list.append(el('div', 'group-label', WORLD_LABEL[w] || w.toUpperCase()));
      const row = el('div', 'choices wrap');
      for (const m of ms) {
        const r = app.save.missions[m.id], open = P.isUnlocked(m, app.save);
        const b = el('button', 'ghost mcard' + (m === def ? ' sel' : '') + (open ? '' : ' locked'),
          `${open ? '' : '🔒 '}${loc(m, 'title').toUpperCase()}<small>${open ? (r ? `best ${r.best}${MEDAL[r.medal]}` : m.type.replace('_', ' ')) : `${app.t('menu.needs')} ${loc(app.missionById[m.unlock.mission], 'title')} (${m.unlock.medal})`}</small>`);
        b.onclick = () => { selected = m; hopperPick = null; app.dailyActive = null; toTop(); app.sound()?.click(); renderMissions(); };
        row.append(b);
      }
      list.append(row);
    }

    const launch = $('launch');
    launch.disabled = true; launch.textContent = app.t('menu.loading');
    const c = await app.load(def);
    if (me !== seq) return; // selection changed while loading
    const open = P.isUnlocked(def, app.save);
    $('m-title').textContent = loc(def, 'title').toUpperCase();
    $('m-brief').textContent = loc(def, 'briefing');
    const rec = app.save.missions[def.id];
    $('m-meta').textContent = `${c.world.name} · g ${c.world.gravity} m/s²` + (c.world.atmosphere.surfaceDensity ? ' · atmosphere' : ' · vacuum') + (rec ? ` · best ${rec.best}${MEDAL[rec.medal]}` : '') + (!def.generated && loadGhost(def.id) ? ' · ghost saved' : '');

    // hopper picker
    const hp = $('m-hopper'); hp.innerHTML = '';
    const chosen = hopperPick && available(def).some((h) => h.id === hopperPick) ? hopperPick : hopperFor(def);
    let okChosen = false;
    for (const h of available(def)) {
      const problem = P.flightProblem(h, def, c.world, app.difficulties[app.save.settings.difficulty]);
      const owned = app.save.owned.includes(h.id);
      const b = el('button', 'ghost' + (h.id === chosen ? ' sel' : ''), `${h.name.toUpperCase()}<small>${problem ? problem : owned ? 'owned' : 'loaner'}</small>`);
      b.classList.add('mcard');
      if (problem) b.classList.add('locked');
      b.onclick = () => { if (problem) return; hopperPick = h.id; if (!def.generated) { app.save.hopper[def.id] = h.id; app.persist(); } app.sound()?.click(); renderMissions(); };
      hp.append(b);
      if (h.id === chosen && !problem) okChosen = true;
    }
    const dbox = $('m-diff'); dbox.innerHTML = '';
    for (const [k, d] of Object.entries(app.difficulties)) {
      const b = el('button', 'ghost' + (k === app.save.settings.difficulty ? ' sel' : ''), d.name.toUpperCase());
      b.onclick = () => { app.save.settings.difficulty = k; app.persist(); app.sound()?.click(); renderMissions(); };
      dbox.append(b);
    }
    $('m-blurb').textContent = cadet().blurb;
    launch.disabled = !open || !okChosen;
    launch.textContent = !open ? app.t('menu.locked') : !okChosen ? app.t('menu.pickHopper') : app.t('menu.launch');
    launch.onclick = () => app.launch({ def, hopperId: chosen, diffKey: app.save.settings.difficulty, daily: app.dailyActive && app.dailyActive.def === def ? app.dailyActive : null });
  }

  // ---------------- hangar ----------------
  function renderHangar() {
    const box = $('h-list'); box.innerHTML = '';
    for (const h of app.hopperList) {
      const owned = app.save.owned.includes(h.id);
      const card = el('div', 'hcard' + (owned ? ' owned' : ''));
      card.append(el('h3', '', h.name.toUpperCase()), el('p', 'meta', h.description));
      const stats = P.applyUpgrades(h, app.save.upgrades[h.id]);
      card.append(el('p', 'stats', `mass ${stats.dryMass} kg · thrust ${(stats.maxThrust / 1000).toFixed(1)} kN · fuel ${Math.round(stats.fuelCapacity)} kg` + (stats.cargoCapacity ? ` · cargo ${stats.cargoCapacity} kg` : '') + (stats.buoyancy ? ' · buoyant' : '')));
      if (!owned) {
        const b = el('button', app.save.credits >= h.price ? '' : 'ghost locked', `${app.t('hangar.buy')} · ${h.price} cr`);
        b.onclick = () => { const r = P.buyHopper(app.save, h); if (r.ok) { app.persist(); app.sound()?.success(); render(); } };
        card.append(b);
      } else {
        const row = el('div', 'choices wrap');
        for (const [k, u] of Object.entries(P.UPGRADES)) {
          const lvl = app.save.upgrades[h.id]?.[k] || 0, max = lvl >= P.MAX_LEVEL, cost = P.upgradeCost(lvl);
          const b = el('button', 'ghost up' + (!max && app.save.credits < cost ? ' locked' : ''), `${app.t('up.' + k).toUpperCase()} ${'■'.repeat(lvl)}${'□'.repeat(P.MAX_LEVEL - lvl)}<small>${max ? app.t('hangar.max') : `${cost} cr`} · ${u.blurb}</small>`);
          b.onclick = () => { const r = P.buyUpgrade(app.save, h.id, k); if (r.ok) { app.persist(); app.sound()?.click(); render(); } };
          row.append(b);
        }
        card.append(row);
      }
      box.append(card);
    }
  }

  function render() {
    renderCredits(); renderTabs();
    if (tab === 'missions') renderMissions();
    else if (tab === 'hangar') renderHangar();
    else panels.get(tab)?.render($(`tab-${tab}`));
  }

  return {
    render,
    select(def) { selected = def; },
    get selected() { return selected; },
    addPanel(name, label, renderFn) {
      panels.set(name, { label, render: renderFn });
      if (!$(`tab-${name}`)) { const d = el('div', 'tab'); d.id = `tab-${name}`; d.hidden = true; $('tabs').after(d); }
    },
    show(name) { tab = name; render(); },
  };
}
