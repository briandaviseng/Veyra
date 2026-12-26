// Console-mode HUD: when a gamepad is present all buttons vanish; these are
// non-interactive readouts + a contextual glyph hint line so nothing is lost.
import { State, Bus, saveSettings } from '../state.js';
import { ARROWS } from '../config.js';
import { Sound } from '../audio.js';

const $ = (id) => document.getElementById(id);
const ICON = { swift: '#i-arr-swift', burst: '#i-arr-burst', piercer: '#i-arr-pierce' };

export class PadUI {
  constructor(spotify) {
    this.spotify = spotify;
    this.hints = $('pad-hints');
    this.arrow = $('pad-arrow');
    this.arrowUse = $('pad-arrow-use');
    this.arrowName = $('pad-arrow-name');
    this.arrowCd = $('pad-arrow-cd');
    this.muteWrap = $('pad-mute');
    this.muteUse = $('pad-mute-use');
    this.musicWrap = $('pad-music');
    this.sig = '';

    Bus.on('mute', () => this.paintStatus());
    Bus.on('music-state', () => this.paintStatus());
    Bus.on('pad-state', (d) => {
      this.sig = '';
      if (d.active) Bus.emit('toast', { text: 'Gamepad detected — console mode. On-screen buttons hidden.', cls: 'info' });
      this.paintStatus();
    });
    Bus.on('act-mute', () => this.toggleMute());
    Bus.on('act-music-toggle', () => this.spotify.toggle());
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

  hintText() {
    if (!document.body.classList.contains('gamepad')) return '';
    if (!$('fatal').hidden) return '<b>Ⓐ</b> Retry &nbsp;·&nbsp; <b>Ⓑ</b> Dismiss &nbsp;·&nbsp; <b>Ⓧ</b> Clear cache &amp; reload';
    if ($('bigmap').classList.contains('open')) return '<b>Back / Ⓑ</b> Close map &nbsp;·&nbsp; <b>LS</b> still flies';
    if ($('howto').classList.contains('open')) return '<b>Ⓑ</b> Close';
    switch (State.mode) {
      case 'menu': return '<b>Ⓐ / Start</b> Take Flight &nbsp;·&nbsp; <b>Ⓧ</b> How to fly &nbsp;·&nbsp; <b>Ⓨ</b> Music &nbsp;·&nbsp; <b>D-↑</b> Mute';
      case 'playing': return '<b>Ⓐ</b> Flap &nbsp;·&nbsp; <b>Ⓑ</b> Roll &nbsp;·&nbsp; <b>Ⓧ</b> Arrow &nbsp;·&nbsp; <b>Ⓨ</b> Surge &nbsp;·&nbsp; <b>RT</b> Fire &nbsp;·&nbsp; <b>LT</b> Aim &nbsp;·&nbsp; <b>Back</b> Map &nbsp;·&nbsp; <b>Start</b> Pause &nbsp;·&nbsp; <b>D-↑</b> Mute';
      case 'paused': return '<b>Ⓐ / Start</b> Resume &nbsp;·&nbsp; <b>Ⓧ</b> Restart &nbsp;·&nbsp; <b>Ⓨ</b> Roost &nbsp;·&nbsp; <b>D-↑</b> Mute';
      case 'dead': return '<b>Ⓐ / Start</b> Ride Again &nbsp;·&nbsp; <b>Ⓑ</b> Roost';
      default: return '';
    }
  }

  update(dt, gp) {
    const sig = State.mode + '|' +
      ($('fatal').hidden ? 0 : 1) + '|' +
      ($('bigmap').classList.contains('open') ? 1 : 0) + '|' +
      ($('howto').classList.contains('open') ? 1 : 0) + '|' +
      (document.body.classList.contains('gamepad') ? 1 : 0);
    if (sig !== this.sig) {
      this.sig = sig;
      this.hints.innerHTML = this.hintText();
      this.paintStatus();
    }
    if (!document.body.classList.contains('gamepad')) return;
    const a = State.arrow;
    this.arrowUse.setAttribute('href', ICON[a] || ICON.swift);
    this.arrowName.textContent = (ARROWS[a] || ARROWS.swift).name;
    const cd = gp ? clamp01(gp.cd / ARROWS[a].cd) : 0;
    this.arrowCd.style.transform = `scaleX(${cd})`;
  }
}

const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
