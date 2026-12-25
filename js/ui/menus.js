import { State, Bus, setMode, saveSettings, resetProgress } from '../state.js';
import { Sound } from '../audio.js';
import { FIELD_NOTES, LOAD_TIPS, SPOTIFY_DEFAULT } from '../config.js';
import { fmtTime } from '../utils/math.js';
import { SpotifyDock } from '../spotify.js';

const $ = (id) => document.getElementById(id);

export class Menus {
  constructor(spotify) {
    this.spotify = spotify;
    this.fieldIdx = 0; this.tipIdx = 0;
    this.resetArmed = false;
    this.deferredPrompt = null;

    // Loading.
    Bus.on('progress', ({ p, label }) => {
      $('load-bar-fill').style.width = `${Math.round(p * 100)}%`;
      $('load-pct').textContent = `${Math.round(p * 100)}%`;
      if (label) $('load-step').textContent = label;
    });
    Bus.on('ready', () => {
      $('loading').classList.add('done');
      setTimeout(() => $('loading').style.display = 'none', 900);
    });
    setInterval(() => {
      if (State.mode === 'boot' || State.mode === 'loading') {
        this.tipIdx = (this.tipIdx + 1) % LOAD_TIPS.length;
        $('load-tip').textContent = LOAD_TIPS[this.tipIdx];
      }
    }, 3800);

    // Field notes rotation.
    setInterval(() => {
      if (State.mode !== 'menu') return;
      const card = $('field-card');
      card.classList.add('fade');
      setTimeout(() => {
        this.fieldIdx = (this.fieldIdx + 1) % FIELD_NOTES.length;
        const n = FIELD_NOTES[this.fieldIdx];
        $('field-kind').textContent = n.kind;
        $('field-name').textContent = n.name;
        $('field-body').textContent = n.body;
        $('field-stats').innerHTML = n.stats.map(s => `<span>${s}</span>`).join('');
        card.classList.remove('fade');
      }, 400);
    }, 6500);

    // Buttons.
    const click = (id, fn) => $(id).addEventListener('click', () => { Sound.init(); Sound.click(); fn(); });
    click('btn-start', () => Bus.emit('ui-start'));
    click('btn-howto', () => this.openSheet('howto'));
    click('btn-howto-close', () => this.closeSheets());
    click('btn-settings', () => { this.openSheet('pause'); this.syncInputs(); });
    click('btn-music', () => this.openMusic());
    click('btn-resume', () => Bus.emit('ui-resume'));
    click('btn-resume-x', () => Bus.emit('ui-resume'));
    click('btn-restart', () => Bus.emit('ui-restart'));
    click('btn-menu', () => Bus.emit('ui-menu'));
    click('btn-again', () => Bus.emit('ui-restart'));
    click('btn-death-menu', () => Bus.emit('ui-menu'));
    click('btn-music-close', () => $('music-panel').classList.remove('open'));
    click('btn-music-play', () => this.spotify.toggle());
    click('btn-music-load', () => this.loadCustom());
    click('btn-open-music', () => this.openMusic());
    click('btn-fatal-reload', () => location.reload());
    $('music-custom').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.loadCustom(); });
    for (const b of document.querySelectorAll('.music-presets button')) {
      b.addEventListener('click', () => { Sound.click(); this.spotify.setUri(b.dataset.uri); });
    }
    $('chip-mute').addEventListener('click', () => {
      Sound.init();
      const m = !State.settings.muted;
      State.settings.muted = m; saveSettings();
      Sound.setMuted(m);
      this.spotify.onMute(m);
      Bus.emit('mute', { muted: m });
      $('set-muted').checked = m;
    });
    $('chip-music').addEventListener('click', () => { Sound.init(); this.spotify.toggle(); });

    Bus.on('ui-pause', () => { this.openSheet('pause'); this.syncInputs(); });
    Bus.on('ui-death', () => {
      this.closeSheets();
      $('death-score').textContent = Math.round(State.score).toLocaleString();
      $('death-best').textContent = Math.round(State.best).toLocaleString();
      $('death-kills').textContent = State.kills;
      $('death-seeds').textContent = State.seedsGot;
      $('death-level').textContent = State.level;
      $('death-trial').textContent = fmtTime(State.bestTrial);
    });
    Bus.on('mode', (m) => {
      if (m === 'playing' || m === 'menu' || m === 'dead') this.closeSheets();
      if (m === 'menu') this.syncInputs();
    });

    // Tabs.
    for (const tab of document.querySelectorAll('.tab')) {
      tab.addEventListener('click', () => {
        Sound.click();
        document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
        document.querySelectorAll('.pane').forEach(p => p.classList.toggle('active', p.id === `pane-${tab.dataset.tab}`));
      });
    }

    // Settings bindings.
    const bindRange = (id, key, scale = 1) => $(id).addEventListener('input', (e) => Bus.emit('ui-setting', { k: key, v: parseFloat(e.target.value) * scale }));
    const bindCheck = (id, key) => $(id).addEventListener('change', (e) => Bus.emit('ui-setting', { k: key, v: e.target.checked }));
    const bindSelect = (id, key) => $(id).addEventListener('change', (e) => Bus.emit('ui-setting', { k: key, v: e.target.value }));
    bindRange('set-sens', 'sens'); bindRange('set-camdist', 'camDist'); bindRange('set-daylen', 'timeSpeed');
    bindRange('set-vol-master', 'volMaster'); bindRange('set-vol-sfx', 'volSfx'); bindRange('set-vol-amb', 'volAmb');
    bindCheck('set-mouse', 'mouseFlight'); bindCheck('set-invert', 'invertY'); bindCheck('set-shake', 'shake');
    bindCheck('set-fps', 'showFps'); bindCheck('set-musicauto', 'musicAuto');
    bindSelect('set-assist', 'assist'); bindSelect('set-quality', 'quality'); bindSelect('set-difficulty', 'difficulty');
    bindSelect('menu-quality', 'quality'); bindSelect('menu-difficulty', 'difficulty');
    $('set-time').addEventListener('input', (e) => Bus.emit('ui-timescrub', parseFloat(e.target.value)));
    $('set-muted').addEventListener('change', (e) => {
      State.settings.muted = e.target.checked; saveSettings();
      Sound.setMuted(e.target.checked);
      this.spotify.onMute(e.target.checked);
      Bus.emit('mute', { muted: e.target.checked });
    });
    $('btn-reset-progress').addEventListener('click', () => {
      const b = $('btn-reset-progress');
      if (!this.resetArmed) {
        this.resetArmed = true;
        b.textContent = 'Click again to confirm';
        setTimeout(() => { this.resetArmed = false; b.textContent = 'Reset'; }, 3000);
      } else {
        this.resetArmed = false; b.textContent = 'Reset';
        resetProgress();
        Bus.emit('toast', { text: 'The bond begins anew — progress reset', cls: 'warn' });
        Bus.emit('progress-reset');
      }
    });
    Bus.on('settings-sync', () => this.syncInputs());

    // Esc closes sheets / resumes.
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if ($('music-panel').classList.contains('open')) { $('music-panel').classList.remove('open'); return; }
      if ($('bigmap').classList.contains('open')) { Bus.emit('act-map'); return; }
      if ($('howto').classList.contains('open')) { this.closeSheets(); return; }
      if (State.mode === 'paused') Bus.emit('ui-resume');
    });

    // Install prompt.
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      $('btn-install').hidden = false;
    });
    addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      $('btn-install').hidden = true;
      Bus.emit('toast', { text: 'VEYRA installed — the skies live on your home screen', cls: 'success' });
    });
    $('btn-install').addEventListener('click', async () => {
      if (!this.deferredPrompt) return;
      this.deferredPrompt.prompt();
      await this.deferredPrompt.userChoice;
      this.deferredPrompt = null;
      $('btn-install').hidden = true;
    });
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (ios && !navigator.standalone) $('install-hint').hidden = false;

    // Offline / online.
    addEventListener('offline', () => Bus.emit('toast', { text: 'Offline — the world still flies. Music needs a connection.', cls: 'warn' }));
    addEventListener('online', () => Bus.emit('toast', { text: 'Back online — Spotify is reachable again', cls: 'success' }));

    this.syncInputs();
    Bus.emit('mute', { muted: State.settings.muted });
  }

  loadCustom() {
    const uri = SpotifyDock.parseUri($('music-custom').value);
    if (uri) { this.spotify.setUri(uri); $('music-custom').value = ''; }
    else Bus.emit('toast', { text: 'That does not look like a Spotify playlist link', cls: 'warn' });
  }

  openMusic() {
    $('music-panel').classList.add('open');
    this.spotify.ensure();
  }
  openSheet(id) { $(id).classList.add('open'); }
  closeSheets() {
    $('pause').classList.remove('open');
    $('howto').classList.remove('open');
  }

  syncInputs() {
    const s = State.settings;
    $('set-sens').value = s.sens; $('set-camdist').value = s.camDist; $('set-daylen').value = s.timeSpeed;
    $('set-vol-master').value = s.volMaster; $('set-vol-sfx').value = s.volSfx; $('set-vol-amb').value = s.volAmb;
    $('set-mouse').checked = s.mouseFlight; $('set-invert').checked = s.invertY; $('set-shake').checked = s.shake;
    $('set-fps').checked = s.showFps; $('set-musicauto').checked = s.musicAuto; $('set-muted').checked = s.muted;
    $('set-assist').value = s.assist; $('set-quality').value = s.quality; $('set-difficulty').value = s.difficulty;
    $('menu-quality').value = s.quality; $('menu-difficulty').value = s.difficulty;
    $('set-time').value = State.timeOfDay;
  }
}
