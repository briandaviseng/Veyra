import { State, Bus } from '../state.js';
import { clamp, damp } from '../utils/math.js';

const $ = (id) => document.getElementById(id);
const click = (id) => { const el = $(id); if (el) el.click(); };
const isOpen = (id) => { const el = $(id); return !!el && el.classList.contains('open'); };

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mx = 0; this.my = 0;
    this.fireHeld = false; this.aimHeld = false; this.brakeHeld = false;
    this.flapQueued = false;
    this.touchX = 0; this.touchY = 0;
    this.lookDX = 0; this.lookDY = 0;
    this.padX = 0; this.padY = 0; this.lookX = 0; this.lookY = 0;
    this.padFire = false; this.padAim = false; this.padBrake = false;
    this.padActive = false;
    this.uiPrev = [];
    this.repAcc = 0; this.repLast = 0;
    this.enabled = false;
    this.locked = false;
    this.touchMode = ('ontouchstart' in window) || matchMedia('(pointer: coarse)').matches;
    this.steerX = 0; this.steerY = 0;
    if (this.touchMode) document.body.classList.add('touch');

    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.repeat) return;
      const k = e.code;
      this.keys.add(k);
      if (k === 'KeyQ') Bus.emit('act-cycle');
      if (k === 'Digit1') Bus.emit('act-arrow', 'swift');
      if (k === 'Digit2') Bus.emit('act-arrow', 'burst');
      if (k === 'Digit3') Bus.emit('act-arrow', 'piercer');
      if (k === 'KeyC') Bus.emit('act-camera');
      if (k === 'KeyM') Bus.emit('act-map');
      if (k === 'KeyR') Bus.emit('act-surge');
      if (k === 'KeyP' || k === 'Escape') Bus.emit('act-pause');
      if (k === 'Space' || k === 'ShiftLeft' || k === 'ShiftRight') {
        const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
        const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
        if (left || right) Bus.emit('act-roll', left ? -1 : 1);
        else this.flapQueued = true;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fireHeld = this.aimHeld = this.brakeHeld = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touchMode || this.padActive) return;
      if (State.settings.mouseFlight && !this.locked) { this.requestLock(); return; }
      if (e.button === 0) this.fireHeld = true;
      if (e.button === 2) this.aimHeld = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fireHeld = false;
      if (e.button === 2) this.aimHeld = false;
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.locked) return;
      this.mx += e.movementX; this.my += e.movementY;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked && this.enabled && !this.touchMode && !this.padActive) Bus.emit('lock-lost');
    });

    const zone = $('joy-zone'), base = $('joy-base'), knob = $('joy-knob');
    let joyId = null, joyCX = 0, joyCY = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (joyId !== null || this.padActive) return;
      joyId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      joyCX = e.clientX; joyCY = e.clientY;
      base.style.left = joyCX + 'px'; base.style.top = joyCY + 'px';
      base.classList.add('on');
      document.body.classList.add('touch');
      this.touchMode = true;
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyId) return;
      let dx = e.clientX - joyCX, dy = e.clientY - joyCY;
      const len = Math.hypot(dx, dy), max = 52;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.touchX = dx / max; this.touchY = -dy / max;
    });
    const joyEnd = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null; this.touchX = this.touchY = 0;
      base.classList.remove('on');
      knob.style.transform = 'translate(-50%,-50%)';
    };
    zone.addEventListener('pointerup', joyEnd);
    zone.addEventListener('pointercancel', joyEnd);

    const look = $('look-zone');
    let lookId = null, lx = 0, ly = 0;
    look.addEventListener('pointerdown', (e) => {
      if (lookId !== null || this.padActive) return;
      lookId = e.pointerId;
      look.setPointerCapture(e.pointerId);
      lx = e.clientX; ly = e.clientY;
      document.body.classList.add('touch');
      this.touchMode = true;
    });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      this.lookDX += e.clientX - lx;
      this.lookDY += e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
    });
    const lookEnd = (e) => { if (e.pointerId === lookId) lookId = null; };
    look.addEventListener('pointerup', lookEnd);
    look.addEventListener('pointercancel', lookEnd);

    const bindHold = (id, set) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); set(true); });
      el.addEventListener('pointerup', () => set(false));
      el.addEventListener('pointercancel', () => set(false));
    };
    bindHold('btn-fire', (v) => this.fireHeld = v);
    bindHold('btn-brake', (v) => this.brakeHeld = v);
    $('btn-boost').addEventListener('pointerdown', (e) => { e.preventDefault(); this.flapQueued = true; });
    $('btn-roll').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Bus.emit('act-roll', this.touchX < -0.2 ? -1 : this.touchX > 0.2 ? 1 : 1);
    });
    $('btn-surge').addEventListener('pointerdown', (e) => { e.preventDefault(); Bus.emit('act-surge'); });

    addEventListener('gamepadconnected', () => this.pollGamepad(0));
    addEventListener('gamepaddisconnected', () => this.pollGamepad(0));
  }

  requestLock() {
    if (this.touchMode || this.padActive || !State.settings.mouseFlight) return;
    try { this.canvas.requestPointerLock(); } catch (e) {}
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  setEnabled(b) {
    this.enabled = b;
    if (!b) { this.keys.clear(); this.fireHeld = this.aimHeld = this.brakeHeld = false; this.mx = this.my = 0; this.lookDX = this.lookDY = 0; this.flapQueued = false; }
  }
  consumeMouse() { const r = { mx: this.mx, my: this.my }; this.mx = this.my = 0; return r; }
  consumeLook() { const r = { dx: this.lookDX, dy: this.lookDY }; this.lookDX = this.lookDY = 0; return r; }
  consumeFlap() { const f = this.flapQueued; this.flapQueued = false; return f; }

  pollGamepad(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) { if (p) { gp = p; break; } }
    const active = !!gp;
    if (active !== this.padActive) {
      this.padActive = active;
      document.body.classList.toggle('gamepad', active);
      if (active) this.exitLock();
      Bus.emit('pad-state', { active });
    }
    if (!gp) { this.uiPrev = []; return; }

    const cur = [];
    for (let i = 0; i < 17; i++) cur[i] = !!(gp.buttons[i] && gp.buttons[i].pressed);
    const hit = (i) => cur[i] && !this.uiPrev[i];
    const mode = State.mode;
    const fatal = !$('fatal').hidden;
    const map = isOpen('bigmap');
    const how = isOpen('howto');
    const pause = isOpen('pause');
    const set = isOpen('pad-settings');

    if (fatal) {
      if (hit(0)) { try { sessionStorage.removeItem('veyra.tries'); } catch (e) {} location.reload(); }
      if (hit(1) && window.__veyraDismiss) window.__veyraDismiss();
      if (hit(2) && window.__veyraClear) window.__veyraClear();
    } else if (map) {
      if (hit(8) || hit(1)) click('btn-map-close');
    } else if (how) {
      if (hit(1) || hit(0)) click('btn-howto-close');
    } else if (pause && set) {
      if (hit(12)) Bus.emit('pad-set-nav', -1);
      if (hit(13)) Bus.emit('pad-set-nav', 1);
      if (hit(0)) Bus.emit('pad-set-activate');
      if (hit(1) || hit(8)) Bus.emit('pad-set-close');
      if (hit(9)) { Bus.emit('pad-set-close'); click('btn-resume'); }
      const ax = gp.axes[0] || 0;
      const dir = (cur[15] ? 1 : 0) - (cur[14] ? 1 : 0) || (Math.abs(ax) > 0.55 ? Math.sign(ax) : 0);
      if (dir !== 0) {
        if (this.repLast === 0) { Bus.emit('pad-set-adj', dir); this.repAcc = -0.34; }
        else {
          this.repAcc += dt;
          if (this.repAcc > 0.1) { this.repAcc = 0; Bus.emit('pad-set-adj', dir); }
        }
      } else this.repAcc = 0;
      this.repLast = dir;
    } else if (pause) {
      if (hit(0) || hit(9) || hit(1)) click('btn-resume');
      if (hit(2)) click('btn-restart');
      if (hit(3)) click('btn-menu');
      if (hit(8)) Bus.emit('pad-set-open');
      this.repLast = 0;
    } else if (mode === 'menu') {
      if (hit(0) || hit(9)) click('btn-start');
      if (hit(2)) click('btn-howto');
      if (hit(3)) Bus.emit('act-music-toggle');
      if (hit(8)) Bus.emit('pad-set-open');
      this.repLast = 0;
    } else if (mode === 'dead') {
      if (hit(0) || hit(9)) click('btn-again');
      if (hit(1)) click('btn-death-menu');
      this.repLast = 0;
    } else if (mode === 'playing') {
      if (hit(0)) this.flapQueued = true;
      if (hit(1)) Bus.emit('act-roll', this.padX < -0.2 ? -1 : 1);
      if (hit(2)) Bus.emit('act-cycle');
      if (hit(3)) Bus.emit('act-surge');
      if (hit(8)) Bus.emit('act-map');
      if (hit(9)) Bus.emit('act-pause');
      this.repLast = 0;
    }
    if (!set) {
      if (hit(12)) Bus.emit('act-mute');
      if (hit(13)) Bus.emit('act-music-toggle');
    }
    this.uiPrev = cur;
  }

  update(dt) {
    this.padX = this.padY = this.lookX = this.lookY = 0;
    this.padFire = this.padAim = this.padBrake = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const dz = (v) => Math.abs(v) > 0.16 ? v : 0;
      this.padX = dz(gp.axes[0] || 0); this.padY = -dz(gp.axes[1] || 0);
      this.lookX = dz(gp.axes[2] || 0); this.lookY = dz(gp.axes[3] || 0);
      this.padFire = gp.buttons[7] && gp.buttons[7].value > 0.3;
      this.padAim = gp.buttons[6] && gp.buttons[6].value > 0.3;
      this.padBrake = !!(gp.buttons[4] && gp.buttons[4].pressed);
      break;
    }
    const k = this.keys;
    let sx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let sy = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    sx += this.touchX + this.padX;
    sy += this.touchY + this.padY;
    this.steerX = damp(this.steerX, clamp(sx, -1, 1), 10, dt);
    this.steerY = damp(this.steerY, clamp(sy, -1, 1), 10, dt);
    this.fire = this.fireHeld || this.padFire || k.has('KeyF');
    this.aim = this.aimHeld || this.padAim;
    this.brake = this.brakeHeld || this.padBrake || k.has('KeyZ') || k.has('ControlLeft') || k.has('ControlRight');
  }
}
