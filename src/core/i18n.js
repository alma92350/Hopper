// UI strings. English is the source; other languages override keys and fall back to English.
const EN = {
  'menu.missions': 'MISSIONS', 'menu.hangar': 'HANGAR', 'menu.settings': 'SETTINGS',
  'menu.loading': 'LOADING...', 'menu.launch': 'LAUNCH', 'menu.locked': 'LOCKED', 'menu.pickHopper': 'PICK A HOPPER',
  'hangar.buy': 'BUY',
  'keys.help': '<b>Space</b>/<b>Shift</b> throttle up/down · <b>Z</b> full · <b>X</b> cut<br><b>W S</b> pitch · <b>A D</b> roll · <b>Q E</b> yaw · <b>F</b> flight assist · <b>R</b> restart · <b>M</b> mute · <b>Esc</b> pause',
};
const LANGS = { en: EN };
let current = 'en';
export const registerLang = (code, dict) => { LANGS[code] = dict; };
export const setLang = (code) => { current = LANGS[code] ? code : 'en'; };
export const lang = () => current;
export const t = (key) => LANGS[current]?.[key] ?? EN[key] ?? key;
