// Fully synthesized soundscape — no audio files. Every sound is tied to a visible event.
import { State } from './state.js';
import { clamp } from './utils/math.js';

let ctx = null, master, comp, sfxBus, ambBus, uiBus;
let noiseBuf, windGain, windFilter, waterGain, droneGain;
let started = false, nextBird = 0, nextBug = 0, nextHeart = 0;

function makeNoise() {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function bus(kind) { return kind === 'amb' ? ambBus : kind === 'ui' ? uiBus : sfxBus; }

function tone({ f = 440, f2, type = 'sine', a = 0.005, d = 0.2, g = 0.2, kind = 'sfx', delay = 0, pan = 0 }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), gn = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2 !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
  gn.gain.setValueAtTime(0.0001, t);
  gn.gain.linearRampToValueAtTime(g, t + a);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  let node = gn;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); gn.connect(p); node = p; }
  o.connect(gn); node.connect(bus(kind));
  o.start(t); o.stop(t + a + d + 0.05);
}

function noise({ dur = 0.3, f = 1000, f2, type = 'lowpass', q = 0.8, a = 0.005, g = 0.2, kind = 'sfx', delay = 0, pan = 0 }) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2 !== undefined) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
  const gn = ctx.createGain();
  gn.gain.setValueAtTime(0.0001, t);
  gn.gain.linearRampToValueAtTime(g, t + a);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = gn;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); gn.connect(p); node = p; }
  src.connect(fl); fl.connect(gn); node.connect(bus(kind));
  src.start(t); src.stop(t + dur + 0.05);
}

export const Sound = {
  muted: false,
  init() {
    if (started) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    started = true;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master = ctx.createGain();
    sfxBus = ctx.createGain(); ambBus = ctx.createGain(); uiBus = ctx.createGain();
    sfxBus.connect(master); ambBus.connect(master); uiBus.connect(master);
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = makeNoise();
    // Wind loop
    const wsrc = ctx.createBufferSource(); wsrc.buffer = noiseBuf; wsrc.loop = true;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 300; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wsrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(ambBus); wsrc.start();
    // River loop
    const rsrc = ctx.createBufferSource(); rsrc.buffer = noiseBuf; rsrc.loop = true; rsrc.playbackRate.value = 0.7;
    const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 900;
    waterGain = ctx.createGain(); waterGain.gain.value = 0;
    rsrc.connect(rf); rf.connect(waterGain); waterGain.connect(ambBus); rsrc.start();
    // Alien drone pad
    const d1 = ctx.createOscillator(), d2 = ctx.createOscillator();
    d1.type = 'sawtooth'; d2.type = 'sawtooth'; d1.frequency.value = 55; d2.frequency.value = 55.7;
    const df = ctx.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 200;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.05; lg.gain.value = 60; lfo.connect(lg); lg.connect(df.frequency); lfo.start();
    droneGain = ctx.createGain(); droneGain.gain.value = 0.03;
    d1.connect(df); d2.connect(df); df.connect(droneGain); droneGain.connect(ambBus);
    d1.start(); d2.start();
    this.setVolumes();
    this.setMuted(State.settings.muted, true);
  },
  setVolumes() {
    if (!ctx) return;
    const s = State.settings;
    sfxBus.gain.value = s.volSfx; ambBus.gain.value = s.volAmb; uiBus.gain.value = 0.6;
    master.gain.setTargetAtTime(this.muted ? 0 : s.volMaster, ctx.currentTime, 0.05);
  },
  setMuted(m, silent) {
    this.muted = m;
    if (ctx) master.gain.setTargetAtTime(m ? 0 : State.settings.volMaster, ctx.currentTime, 0.05);
    if (!silent) this.click();
  },
  update(dt, o) {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const inFlight = o.mode === 'playing' || o.mode === 'dying';
    const wind = inFlight ? Math.pow(o.speedNorm, 1.4) * 0.4 + (o.boost ? 0.12 : 0) : (o.mode === 'menu' ? 0.06 : 0.015);
    windGain.gain.setTargetAtTime(wind, t, 0.15);
    windFilter.frequency.setTargetAtTime(250 + o.speedNorm * 900, t, 0.15);
    const nearWater = inFlight && o.overWater && o.alt < 30 ? (1 - o.alt / 30) * 0.25 : 0;
    waterGain.gain.setTargetAtTime(nearWater, t, 0.3);
    droneGain.gain.setTargetAtTime(0.02 + o.night * 0.02, t, 0.5);
    // Day birds
    if (o.night < 0.4 && t > nextBird) {
      nextBird = t + 2 + Math.random() * 6;
      const p = Math.random() * 1.6 - 0.8, base = 1700 + Math.random() * 900;
      for (let i = 0; i < 3; i++) tone({ f: base + i * 240, f2: base + i * 240 + 400, type: 'sine', a: 0.02, d: 0.12, g: 0.035, kind: 'amb', delay: i * 0.14, pan: p });
    }
    // Night insects
    if (o.night > 0.55 && t > nextBug) {
      nextBug = t + 2.5 + Math.random() * 6;
      const p = Math.random() * 1.6 - 0.8;
      for (let i = 0; i < 9; i++) tone({ f: 4200, type: 'square', a: 0.004, d: 0.03, g: 0.012, kind: 'amb', delay: i * 0.09, pan: p });
      if (Math.random() < 0.4) tone({ f: 190, f2: 90, type: 'sine', a: 0.03, d: 0.3, g: 0.05, kind: 'amb', delay: 0.9, pan: -p });
    }
    // Low HP heartbeat
    if (inFlight && o.hpFrac < 0.3 && t > nextHeart) {
      nextHeart = t + 1.1;
      tone({ f: 55, type: 'sine', a: 0.01, d: 0.12, g: 0.3 });
      tone({ f: 50, type: 'sine', a: 0.01, d: 0.1, g: 0.22, delay: 0.16 });
    }
  },
  flap(i = 1) { noise({ dur: 0.28, f: 500, f2: 140, g: 0.2 * i, a: 0.03 }); },
  draw() { tone({ f: 90, f2: 150, type: 'sawtooth', a: 0.02, d: 0.14, g: 0.05 }); },
  shoot(type) {
    noise({ dur: 0.09, f: 2400, type: 'highpass', g: 0.14 });
    tone({ f: 320, f2: 170, type: 'triangle', a: 0.004, d: 0.12, g: 0.16 });
    noise({ dur: 0.2, f: 1300, type: 'bandpass', q: 1.5, g: 0.1, delay: 0.03 });
    if (type === 'burst') tone({ f: 140, f2: 90, type: 'sine', d: 0.2, g: 0.14 });
  },
  hit() { tone({ f: 220, f2: 90, type: 'square', a: 0.003, d: 0.08, g: 0.18 }); noise({ dur: 0.05, f: 3000, type: 'highpass', g: 0.1 }); },
  kill(size = 1, dist = 0, pan = 0) {
    const g = 1 / (1 + dist / 160);
    noise({ dur: 0.55 * size, f: 3000, f2: 180, g: 0.5 * g * size, a: 0.008, pan });
    tone({ f: 120, f2: 38, type: 'sine', d: 0.5 * size, g: 0.42 * g * size, pan });
    for (let i = 0; i < 3; i++) noise({ dur: 0.06, f: 4000, type: 'highpass', g: 0.12 * g, delay: 0.1 + i * 0.07, pan });
  },
  hurt() { tone({ f: 300, f2: 80, type: 'sawtooth', a: 0.005, d: 0.25, g: 0.28 }); noise({ dur: 0.12, f: 900, g: 0.2 }); tone({ f: 880, type: 'square', d: 0.06, g: 0.08, delay: 0.05 }); },
  roar() {
    for (const f of [140, 148, 132]) tone({ f: f * 1.3, f2: f * 0.6, type: 'sawtooth', a: 0.05, d: 0.9, g: 0.16 });
    tone({ f: 55, a: 0.05, d: 0.9, g: 0.3 });
    noise({ dur: 0.9, f: 340, type: 'bandpass', q: 2, g: 0.25, a: 0.06 });
  },
  surge() {
    [220, 277, 330, 440, 554].forEach((f, i) => tone({ f, type: 'sine', a: 0.25, d: 2.4, g: 0.07, delay: i * 0.07 }));
    noise({ dur: 2, f: 6000, type: 'highpass', g: 0.04, a: 0.3 });
  },
  pickup() { tone({ f: 880, type: 'sine', a: 0.005, d: 0.35, g: 0.12 }); tone({ f: 1320, type: 'sine', a: 0.005, d: 0.4, g: 0.09, delay: 0.06 }); },
  ring(i) { const scale = [523, 587, 659, 784, 880, 988, 1046, 1174, 1318, 1396, 1568, 1760]; tone({ f: scale[i % 12], type: 'triangle', a: 0.005, d: 0.5, g: 0.15 }); tone({ f: scale[i % 12] * 2, type: 'sine', d: 0.4, g: 0.06, delay: 0.04 }); },
  levelup() { [392, 494, 587, 784].forEach((f, i) => tone({ f, type: 'triangle', a: 0.01, d: 0.5, g: 0.13, delay: i * 0.1 })); noise({ dur: 1, f: 7000, type: 'highpass', g: 0.03, a: 0.2, delay: 0.2 }); },
  click() { tone({ f: 1200, type: 'square', a: 0.002, d: 0.03, g: 0.06, kind: 'ui' }); },
  enemyShot(dist = 0, pan = 0) { const g = 0.13 / (1 + dist / 140); tone({ f: 900, f2: 300, type: 'square', a: 0.003, d: 0.09, g, pan }); },
  flak(dist = 0, pan = 0) { const g = 1 / (1 + dist / 160); tone({ f: 1400, f2: 600, type: 'sine', d: 0.3, g: 0.05 * g, pan }); noise({ dur: 0.35, f: 2200, f2: 300, g: 0.3 * g, pan }); },
  splash() { noise({ dur: 0.4, f: 1200, f2: 300, g: 0.3 }); for (let i = 0; i < 3; i++) noise({ dur: 0.05, f: 3500, type: 'highpass', g: 0.08, delay: 0.1 + i * 0.06 }); },
  nearMiss(pan) { noise({ dur: 0.13, f: 2500, type: 'bandpass', q: 2, g: 0.13, pan }); },
  eventStart() { tone({ f: 110, type: 'sawtooth', a: 0.05, d: 1.2, g: 0.16 }); tone({ f: 165, type: 'sawtooth', a: 0.05, d: 1.2, g: 0.1, delay: 0.05 }); tone({ f: 60, f2: 40, type: 'sine', d: 0.4, g: 0.3 }); },
  victory() { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone({ f, type: 'triangle', a: 0.01, d: 0.6, g: 0.11, delay: i * 0.09 })); },
  fail() { [440, 349, 262].forEach((f, i) => tone({ f, type: 'sawtooth', a: 0.02, d: 0.5, g: 0.1, delay: i * 0.22 })); },
  death() { tone({ f: 220, f2: 40, type: 'sawtooth', a: 0.05, d: 1.5, g: 0.25 }); noise({ dur: 1.4, f: 2500, f2: 200, g: 0.35, a: 0.05 }); },
  heal() { tone({ f: 660, type: 'sine', a: 0.1, d: 0.8, g: 0.06 }); tone({ f: 990, type: 'sine', a: 0.15, d: 0.9, g: 0.04, delay: 0.1 }); }
};
