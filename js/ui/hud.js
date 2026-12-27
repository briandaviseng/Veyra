import * as THREE from 'three';
import { State, Bus } from '../state.js';
import { WORLD, ARROWS, RING_COUNT } from '../config.js';
import { clamp, wrapAngle, fmtTime } from '../utils/math.js';
import { Sound } from '../audio.js';

const $ = (id) => document.getElementById(id);
const V = new THREE.Vector3();
const NAMES = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

export class HUD {
  constructor(world) {
    this.world = world;
    this.gp = null;
    this.el = {
      hp: $('bar-hp-fill'), hpNum: $('hp-num'), st: $('bar-st-fill'), bond: $('bar-bond-fill'), bondTag: $('bond-tag'),
      score: $('score-val'), combo: $('combo-val'), comboWrap: $('combo-wrap'), level: $('level-val'), xp: $('xp-fill'), seeds: $('seeds-val'),
      objText: $('obj-text'), objDist: $('obj-dist'), objTree: $('obj-tree'), objTreeFill: $('obj-tree-fill'),
      speed: $('speed-val'), alt: $('alt-val'), speedo: $('speedo'),
      lockbox: $('lockbox'), lockName: $('lock-name'), lockHp: $('lock-hp'),
      trial: $('trial-panel'), trialCount: $('trial-count'), trialTime: $('trial-time'), trialBest: $('trial-best'),
      fps: $('fps-chip'), muteUse: $('mute-use'), musicChip: $('chip-music'),
      surgeFill: $('surge-fill'), btnSurge: $('btn-surge')
    };
    this.compass = $('compass'); this.cctx = this.compass.getContext('2d');
    this.minimap = $('minimap'); this.mctx = this.minimap.getContext('2d');
    this.bigmap = $('bigmap-canvas'); this.bctx = this.bigmap.getContext('2d');
    this.bigmapOpen = false;
    this.textT = 0;
    this.popups = [];
    this.popupPool = [];
    for (let i = 0; i < 24; i++) {
      const d = document.createElement('div');
      d.className = 'popup'; d.style.display = 'none';
      $('popups').appendChild(d);
      this.popupPool.push(d);
    }
    this.popupCursor = 0;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.sizeCanvases();

    Bus.on('toast', (d) => this.toast(d.text, d.cls, d.action));
    Bus.on('popup', (d) => this.popup(d.pos, d.text, d.cls));
    Bus.on('banner', (d) => this.banner(d.title, d.sub));
    Bus.on('trial', (d) => this.trialEvent(d));
    Bus.on('music-state', (d) => this.el.musicChip.classList.toggle('playing', d.playing));
    Bus.on('mute', (d) => this.el.muteUse.setAttribute('href', d.muted ? '#i-mute' : '#i-speaker'));
    Bus.on('act-map', () => this.toggleMap());
    $('btn-map-close').addEventListener('click', () => this.toggleMap(false));
    $('minimap-btn').addEventListener('click', () => { Sound.click(); this.toggleMap(); });
    $('chip-pause').addEventListener('click', () => Bus.emit('act-pause'));
    for (const slot of document.querySelectorAll('.slot')) {
      slot.addEventListener('click', () => Bus.emit('act-arrow', slot.dataset.arrow));
    }
    this.renderSlots();
  }

  setGame(gp) { this.gp = gp; }

  sizeCanvases() {
    for (const [c, w, h] of [[this.compass, this.compass.clientWidth || 420, 34], [this.minimap, this.minimap.clientWidth || 150, this.minimap.clientWidth || 150]]) {
      c.width = w * this.dpr; c.height = h * this.dpr;
      c.getContext('2d').setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    this.bigmap.width = 512 * this.dpr; this.bigmap.height = 512 * this.dpr;
    this.bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  renderSlots() {
    for (const slot of document.querySelectorAll('.slot')) {
      const a = slot.dataset.arrow;
      slot.classList.toggle('active', State.arrow === a);
      slot.classList.toggle('locked', !State.unlocks[a]);
    }
  }

  toast(text, cls = 'info', action) {
    const wrap = $('toasts');
    while (wrap.children.length >= 4) wrap.firstChild.remove();
    const d = document.createElement('div');
    d.className = `toast ${cls}`;
    d.appendChild(document.createTextNode(text));
    if (action) {
      const b = document.createElement('button');
      b.textContent = action.label;
      b.addEventListener('click', action.fn);
      d.appendChild(b);
    }
    wrap.appendChild(d);
    d.animate([{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: 'ease-out' });
    setTimeout(() => {
      d.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(20px)' }], { duration: 300 }).onfinish = () => d.remove();
    }, action ? 8000 : 3600);
  }

  popup(pos, text, cls) {
    const d = this.popupPool[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % this.popupPool.length;
    d.textContent = text;
    d.className = `popup ${cls || ''}`;
    d.style.display = 'block';
    const rec = { el: d, pos: pos.clone ? pos.clone() : pos, t: 0 };
    this.popups = this.popups.filter(p => p.el !== d);
    this.popups.push(rec);
    d.animate([{ opacity: 1, marginTop: '0px' }, { opacity: 0, marginTop: '-46px' }], { duration: 950, easing: 'ease-out' }).onfinish = () => {
      d.style.display = 'none';
      this.popups = this.popups.filter(p => p !== rec);
    };
  }

  banner(title, sub) {
    const b = $('banner');
    $('banner-title').textContent = title;
    $('banner-sub').textContent = sub;
    b.animate([
      { opacity: 0, transform: 'translateX(-50%) translateY(-16px)' },
      { opacity: 1, transform: 'translateX(-50%) translateY(0)', offset: 0.12 },
      { opacity: 1, transform: 'translateX(-50%) translateY(0)', offset: 0.82 },
      { opacity: 0, transform: 'translateX(-50%) translateY(10px)' }
    ], { duration: 3200, easing: 'ease-out' });
  }

  hitmarker(kill) {
    const h = $('hitmark');
    h.classList.toggle('kill', kill);
    h.animate([{ opacity: 1, transform: 'scale(1.4)' }, { opacity: 0, transform: 'scale(0.8)' }], { duration: kill ? 320 : 180 });
  }

  damageFlash(from) {
    $('vignette-dmg').animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 600, easing: 'ease-out' });
    if (from && this.gp) {
      // Screen-relative bearing: clockwise from the nose, matching the view.
      const p = this.gp.player;
      const dx = from.x - p.pos.x, dz = from.z - p.pos.z;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
      const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      const arc = $('dmg-arc');
      arc.style.transform = `rotate(${ang}rad)`;
      arc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900 });
    }
  }

  trialEvent(d) {
    const T = State.trial;
    this.el.trial.classList.toggle('on', T.active);
    if (d.state === 'start' || d.state === 'progress') {
      this.el.trialCount.textContent = `${T.idx}/${RING_COUNT}`;
      this.el.trialBest.textContent = State.bestTrial ? `best ${fmtTime(State.bestTrial)}` : '';
    }
    if (d.state === 'done' || d.state === 'reset') this.el.trial.classList.remove('on');
  }

  toggleMap(force) {
    this.bigmapOpen = force !== undefined ? force : !this.bigmapOpen;
    $('bigmap').classList.toggle('open', this.bigmapOpen);
    if (this.bigmapOpen) Sound.click();
  }

  drawCompass() {
    const ctx = this.cctx, w = this.compass.width / this.dpr, h = 34;
    ctx.clearRect(0, 0, w, h);
    const p = this.gp.player;
    // Heading increases clockwise (N→E→S→W) exactly as the view turns right.
    const heading = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const scale = w / 140;
    ctx.strokeStyle = 'rgba(80,220,255,0.4)';
    ctx.fillStyle = '#93a7cc';
    ctx.font = '700 10px "Space Grotesk", system-ui';
    ctx.textAlign = 'center';
    const start = Math.floor((heading - 70) / 15) * 15;
    for (let a = start; a <= heading + 70; a += 15) {
      const x = w / 2 + (a - heading) * scale;
      const norm = ((a % 360) + 360) % 360;
      const major = norm % 45 === 0;
      ctx.beginPath(); ctx.moveTo(x, major ? 18 : 23); ctx.lineTo(x, 30); ctx.stroke();
      if (major) {
        ctx.fillStyle = norm === 0 ? '#38f2ff' : '#93a7cc';
        ctx.fillText(NAMES[norm], x, 12);
      }
    }
    const mark = (wx, wz, color, diamond) => {
      const bearing = Math.atan2(-(wx - p.pos.x), wz - p.pos.z) * 180 / Math.PI;
      let rel = ((bearing - heading + 540) % 360) - 180;
      const clamped = clamp(rel, -68, 68);
      const x = w / 2 + clamped * scale;
      ctx.fillStyle = color;
      ctx.beginPath();
      if (diamond) { ctx.moveTo(x, 16); ctx.lineTo(x + 5, 22); ctx.lineTo(x, 28); ctx.lineTo(x - 5, 22); }
      else ctx.arc(x, 24, 2.5, 0, 7);
      ctx.fill();
    };
    for (const t of this.world.spiritTrees) mark(t.pos.x, t.pos.z, 'rgba(56,242,255,0.8)', false);
    if (State.objective) mark(State.objective.site.x, State.objective.site.z, '#ffc23d', true);
    if (State.trial.active) { const r = this.gp.rings[State.trial.idx]; mark(r.pos.x, r.pos.z, '#c9a8ff', true); }
    ctx.fillStyle = '#e9f6ff';
    ctx.beginPath(); ctx.moveTo(w / 2, 30); ctx.lineTo(w / 2 - 4, 34); ctx.lineTo(w / 2 + 4, 34); ctx.fill();
  }

  worldToMap(wx, wz, p, span, size) {
    return [size / 2 - (wx - p.pos.x) / span * size, size / 2 - (wz - p.pos.z) / span * size];
  }

  drawMinimap() {
    const ctx = this.mctx, size = this.minimap.width / this.dpr;
    const p = this.gp.player, span = 2200;
    const src = this.world.minimapCanvas;
    const sScale = src.width / WORLD.size;
    const sx = (WORLD.half - p.pos.x) * sScale - span / 2 * sScale;
    const sy = (WORLD.half - p.pos.z) * sScale - span / 2 * sScale;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#060a18'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(src, sx, sy, span * sScale, span * sScale, 0, 0, size, size);
    const dot = (wx, wz, color, r) => {
      const [x, y] = this.worldToMap(wx, wz, p, span, size);
      if (x < -4 || x > size + 4 || y < -4 || y > size + 4) return;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    };
    for (const t of this.world.spiritTrees) dot(t.pos.x, t.pos.z, '#38f2ff', 3);
    for (const e of this.gp.enemies.list) if (!e.dead) dot(e.pos.x, e.pos.z, '#ff4444', 2.4);
    for (const s of this.world.flora.seeds.list) if (s.active && s.pos.distanceTo(p.pos) < 600) dot(s.pos.x, s.pos.z, 'rgba(125,252,255,0.7)', 1.4);
    if (State.objective) {
      const o = State.objective;
      const [x, y] = this.worldToMap(o.site.x, o.site.z, p, span, size);
      ctx.strokeStyle = '#ffc23d'; ctx.lineWidth = 2;
      const pulse = 4 + Math.sin(performance.now() * 0.005) * 2;
      ctx.beginPath(); ctx.arc(clamp(x, 6, size - 6), clamp(y, 6, size - 6), pulse, 0, 7); ctx.stroke();
    }
    if (State.trial.active) { const r = this.gp.rings[State.trial.idx]; dot(r.pos.x, r.pos.z, '#c9a8ff', 3); }
    // Look cone follows the camera; the arrow follows the flight path.
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-(p.yaw + (this.gp.look ? this.gp.look.yaw : 0)));
    ctx.fillStyle = 'rgba(56,242,255,0.14)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 34, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-p.yaw);
    ctx.fillStyle = '#e9f6ff';
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.fill();
    ctx.restore();
  }

  drawBigmap() {
    const ctx = this.bctx, size = 512;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.world.minimapCanvas, 0, 0, size, size);
    const toPx = (wx, wz) => [(WORLD.half - wx) / WORLD.size * size, (WORLD.half - wz) / WORLD.size * size];
    ctx.font = '700 10px "Space Grotesk", system-ui';
    ctx.textAlign = 'center';
    for (const t of this.world.spiritTrees) {
      const [x, y] = toPx(t.pos.x, t.pos.z);
      ctx.fillStyle = '#38f2ff';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(233,246,255,0.85)';
      ctx.fillText(t.name.replace('Aylora of ', ''), x, y - 9);
    }
    for (const e of this.gp.enemies.list) {
      if (e.dead) continue;
      const [x, y] = toPx(e.pos.x, e.pos.z);
      ctx.fillStyle = '#ff4444';
      ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
    }
    for (let i = 0; i < RING_COUNT; i++) {
      const r = this.gp.rings[i];
      const [x, y] = toPx(r.pos.x, r.pos.z);
      ctx.strokeStyle = State.trial.active && i === State.trial.idx ? '#ffc23d' : '#8f5bff';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.stroke();
    }
    if (State.objective) {
      const [x, y] = toPx(State.objective.site.x, State.objective.site.z);
      ctx.strokeStyle = '#ffc23d'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, 9 + Math.sin(performance.now() * 0.005) * 2, 0, 7); ctx.stroke();
    }
    const p = this.gp.player;
    const [px, py] = toPx(p.pos.x, p.pos.z);
    ctx.save();
    ctx.translate(px, py); ctx.rotate(-p.yaw);
    ctx.fillStyle = '#e9f6ff';
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 8); ctx.lineTo(-6, 8); ctx.fill();
    ctx.restore();
  }

  frame(dt) {
    const m = State.mode;
    if (m !== 'playing' && m !== 'dying' && m !== 'paused') return;
    const gp = this.gp, p = gp.player;
    this.el.hp.style.transform = `scaleX(${clamp(State.hp / State.maxHp, 0, 1)})`;
    this.el.hp.parentElement.classList.toggle('low', State.hp < State.maxHp * 0.3);
    this.el.st.style.transform = `scaleX(${clamp(State.stamina / State.maxStamina, 0, 1)})`;
    this.el.bond.style.transform = `scaleX(${clamp(State.bond / 100, 0, 1)})`;
    this.el.bond.parentElement.classList.toggle('full', State.bond >= 100);
    this.el.bondTag.classList.toggle('on', State.bond >= 100);
    this.el.surgeFill.style.height = `${State.bond}%`;
    this.el.btnSurge.classList.toggle('ready', State.bond >= 100);
    const A = ARROWS[State.arrow];
    for (const a of ['swift', 'burst', 'piercer']) {
      const el = $('cd-' + a);
      el.style.transform = `scaleX(${a === State.arrow ? clamp(gp.cd / A.cd, 0, 1) : 0})`;
    }
    this.drawCompass();
    this.drawMinimap();
    if (this.bigmapOpen) this.drawBigmap();

    if (gp.target && m === 'playing') {
      V.copy(gp.target.pos).project(gp.camera);
      if (V.z < 1) {
        this.el.lockbox.classList.add('on');
        this.el.lockbox.style.left = `${(V.x * 0.5 + 0.5) * innerWidth}px`;
        this.el.lockbox.style.top = `${(-V.y * 0.5 + 0.5) * innerHeight}px`;
        this.el.lockName.textContent = gp.target.type === 'wasp' ? 'WASP GUNSHIP' : gp.target.type === 'rig' ? 'THORN TURRET' : 'ROOT-EATER DRILL';
        this.el.lockHp.style.transform = `scaleX(${clamp(gp.target.hp / gp.target.maxHp, 0, 1)})`;
      } else this.el.lockbox.classList.remove('on');
    } else this.el.lockbox.classList.remove('on');

    for (const rec of this.popups) {
      V.copy(rec.pos).project(gp.camera);
      if (V.z > 1) { rec.el.style.display = 'none'; continue; }
      rec.el.style.display = 'block';
      rec.el.style.left = `${(V.x * 0.5 + 0.5) * innerWidth}px`;
      rec.el.style.top = `${(-V.y * 0.5 + 0.5) * innerHeight}px`;
    }

    this.textT -= dt;
    if (this.textT <= 0) {
      this.textT = 0.1;
      this.el.hpNum.textContent = Math.ceil(State.hp);
      this.el.score.textContent = Math.round(State.score).toLocaleString();
      this.el.comboWrap.classList.toggle('on', State.combo >= 2);
      this.el.combo.textContent = `×${(1 + 0.25 * Math.min(State.combo - 1, 8)).toFixed(2).replace(/\.?0+$/, '')}`;
      this.el.level.textContent = State.level;
      this.el.xp.style.width = `${clamp(State.xp / (260 + (State.level - 1) * 240), 0, 1) * 100}%`;
      this.el.seeds.textContent = State.seedsGot;
      this.el.speed.textContent = Math.round(p.speed * 3.6);
      this.el.alt.textContent = Math.round(p.pos.y);
      this.el.speedo.classList.toggle('boost', gp.flapAnim > 0);
      this.el.fps.classList.toggle('on', State.settings.showFps);
      this.el.fps.textContent = `${Math.round(State.fps)} FPS`;
      const o = State.objective;
      if (o) {
        const left = Object.keys(o.need).reduce((n, k) => n + Math.max(0, o.need[k] - (o.killed[k] || 0)), 0);
        const dist = Math.round(Math.hypot(o.site.x - p.pos.x, o.site.z - p.pos.z));
        this.el.objText.textContent = o.type === 'raze' ? `Raze ${o.site.name} — ${left} targets` : `${o.site.name} — ${left} raiders`;
        this.el.objDist.textContent = `${dist}m`;
        this.el.objTree.classList.toggle('on', o.type === 'defend');
        if (o.type === 'defend') this.el.objTreeFill.style.transform = `scaleX(${o.treeHp / 100})`;
      } else {
        this.el.objText.textContent = State.trial.active ? 'Sky Trial — chase the rings' : 'Free flight — eight biomes, one sky';
        this.el.objDist.textContent = '';
        this.el.objTree.classList.remove('on');
      }
      if (State.trial.active) this.el.trialTime.textContent = fmtTime(State.trial.t);
    }
  }
}
