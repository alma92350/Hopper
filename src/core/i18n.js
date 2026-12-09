// UI strings. English is the source; other languages override keys and fall back to English.
// Mission titles/briefings are localised through an optional `i18n.<lang>` block in each mission file.
export const EN = {
  'menu.missions': 'MISSIONS', 'menu.hangar': 'HANGAR', 'menu.settings': 'SETTINGS',
  'menu.loading': 'LOADING...', 'menu.launch': 'LAUNCH', 'menu.locked': 'LOCKED', 'menu.pickHopper': 'PICK A HOPPER',
  'menu.needs': 'needs', 'menu.daily': 'DAILY CHALLENGE', 'set.ghost': 'Show replay ghost of your best run', 'menu.random': 'RANDOM CONTRACT', 'menu.any': 'ANY WORLD', 'menu.dailyBlurb': 'same mission and weather for everyone, today', 'hangar.buy': 'BUY', 'hangar.max': 'max',
  'pause.title': 'PAUSED', 'pause.resume': 'RESUME', 'pause.quit': 'ABORT TO MENU',
  'debrief.fail': 'MISSION FAILED', 'debrief.win': 'TOUCHDOWN', 'debrief.tut': 'FLIGHT SCHOOL COMPLETE',
  'debrief.again': 'FLY AGAIN', 'debrief.menu': 'MENU', 'debrief.credits': 'credits', 'debrief.balance': 'balance',
  'up.tank': 'Fuel tank', 'up.engine': 'Engine', 'up.gyros': 'Gyros', 'up.legs': 'Landing legs',
  'set.audio': 'AUDIO', 'set.display': 'DISPLAY', 'set.access': 'ACCESSIBILITY & GAME', 'set.keys': 'CONTROLS', 'set.data': 'SAVE DATA',
  'set.master': 'Master volume', 'set.music': 'Music volume', 'set.fov': 'Field of view', 'set.hud': 'HUD opacity',
  'set.quality': 'Graphics quality', 'set.high': 'High', 'set.low': 'Low', 'set.fps': 'Show FPS',
  'set.motion': 'Reduced motion (no shake or flashes)', 'set.cb': 'Colour-blind safe HUD', 'set.unlock': 'Unlock all missions', 'set.lang': 'Language',
  'set.press': 'press a key...', 'set.resetKeys': 'RESET KEYS', 'set.export': 'EXPORT SAVE', 'set.import': 'IMPORT SAVE', 'set.reset': 'RESET PROGRESS',
  'set.confirm': 'Erase all progress, credits and upgrades?', 'set.badfile': 'That file is not a valid Hopper save.',
  'act.pitchDown': 'Nose down', 'act.pitchUp': 'Nose up', 'act.rollRight': 'Roll right', 'act.rollLeft': 'Roll left',
  'act.yawLeft': 'Yaw left', 'act.yawRight': 'Yaw right', 'act.throttleUp': 'Throttle up', 'act.throttleDown': 'Throttle down',
  'act.full': 'Full throttle', 'act.cut': 'Cut throttle', 'act.assist': 'Flight assist', 'act.restart': 'Restart', 'act.pause': 'Pause', 'act.mute': 'Mute',
  'keys.help': '<b>Space</b>/<b>Shift</b> throttle up/down · <b>Z</b> full · <b>X</b> cut<br><b>W S</b> pitch · <b>A D</b> roll · <b>Q E</b> yaw · <b>F</b> flight assist · <b>R</b> restart · <b>M</b> mute · <b>Esc</b> pause<br>Gamepad: left stick tilt · right stick yaw · triggers throttle · A full · B cut · Y assist',
};
const LANGS = { en: EN };
let current = 'en';
export const registerLang = (code, dict) => { LANGS[code] = dict; };
export const setLang = (code) => { current = LANGS[code] ? code : 'en'; document.documentElement.lang = current; };
export const lang = () => current;
export const t = (key) => LANGS[current]?.[key] ?? EN[key] ?? key;
// A mission/world field in the current language, falling back to the base (English) value.
export const loc = (obj, field) => obj.i18n?.[current]?.[field] ?? obj[field];
