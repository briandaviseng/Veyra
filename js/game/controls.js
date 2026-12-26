import { State, Bus } from '../state.js';
import { clamp, damp } from '../utils/math.js';

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mx = 0; this.my = 0;
    this.fireHeld = false; this.aimHeld = false;
    this.flapQueued = false;
    this.touchX = 0; this.touchY = 0;
    this.lookDX = 0; this.lookDY = 0;
    this.padX = 0; this.padY = 0; this.lookX = 0; this.lookY = 0;
    this.padFire = false; this.padAim = false;
    this.padPrev = {};
    this.enabled = false;
    this.locked = false;
    this.touchMode = ('ontouchstart' in window) || matchMedia('(pointer: coarse)').matches;
    this.steerX = 0; this.steerY = 0;
    if (this.touchMode) document.body.classList.add('touch');
    this.padConnected = false;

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
      // Frontiers-style: A/D + Shift = barrel roll, otherwise Shift/Space = flap burst.
      if (k === 'Space' || k === 'ShiftLeft' || k === 'ShiftRight') {
        const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
        const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
        if (left || right) Bus.emit('act-roll', left ? -1 : 1);
        else this.flapQueued = true;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fireHeld = this.aimHeld = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touchMode) return;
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
      if (!this.locked && this.enabled && !this.touchMode) Bus.emit('lock-lost');
    });

    // --- Left touch stick: steer ---
    const zone = document.getElementById('joy-zone');
    const base = document.getElementById('joy-base');
    const knob = document.getElementById('joy-knob');
    let joyId = null, joyCX = 0, joyCY = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (joyId !== null) return;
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

    // --- Right touch zone: free look / aim ---
    const look = document.getElementById('look-zone');
    let lookId = null, lx = 0, ly = 0;
    look.addEventListener('pointerdown', (e) => {
      if (lookId !== null) return;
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
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); set(true); });
      el.addEventListener('pointerup', () => set(false));
      el.addEventListener('pointercancel', () => set(false));
    };
    bindHold('btn-fire', (v) => this.fireHeld = v);
    document.getElementById('btn-boost').addEventListener('pointerdown', (e) => { e.preventDefault(); this.flapQueued = true; });
    document.getElementById('btn-roll').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Bus.emit('act-roll', this.touchX < -0.2 ? -1 : this.touchX > 0.2 ? 1 : 1);
    });
    document.getElementById('btn-surge').addEventListener('pointerdown', (e) => { e.preventDefault(); Bus.emit('act-surge'); });

    addEventListener('gamepadconnected', () => { this.padConnected = true; Bus.emit('toast', { text: 'Gamepad linked — A flap · B roll · Back map · RS look', cls: 'info' }); });
    addEventListener('gamepaddisconnected', () => { this.padConnected = false; });
  }

  requestLock() {
    if (this.touchMode || !State.settings.mouseFlight) return;
    try { this.canvas.requestPointerLock(); } catch (e) {}
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  setEnabled(b) {
    this.enabled = b;
    if (!b) { this.keys.clear(); this.fireHeld = this.aimHeld = false; this.mx = this.my = 0; this.lookDX = this.lookDY = 0; this.flapQueued = false; }
  }
  consumeMouse() { const r = { mx: this.mx, my: this.my }; this.mx = this.my = 0; return r; }
  consumeLook() { const r = { dx: this.lookDX, dy: this.lookDY }; this.lookDX = this.lookDY = 0; return r; }
  consumeFlap() { const f = this.flapQueued; this.flapQueued = false; return f; }

  update(dt) {
    this.padX = this.padY = this.lookX = this.lookY = 0;
    this.padFire = this.padAim = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const dz = (v) => Math.abs(v) > 0.16 ? v : 0;
      this.padX = dz(gp.axes[0] || 0); this.padY = -dz(gp.axes[1] || 0);
      this.lookX = dz(gp.axes[2] || 0); this.lookY = dz(gp.axes[3] || 0);
      this.padFire = gp.buttons[7] && gp.buttons[7].value > 0.3;
      this.padAim = gp.buttons[6] && gp.buttons[6].value > 0.3;
      const edge = (i, fn) => {
        const p = gp.buttons[i] && gp.buttons[i].pressed;
        if (p && !this.padPrev[i]) fn();
        this.padPrev[i] = p;
      };
      edge(0, () => { this.flapQueued = true; });                       // A / cross = flap burst
      edge(1, () => Bus.emit('act-roll', this.padX < -0.2 ? -1 : 1));   // B / circle = barrel roll
      edge(2, () => Bus.emit('act-cycle'));
      edge(3, () => Bus.emit('act-surge'));
      edge(8, () => Bus.emit('act-map'));                              // Back / Select = map
      edge(9, () => Bus.emit('act-pause'));                            // Start = pause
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
  }
}
