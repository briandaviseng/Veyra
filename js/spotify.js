// Real Spotify iFrame API connection — playlist embeds with playback control.
import { State, Bus, saveSettings } from './state.js';

let apiPromise = null, controller = null, mounted = false;

function loadAPI() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('timeout')), 12000);
    window.onSpotifyIframeApiReady = (API) => { clearTimeout(timeout); resolve(API); };
    const s = document.createElement('script');
    s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    s.async = true;
    s.onerror = () => { clearTimeout(timeout); reject(new Error('network')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export class SpotifyDock {
  constructor() {
    this.state = 'idle';
    this.isPlaying = false;
    this.wasPlayingBeforeMute = false;
    this.statusEl = null;
  }
  setStatus(text, state) {
    this.state = state || this.state;
    if (this.statusEl) this.statusEl.textContent = text;
    Bus.emit('music-state', { playing: this.isPlaying, state: this.state });
  }
  async ensure() {
    if (mounted) return controller;
    const mount = document.getElementById('spotify-mount');
    this.statusEl = document.getElementById('spotify-status');
    this.setStatus('Loading Spotify…', 'loading');
    try {
      const API = await loadAPI();
      controller = await new Promise((resolve) => {
        API.createEmbed(mount, { uri: State.settings.musicUri, width: '100%', height: 152 }, (c) => resolve(c));
      });
      mounted = true;
      controller.addListener('playback_update', (e) => {
        const paused = e.data ? e.data.isPaused : true;
        this.isPlaying = !paused;
        this.setStatus(this.isPlaying ? 'Now playing over Lumara' : 'Paused', 'ready');
      });
      controller.addListener('ready', () => this.setStatus('Ready — press play', 'ready'));
      this.setStatus('Ready — press play', 'ready');
      this.syncOpenLink();
      return controller;
    } catch (err) {
      apiPromise = null;
      this.setStatus('Spotify needs a connection. The world still flies — reconnect and reopen this panel.', 'error');
      return null;
    }
  }
  async play() {
    const c = await this.ensure();
    if (!c) return;
    try { if (c.resume) c.resume(); else c.play(); } catch (e) { try { c.play(); } catch (e2) {} }
  }
  async pause() {
    if (!controller) return;
    try { controller.pause(); } catch (e) {}
  }
  async toggle() {
    const c = await this.ensure();
    if (!c) return;
    try {
      if (this.isPlaying) c.pause();
      else if (c.togglePlay) c.togglePlay();
      else c.play();
    } catch (e) {}
  }
  async setUri(uri, autoplay = true) {
    State.settings.musicUri = uri; saveSettings();
    const c = await this.ensure();
    if (!c) return;
    try {
      c.loadUri(uri);
      if (autoplay) setTimeout(() => { try { c.play(); } catch (e) {} }, 600);
    } catch (e) {}
    this.syncOpenLink();
  }
  syncOpenLink() {
    const a = document.getElementById('btn-music-open');
    const m = /spotify:(playlist|album|track):([A-Za-z0-9]+)/.exec(State.settings.musicUri);
    if (a && m) a.href = `https://open.spotify.com/${m[1]}/${m[2]}`;
  }
  onMute(muted) {
    if (muted) {
      this.wasPlayingBeforeMute = this.isPlaying;
      if (this.isPlaying) this.pause();
    } else if (this.wasPlayingBeforeMute) {
      this.wasPlayingBeforeMute = false;
      this.play();
    }
  }
  static parseUri(input) {
    const s = (input || '').trim();
    let m = /spotify:(playlist|album|track):([A-Za-z0-9]{22})/.exec(s);
    if (m) return `spotify:${m[1]}:${m[2]}`;
    m = /open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track)\/([A-Za-z0-9]{22})/.exec(s);
    if (m) return `spotify:${m[1]}:${m[2]}`;
    if (/^[A-Za-z0-9]{22}$/.test(s)) return `spotify:playlist:${s}`;
    return null;
  }
}
