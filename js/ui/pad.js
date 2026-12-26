// Console mode: no on-screen buttons. Non-interactive readouts, a layout card
// that fades away, and a full D-pad settings panel reachable with Back/Select.
import { State, Bus, saveSettings, resetProgress } from '../state.js';
import { ARROWS } from '../config.js';
import { Sound } from '../audio.js';

const $ = (id) => document.getElementById(id);
const click = (id) => { const el = $(id); if (el) el.click(); };
const ICON = { swift: '#i-arr-swift', burst: '#i-arr-burst', piercer: '#i-arr-pierce' };
const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const pct = (v) => Math.round(v * 100) + '%';

export class PadUI {
  constructor(spotify) {
    this.spotify = spotify;
    this.hints = $('pad-hints');
    this.arrowUse = $('pad-arrow-use');
    this.arrowName = $('pad-arrow-name');
    this.arrowCd = $('pad-arrow-cd');
    this.muteWrap = $('pad-mute');
    this.muteUse = $('pad-mute-use');
    this.musicWrap = $('pad-music');
    this.panel = $('pad-settings');
    this.rowsEl = $('ps-rows');
    this.sig = '';
    this.hintUntil = 0;
    this.sel = 0;
    this.resetArmed = false;

    this.rows = [
      { k: 'difficulty', label: 'Difficulty', type: 'enum', opts: ['calm', 'standard', 'fierce'], names: ['Calm', 'Standard', 'Fierce'] },
      { k: 'quality', label: 'Quality', type: 'enum', opts: ['low', 'medium', 'high', 'ultra'], names: ['Low', 'Medium', 'High', 'Ultra'] },
      { k: 'sens', label: 'Steering sensitivity', type: 'range', min: 0.4, max: 2, step: 0.1, fmt: (v) => v.toFixed(1) + '×' },
      { k: 'invertY', label: 'Invert climb / dive', type: 'bool', hint: 'look stays natural' },
      { k: 'assist', label: 'Aim assist', type: 'enum', opts: ['off', 'soft', 'strong'], names: ['Off', 'Soft', 'Strong'] },
      { k: 'camDist', label: 'Camera distance', type: 'range', min: 0.7, max: 1.6, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
      { k: 'shake', label: 'Camera shake', type: 'bool' },
      { k: 'timeSpeed', label: 'Day speed', type: 'range', min: 0, max: 4, step: 0.25, fmt: (v) => v === 0 ? 'Frozen' : v.toFixed(2) + '×' },
      { k: 'volMaster', label: 'Master volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { k: 'muted', label: 'Mute everything', type: 'mute' },
      { k: 'music', label: 'Music', type: 'music' },
      { k: 'showFps', label: 'Show FPS', type: 'bool' },
      { k: 'reset', label: 'Reset progress', type: 'reset' }
    ];

    Bus.on('mute', () => { this.paintStatus(); this.render(); });
    Bus.on('music-state', () => { this.paintStatus(); this.render(); });
    Bus.on('settings-sync', () => this.render());
    Bus.on('mode', () => { this.closePanel(); this.sig = ''; });
    Bus.on('pad-state', (d) => {
      this.sig = '';
      if (d.active) {
        this.hintUntil = performance.now() + 6000;
        Bus.emit('toast', { text: 'Gamepad detected — console mode. Back / Select opens settings.', cls: 'info' });
      } else { this.hintUntil = 0; this.closePanel(); }
      this.paintStatus();
    });
    Bus.on('act-mute', () => this.toggleMute());
    Bus.on('act-music-toggle', () => this.spotify.toggle());
    Bus.on('pad-set-open', () => this.openPanel());
    Bus.on('pad-set-close', () => this.closePanel(true));
    Bus.on('pad-set-nav', (d) => this.nav(d));
    Bus.on('pad-set-adj', (d) => this.adjust(d));
    Bus.on('pad-set-activate', () => this.activate());
    this.paintStatus();
  }

  toggleMute() {
    Sound.init();
    const m = !State.settings.muted;
    State.settings.muted = m;
    saveSettings();
    Sound.setMuted(m);
    this.spotify.onMute(m);
    Bus.emit('mute', { muted: m });
    const set = $('set-muted'); if (set) set.checked = m;
  }

  paintStatus() {
    const m = State.settings.muted;
    this.muteUse.setAttribute('href', m ? '#i-mute' : '#i-speaker');
    this.muteWrap.classList.toggle('muted', m);
    this.musicWrap.classList.toggle('playing', !!this.spotify.isPlaying);
  }

  openPanel() {
    if (!$('pause').classList.contains('open')) click('btn-settings');
    this.panel.classList.add('open');
    this.resetArmed = false;
    this.render();
    this.sig = '';
    Sound.click();
  }
  closePanel(fromPad) {
    if (!this.panel.classList.contains('open')) return;
    this.panel.classList.remove('open');
    this.resetArmed = false;
    if (fromPad && State.mode !== 'paused') click('btn-resume-x');
    this.sig = '';
  }

  valueOf(r) {
    if (r.type === 'mute') return State.settings.muted ? 'Muted' : 'On';
    if (r.type === 'music') return this.spotify.isPlaying ? 'Playing' : 'Paused';
    if (r.type === 'reset') return this.resetArmed ? 'Press Ⓐ again' : 'Level · unlocks · records';
    const v = State.settings[r.k];
    if (r.type === 'bool') return v ? 'On' : 'Off';
    if (r.type === 'enum') return r.names[Math.max(0, r.opts.indexOf(v))];
    return r.fmt(v);
  }
  fractionOf(r) {
    if (r.type === 'range') return clamp01((State.settings[r.k] - r.min) / (r.max - r.min));
    if (r.type === 'enum') return clamp01(r.opts.indexOf(State.settings[r.k]) / (r.opts.length - 1));
    if (r.type === 'bool') return State.settings[r.k] ? 1 : 0;
    if (r.type === 'mute') return State.settings.muted ? 1 : 0;
    if (r.type === 'music') return this.spotify.isPlaying ? 1 : 0;
    return 0;
  }

  render() {
    if (!this.panel.classList.contains('open')) return;
    const frag = document.createDocumentFragment();
    this.rows.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'ps-row' + (i === this.sel ? ' sel' : '') + (r.type === 'reset' ? ' danger' : '');
      const lab = document.createElement('span');
      lab.className = 'ps-label';
      lab.textContent = r.label;
      if (r.hint) { const sm = document.createElement('small'); sm.textContent = r.hint; lab.appendChild(sm); }
      const val = document.createElement('b');
      val.className = 'ps-val';
      val.textContent = this.valueOf(r);
      const bar = document.createElement('i');
      bar.className = 'ps-bar';
      bar.style.transform = `scaleX(${this.fractionOf(r)})`;
      row.appendChild(lab); row.appendChild(val); row.appendChild(bar);
      frag.appendChild(row);
    });
    this.rowsEl.textContent = '';
    this.rowsEl.appendChild(frag);
    const sel = this.rowsEl.children[this.sel];
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }

  nav(d) {
    this.sel = (this.sel + d + this.rows.length) % this.rows.length;
    this.resetArmed = false;
    Sound.click();
    this.render();
  }
  adjust(d) {
    const r = this.rows[this.sel];
    if (r.type === 'mute') { this.toggleMute(); return; }
    if (r.type === 'music') { this.spotify.toggle(); return; }
    if (r.type === 'reset') { this.activate(); return; }
    if (r.type === 'bool') { Bus.emit('ui-setting', { k: r.k, v: !State.settings[r.k] }); Sound.click(); this.render(); return; }
    if (r.type === 'enum') {
      const i = clamp01((r.opts.indexOf(State.settings[r.k]) + d) / (r.opts.length - 1));
      const idx = Math.round(i * (r.opts.length - 1));
      Bus.emit('ui-setting', { k: r.k, v: r.opts[idx] });
      Sound.click(); this.render(); return;
    }
    const v = Math.min(r.max, Math.max(r.min, State.settings[r.k] + d * r.step));
    Bus.emit('ui-setting', { k: r.k, v: Math.round(v / r.step) * r.step });
    this.render();
  }
  activate() {
    const r = this.rows[this.sel];
    if (r.type === 'reset') {
      if (!this.resetArmed) { this.resetArmed = true; Sound.click(); this.render(); setTimeout(() => { this.resetArmed = false; this.render(); }, 3200); return; }
      this.resetArmed = false;
      resetProgress();
      Bus.emit('progress-reset');
      Bus.emit('toast', { text: 'The bond begins anew — progress reset', cls: 'warn' });
      this.render();
      return;
    }
    this.adjust(1);
  }

  hintText() {
    if (!$('fatal').hidden) return '<b>Ⓐ</b> Retry &nbsp;·&nbsp; <b>Ⓑ</b> Dismiss &nbsp;·&nbsp; <b>Ⓧ</b> Clear cache &amp; reload';
    if ($('bigmap').classList.contains('open')) return '<b>Back / Ⓑ</b> Close map';
    if ($('howto').classList.contains('open')) return '<b>Ⓑ</b> Close';
    if (this.panel.classList.contains('open')) return '<b>D-↑↓</b> Select &nbsp;·&nbsp; <b>D-←→ / LS</b> Change &nbsp;·&nbsp; <b>Ⓐ</b> Apply &nbsp;·&nbsp; <b>Ⓑ / Back</b> Back';
    switch (State.mode) {
      case 'menu': return '<b>Ⓐ / Start</b> Take Flight &nbsp;·&nbsp; <b>Ⓧ</b> How to fly &nbsp;·&nbsp; <b>Ⓨ</b> Music &nbsp;·&nbsp; <b>Back</b> Settings';
      case 'playing': return '<b>Ⓐ</b> Flap &nbsp;·&nbsp; <b>Ⓑ</b> Roll &nbsp;·&nbsp; <b>LB</b> Brake &nbsp;·&nbsp; <b>Ⓧ</b> Arrow &nbsp;·&nbsp; <b>Ⓨ</b> Surge &nbsp;·&nbsp; <b>RT</b> Fire &nbsp;·&nbsp; <b>LT</b> Aim &nbsp;·&nbsp; <b>Back</b> Map &nbsp;·&nbsp; <b>Start</b> Pause';
      case 'paused': return '<b>Ⓐ / Start</b> Resume &nbsp;·&nbsp; <b>Ⓧ</b> Restart &nbsp;·&nbsp; <b>Ⓨ</b> Roost &nbsp;·&nbsp; <b>Back</b> Settings';
      case 'dead': return '<b>Ⓐ / Start</b> Ride Again &nbsp;·&nbsp; <b>Ⓑ</b> Roost';
      default: return '';
    }
  }

  update(dt, gp) {
    const pad = document.body.classList.contains('gamepad');
    const sig = State.mode + '|' +
      ($('fatal').hidden ? 0 : 1) + '|' +
      ($('bigmap').classList.contains('open') ? 1 : 0) + '|' +
      ($('howto').classList.contains('open') ? 1 : 0) + '|' +
      (this.panel.classList.contains('open') ? 1 : 0) + '|' +
      (pad ? 1 : 0);
    if (sig !== this.sig) {
      this.sig = sig;
      this.hints.innerHTML = this.hintText();
      if (pad) this.hintUntil = performance.now() + (State.mode === 'menu' ? 7000 : 4500);
      this.paintStatus();
    }
    this.hints.classList.toggle('on', pad && performance.now() < this.hintUntil);
    if (!pad) return;
    const a = State.arrow;
    this.arrowUse.setAttribute('href', ICON[a] || ICON.swift);
    this.arrowName.textContent = (ARROWS[a] || ARROWS.swift).name;
    this.arrowCd.style.transform = `scaleX(${gp ? clamp01(gp.cd / ARROWS[a].cd) : 0})`;
  }
}
