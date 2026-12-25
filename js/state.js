import { SPOTIFY_DEFAULT } from './config.js';

const listeners = new Map();
export const Bus = {
  on(name, fn) { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(fn); },
  emit(name, data) { const l = listeners.get(name); if (l) for (const fn of l.slice()) fn(data); }
};

export const State = {
  mode: 'boot',
  timeOfDay: 0.735,
  hp: 100, maxHp: 100, stamina: 100, maxStamina: 100,
  bond: 0, surge: 0,
  score: 0, combo: 0, comboT: 0, kills: 0, seedsGot: 0,
  level: 1, xp: 0, best: 0, bestTrial: 0,
  unlocks: { swift: true, burst: false, piercer: false },
  arrow: 'swift',
  objective: null,
  trial: { active: false, idx: 0, t: 0, idle: 0 },
  fps: 60,
  settings: {
    quality: 'high', difficulty: 'standard',
    mouseFlight: true, invertY: false, sens: 1, assist: 'soft',
    camDist: 1, shake: true, showFps: false,
    timeSpeed: 1,
    volMaster: 0.9, volSfx: 0.9, volAmb: 0.7, muted: false,
    musicAuto: true, musicUri: SPOTIFY_DEFAULT
  }
};

export function setMode(m) {
  State.mode = m;
  document.body.dataset.mode = m;
  Bus.emit('mode', m);
}

export const xpNeed = (level) => 260 + (level - 1) * 240;
export const maxHpFor = (level) => Math.min(220, 100 + (level >= 4 ? 20 : 0) + Math.max(0, level - 6) * 10);
export const maxStFor = (level) => 100 + (level >= 5 ? 20 : 0);
export const surgeDur = () => State.level >= 6 ? 10 : 8;

export function addXP(n) {
  State.xp += n;
  let leveled = false, unlock = null;
  while (State.xp >= xpNeed(State.level)) {
    State.xp -= xpNeed(State.level);
    State.level++;
    leveled = true;
    if (State.level === 2) { State.unlocks.burst = true; unlock = 'Burst arrows'; }
    if (State.level === 3) { State.unlocks.piercer = true; unlock = 'Piercer arrows'; }
    if (State.level === 4) unlock = '+20 vitality';
    if (State.level === 5) unlock = '+20 stamina';
    if (State.level === 6) unlock = 'Longer Spirit Surge';
  }
  if (leveled) {
    State.maxHp = maxHpFor(State.level);
    State.maxStamina = maxStFor(State.level);
    State.hp = Math.min(State.maxHp, State.hp + 25);
    Bus.emit('levelup', { level: State.level, unlock });
    saveGame();
  }
}

const SAVE_KEY = 'veyra.save.v1', SET_KEY = 'veyra.settings.v1';
let dirty = false;
export function markSave() { dirty = true; }
export function flushSave() { if (dirty) { dirty = false; saveGame(); } }

export function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      level: State.level, xp: State.xp, best: State.best, bestTrial: State.bestTrial, unlocks: State.unlocks
    }));
  } catch (e) { /* storage unavailable */ }
}
export function saveSettings() {
  try { localStorage.setItem(SET_KEY, JSON.stringify(State.settings)); } catch (e) {}
}
export function loadAll() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s) {
      State.level = s.level || 1; State.xp = s.xp || 0;
      State.best = s.best || 0; State.bestTrial = s.bestTrial || 0;
      State.unlocks = Object.assign({ swift: true, burst: false, piercer: false }, s.unlocks);
    }
    const st = JSON.parse(localStorage.getItem(SET_KEY) || 'null');
    if (st) Object.assign(State.settings, st);
  } catch (e) {}
  State.maxHp = maxHpFor(State.level);
  State.maxStamina = maxStFor(State.level);
  State.hp = State.maxHp; State.stamina = State.maxStamina;
}
export function resetProgress() {
  State.level = 1; State.xp = 0; State.best = 0; State.bestTrial = 0;
  State.unlocks = { swift: true, burst: false, piercer: false };
  State.arrow = 'swift';
  State.maxHp = 100; State.maxStamina = 100;
  State.hp = 100; State.stamina = 100; State.bond = 0;
  saveGame();
}
