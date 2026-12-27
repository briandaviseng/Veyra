// Every surface is textured — all maps generated on canvas.
// Palette modeled on the reference gameplay shot: green membranes with crimson
// leading edges, red head/chest, mossy bark, true-green canopy, lily pads.
import * as THREE from 'three';
import { makeNoise2D, fbm } from './noise.js';
import { mulberry32 } from './math.js';

export const TEX = {};

function canvasTex(size, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

function cv(size, h) {
  const c = document.createElement('canvas');
  c.width = size; c.height = h || size;
  return c;
}
function tex(canvas, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// Low-res fbm field upscaled — cheap organic mottling under crisp detail.
function mottle(ctx, size, noise, freq, alpha, tint) {
  const n = 192, c = cv(n), g = c.getContext('2d');
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = fbm(noise, x * freq, y * freq, 4) * 0.5 + 0.5;
    const i = (y * n + x) * 4;
    img.data[i] = tint[0] * v; img.data[i + 1] = tint[1] * v; img.data[i + 2] = tint[2] * v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'overlay';
  ctx.drawImage(c, 0, 0, size, size);
  ctx.restore();
}

// Overlapping scale rows: albedo, bump and roughness drawn from one layout.
function scaleField(size, cols, rows, paint) {
  const cw = size / cols, ch = size / rows;
  for (let r = -1; r <= rows; r++) {
    const off = (r & 1) ? cw * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      paint(c * cw + off, r * ch, cw, ch, r, c);
    }
  }
}

export function buildTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const n1 = makeNoise2D(11), n2 = makeNoise2D(23), n3 = makeNoise2D(47), n4 = makeNoise2D(83);
  const rng = mulberry32(99);

  TEX.detail = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = 0.78 + fbm(n1, x * 0.05, y * 0.05, 3) * 0.16 + (hash(x, y) - 0.5) * 0.1;
      const i = (y * s + x) * 4;
      img.data[i] = v * 240; img.data[i + 1] = v * 255; img.data[i + 2] = v * 235; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });

  TEX.bark = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#4a4a32'; ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 3) {
      const w = fbm(n2, x * 0.08, 0, 3);
      ctx.fillStyle = `rgba(${30 + w * 22},${34 + w * 24},${20 + w * 14},0.55)`;
      ctx.fillRect(x, 0, 2, s);
    }
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = `rgba(${60 + rng() * 60},${140 + rng() * 70},${60 + rng() * 40},${0.06 + rng() * 0.12})`;
      ctx.fillRect(rng() * s, rng() * s, 3, 6 + rng() * 22);
    }
  });

  TEX.leaf = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = fbm(n3, x * 0.045, y * 0.045, 4) * 0.5 + 0.5;
      const i = (y * s + x) * 4;
      img.data[i] = 26 + v * 52; img.data[i + 1] = 96 + v * 96; img.data[i + 2] = 34 + v * 44; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.strokeStyle = 'rgba(8,34,12,0.5)';
    for (let i = 0; i < 40; i++) {
      ctx.beginPath(); ctx.moveTo(rng() * s, rng() * s);
      ctx.lineTo(rng() * s, rng() * s); ctx.lineWidth = 1; ctx.stroke();
    }
  });

  TEX.leafCard = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 520; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * s * 0.45;
      const k = 0.55 + 0.45 * (i / 520);
      ctx.fillStyle = `rgb(${(50 + rng() * 60) * k | 0},${(150 + rng() * 90) * k | 0},${(60 + rng() * 55) * k | 0})`;
      ctx.beginPath();
      ctx.ellipse(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, 8 + rng() * 6, 3 + rng() * 3, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { repeat: false });

  TEX.cliff = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const w = fbm(n1, x * 0.018, y * 0.018, 3) * 1.1;
      const band = Math.sin((y / s) * Math.PI * 10 + w * 4) * 0.5 + 0.5;
      const bed = Math.sin((y / s) * Math.PI * 30 + w * 9) > 0.86 ? 0.8 : 1;
      const crack = Math.abs(fbm(n2, x * 0.06, y * 0.014, 3)) < 0.055 ? 0.62 : 1;
      const v = (0.76 + band * 0.18 + fbm(n3, x * 0.04, y * 0.04, 4) * 0.34 + (hash(x, y) - 0.5) * 0.14) * bed * crack;
      const i = (y * s + x) * 4;
      img.data[i] = 186 * v; img.data[i + 1] = 176 * v; img.data[i + 2] = 156 * v; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(${40 + rng() * 40},${90 + rng() * 60},${35 + rng() * 30},${0.12 + rng() * 0.3})`;
      ctx.fillRect(rng() * s, rng() * s, 2 + rng() * 5, 3 + rng() * 16);
    }
  });

  TEX.drape = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      let x = s * 0.1 + rng() * s * 0.8;
      const len = s * (0.35 + rng() * 0.65);
      for (let y = 0; y < len; y += 4) {
        x += (rng() - 0.5) * 3;
        ctx.fillStyle = `rgb(${50 + rng() * 60 | 0},${110 + rng() * 90 | 0},${45 + rng() * 50 | 0})`;
        ctx.fillRect(x, y, 2, 5);
        if (rng() < 0.75) { ctx.beginPath(); ctx.ellipse(x + (rng() - 0.5) * 14, y, 5 * (1 - y / len * 0.5), 2.5, rng() * Math.PI, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }, { repeat: false });

  TEX.fern = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let f = 0; f < 6; f++) {
      const bx = s * 0.5 + (rng() - 0.5) * 60, ang = -Math.PI / 2 + (rng() - 0.5) * 1.5;
      const len = 120 + rng() * 100;
      ctx.strokeStyle = `rgba(${40 + rng() * 40},${150 + rng() * 80},${50 + rng() * 40},0.95)`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(bx, s);
      const ex = bx + Math.cos(ang) * len, ey = s + Math.sin(ang) * len;
      ctx.quadraticCurveTo(bx + Math.cos(ang) * len * 0.5, s - len * 0.7, ex, ey); ctx.stroke();
      ctx.lineWidth = 2;
      for (let t = 0.15; t < 1; t += 0.07) {
        const px = bx + (ex - bx) * t, py = s + (ey - s) * t - Math.sin(t * Math.PI) * 22;
        const ll = 26 * (1 - t);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - ll, py - ll * 0.4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + ll, py - ll * 0.4); ctx.stroke();
      }
    }
  }, { repeat: false });

  // Gray spire rock with strata + moss speckle (reference floating mountains).
  TEX.rock = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const band = Math.sin(y * 0.11 + fbm(n1, x * 0.03, y * 0.03, 3) * 3) * 0.5 + 0.5;
      const v = 0.6 + band * 0.4 + (hash(x, y) - 0.5) * 0.14;
      const i = (y * s + x) * 4;
      img.data[i] = 106 * v; img.data[i + 1] = 111 * v; img.data[i + 2] = 120 * v; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(70,140,70,${0.05 + rng() * 0.1})`;
      ctx.fillRect(rng() * s, rng() * s * 0.4, 3, 4 + rng() * 10);
    }
  });

  // Lily pad with notch + veins (reference water surface).
  TEX.lily = canvasTex(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 4, c, c, c);
    g.addColorStop(0, '#4f9a3f'); g.addColorStop(0.75, '#3a7a2e'); g.addColorStop(1, '#2a5c22');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, c - 3, 0.35, TAU - 0.05); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,16,0.6)'; ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const a = 0.5 + i * (TAU - 0.7) / 9;
      ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.cos(a) * (c - 6), c + Math.sin(a) * (c - 6)); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(220,240,180,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c, c, c - 5, 0.4, TAU - 0.1); ctx.stroke();
  }, { repeat: false });

  TEX.metal = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#6b7684'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(${140 + rng() * 60},${150 + rng() * 60},${165 + rng() * 60},0.08)`;
      ctx.fillRect(0, rng() * s, s, 1);
    }
    ctx.strokeStyle = 'rgba(30,36,46,0.7)'; ctx.lineWidth = 3;
    for (let x = 0; x < s; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke(); }
    for (let y = 0; y < s; y += 86) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
    ctx.fillStyle = '#2a3140';
    for (let x = 8; x < s; x += 64) for (let y = 8; y < s; y += 86) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
    ctx.save(); ctx.beginPath(); ctx.rect(0, s - 34, s, 34); ctx.clip();
    for (let x = -40; x < s + 40; x += 28) {
      ctx.fillStyle = (x / 28) % 2 ? '#ffb02e' : '#1c1f28';
      ctx.beginPath(); ctx.moveTo(x, s); ctx.lineTo(x + 14, s - 34); ctx.lineTo(x + 28, s - 34); ctx.lineTo(x + 14, s); ctx.fill();
    }
    ctx.restore();
  });

  TEX.giant = canvasTex(512, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const turb = fbm(n2, x * 0.012, y * 0.05, 4) * 22;
      const band = Math.sin((y + turb) * 0.09) * 0.5 + 0.5;
      const i = (y * s + x) * 4;
      img.data[i] = 150 + band * 90; img.data[i + 1] = 105 + band * 65; img.data[i + 2] = 70 + band * 45; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const ex = s * 0.68, ey = s * 0.62;
    for (let r = 46; r > 4; r -= 5) {
      ctx.fillStyle = `rgba(${235 - r},${205 - r * 0.7},${170 - r * 0.5},0.5)`;
      ctx.beginPath(); ctx.ellipse(ex, ey, r * 1.5, r, 0.2, 0, 7); ctx.fill();
    }
  });

  TEX.sprite = canvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  }, { repeat: false, srgb: false });

  TEX.spore = canvasTex(128, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, 16, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * 8, c + Math.sin(a) * 8);
      ctx.lineTo(c + Math.cos(a) * (30 + rng() * 20), c + Math.sin(a) * (30 + rng() * 20)); ctx.stroke();
    }
  }, { repeat: false, srgb: false });

  TEX.smoke = canvasTex(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 14; i++) {
      const x = s / 2 + (rng() - 0.5) * 50, y = s / 2 + (rng() - 0.5) * 50, r = 18 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  }, { repeat: false, srgb: false });

  TEX.cloud = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const dx = (x - s / 2) / (s / 2), dy = (y - s / 2) / (s / 2);
      const edge = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy * 2.2));
      const v = Math.max(0, fbm(n3, x * 0.02, y * 0.035, 4) * 0.5 + 0.55) * edge;
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, v * 300);
    }
    ctx.putImageData(img, 0, 0);
  }, { repeat: false, srgb: false });

  /* ---------------- rider ---------------- */
  TEX.rider = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#4a86e8'; ctx.fillRect(0, 0, s, s);
    mottle(ctx, s, n4, 0.05, 0.35, [90, 150, 255]);
    ctx.strokeStyle = 'rgba(20,50,130,0.7)'; ctx.lineWidth = 9;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * 38);
      ctx.quadraticCurveTo(s * 0.5, i * 38 + 26, s, i * 38); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(192,57,43,0.55)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 120); ctx.quadraticCurveTo(s * 0.5, 150, s, 116); ctx.stroke();
  });
  TEX.riderGlow = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#9ff8ff';
    for (let i = 0; i < 70; i++) { ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 2.0, 0, 7); ctx.fill(); }
  });

  /* ---------------- VEYRA skin (albedo / bump / roughness) ---------------- */
  const S = 1024, COLS = 58, ROWS = 74;
  const belly = (x) => Math.exp(-Math.pow((x / S - 0.5) / 0.11, 2));

  const skinC = cv(S), sc = skinC.getContext('2d');
  const bumpC = cv(S), bc = bumpC.getContext('2d');
  const roughC = cv(S), rc = roughC.getContext('2d');

  const base = sc.createLinearGradient(0, 0, S, 0);
  base.addColorStop(0.00, '#12452f');
  base.addColorStop(0.16, '#1d6b3c');
  base.addColorStop(0.34, '#2f8a45');
  base.addColorStop(0.50, '#cfe3b4');
  base.addColorStop(0.66, '#2f8a45');
  base.addColorStop(0.84, '#1d6b3c');
  base.addColorStop(1.00, '#12452f');
  sc.fillStyle = base; sc.fillRect(0, 0, S, S);
  mottle(sc, S, n4, 0.028, 0.5, [120, 190, 120]);

  bc.fillStyle = '#808080'; bc.fillRect(0, 0, S, S);
  rc.fillStyle = '#9a9a9a'; rc.fillRect(0, 0, S, S);

  scaleField(S, COLS, ROWS, (x, y, w, h) => {
    const b = belly(x);
    const jr = (hash(x * 0.7, y * 1.3) - 0.5);
    // albedo scale body
    const g = sc.createLinearGradient(x, y, x, y + h);
    const l = 1 + jr * 0.16;
    g.addColorStop(0, `rgba(${Math.min(255, 200 * l)},${Math.min(255, 232 * l)},${Math.min(255, 178 * l)},${0.10 + b * 0.20})`);
    g.addColorStop(0.55, 'rgba(255,255,255,0.02)');
    g.addColorStop(1, `rgba(6,26,14,${0.20 - b * 0.10})`);
    sc.fillStyle = g;
    sc.beginPath(); sc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.52, h * 0.60, 0, 0, TAU); sc.fill();
    sc.strokeStyle = `rgba(8,30,16,${0.22 - b * 0.12})`;
    sc.lineWidth = 1.4;
    sc.beginPath(); sc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.52, h * 0.60, 0, 0.08 * Math.PI, 0.92 * Math.PI); sc.stroke();
    // bump: raised centre, dark seam
    const bg = bc.createRadialGradient(x + w * 0.5, y + h * 0.42, 1, x + w * 0.5, y + h * 0.55, w * 0.62);
    bg.addColorStop(0, 'rgba(255,255,255,0.55)');
    bg.addColorStop(0.65, 'rgba(150,150,150,0.25)');
    bg.addColorStop(1, 'rgba(0,0,0,0.45)');
    bc.fillStyle = bg;
    bc.beginPath(); bc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.52, h * 0.60, 0, 0, TAU); bc.fill();
    // roughness: seams rougher, belly smoother
    rc.fillStyle = `rgba(${190 - b * 90},${190 - b * 90},${190 - b * 90},0.30)`;
    rc.beginPath(); rc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.44, h * 0.50, 0, 0, TAU); rc.fill();
  });

  // crimson dorsal bands + amber spotting, running the length of the body
  sc.save();
  sc.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 6; i++) {
    const y = 40 + i * 168;
    const g = sc.createLinearGradient(0, y, S, y + 90);
    g.addColorStop(0, 'rgba(150,34,26,0.92)');
    g.addColorStop(0.22, 'rgba(196,62,32,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(0.78, 'rgba(196,62,32,0.55)');
    g.addColorStop(1, 'rgba(150,34,26,0.92)');
    sc.fillStyle = g;
    sc.beginPath();
    sc.moveTo(0, y); sc.quadraticCurveTo(S * 0.5, y + 62, S, y + 10);
    sc.lineTo(S, y + 46); sc.quadraticCurveTo(S * 0.5, y + 104, 0, y + 34);
    sc.closePath(); sc.fill();
  }
  sc.restore();
  sc.save();
  sc.globalCompositeOperation = 'screen';
  for (let i = 0; i < 220; i++) {
    const x = rng() * S, y = rng() * S;
    if (belly(x) > 0.4) continue;
    const r = 3 + rng() * 9;
    const g = sc.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,150,54,0.55)');
    g.addColorStop(1, 'rgba(255,110,30,0)');
    sc.fillStyle = g; sc.beginPath(); sc.arc(x, y, r, 0, TAU); sc.fill();
  }
  sc.restore();
  // ventral plates
  sc.save();
  sc.globalAlpha = 0.35;
  for (let y = 0; y < S; y += 26) {
    sc.fillStyle = 'rgba(238,246,214,0.5)';
    sc.fillRect(S * 0.40, y, S * 0.20, 15);
    sc.fillStyle = 'rgba(120,140,96,0.35)';
    sc.fillRect(S * 0.40, y + 15, S * 0.20, 3);
  }
  sc.restore();

  TEX.skin = tex(skinC);
  TEX.skinBump = tex(bumpC, { srgb: false });
  TEX.skinRough = tex(roughC, { srgb: false });

  TEX.skinGlow = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) {
      const y = 34 + i * 84;
      for (let x = 10; x < s; x += 26) {
        const b = Math.exp(-Math.pow((x / s - 0.5) / 0.12, 2));
        if (b > 0.35) continue;
        ctx.fillStyle = 'rgba(125,252,255,0.95)';
        ctx.beginPath(); ctx.arc(x, y + 16 + Math.sin(x * 0.06) * 10, 2.6, 0, TAU); ctx.fill();
      }
    }
  });

  /* ---------------- VEYRA head plates ---------------- */
  const H = 512;
  const headC = cv(H), hc = headC.getContext('2d');
  const hg = hc.createLinearGradient(0, 0, 0, H);
  hg.addColorStop(0, '#7d1f18');
  hg.addColorStop(0.35, '#b83822');
  hg.addColorStop(0.72, '#d9622c');
  hg.addColorStop(1, '#e8b06a');
  hc.fillStyle = hg; hc.fillRect(0, 0, H, H);
  mottle(hc, H, n2, 0.04, 0.4, [220, 130, 90]);
  const headBumpC = cv(H), hbc = headBumpC.getContext('2d');
  hbc.fillStyle = '#808080'; hbc.fillRect(0, 0, H, H);
  scaleField(H, 34, 40, (x, y, w, h) => {
    const g = hc.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(255,196,130,0.16)');
    g.addColorStop(1, 'rgba(52,10,6,0.30)');
    hc.fillStyle = g;
    hc.beginPath(); hc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.54, h * 0.62, 0, 0, TAU); hc.fill();
    hc.strokeStyle = 'rgba(48,10,6,0.34)'; hc.lineWidth = 1.3;
    hc.beginPath(); hc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.54, h * 0.62, 0, 0.06 * Math.PI, 0.94 * Math.PI); hc.stroke();
    const bg = hbc.createRadialGradient(x + w * 0.5, y + h * 0.4, 1, x + w * 0.5, y + h * 0.55, w * 0.64);
    bg.addColorStop(0, 'rgba(255,255,255,0.6)');
    bg.addColorStop(1, 'rgba(0,0,0,0.5)');
    hbc.fillStyle = bg;
    hbc.beginPath(); hbc.ellipse(x + w * 0.5, y + h * 0.55, w * 0.54, h * 0.62, 0, 0, TAU); hbc.fill();
  });
  hc.save();
  hc.globalCompositeOperation = 'screen';
  hc.strokeStyle = 'rgba(255,168,70,0.55)'; hc.lineWidth = 7;
  for (let i = 0; i < 5; i++) {
    hc.beginPath(); hc.moveTo(0, 40 + i * 104);
    hc.quadraticCurveTo(H * 0.5, 74 + i * 104, H, 34 + i * 104); hc.stroke();
  }
  hc.restore();
  TEX.head = tex(headC);
  TEX.headBump = tex(headBumpC, { srgb: false });

  /* ---------------- wing membrane ---------------- */
  const MW = 1024, MH = 512;
  const memC = cv(MW, MH), mc = memC.getContext('2d');
  const mg = mc.createLinearGradient(0, 0, 0, MH);
  mg.addColorStop(0.00, '#1d5f36');
  mg.addColorStop(0.28, '#2f8f43');
  mg.addColorStop(0.68, '#4fae55');
  mg.addColorStop(1.00, '#79c96a');
  mc.fillStyle = mg; mc.fillRect(0, 0, MW, MH);
  mottle(mc, MW, n3, 0.02, 0.35, [140, 210, 140]);
  // leading-edge crimson wash
  const lead = mc.createLinearGradient(0, 0, 0, MH * 0.34);
  lead.addColorStop(0, 'rgba(168,44,28,0.85)');
  lead.addColorStop(0.55, 'rgba(190,70,34,0.30)');
  lead.addColorStop(1, 'rgba(190,70,34,0)');
  mc.fillStyle = lead; mc.fillRect(0, 0, MW, MH * 0.34);
  // amber ocelli along the leading third
  for (let i = 0; i < 90; i++) {
    const x = rng() * MW, y = rng() * MH * 0.42, r = 5 + rng() * 16;
    const g = mc.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,158,58,0.5)');
    g.addColorStop(0.6, 'rgba(214,92,32,0.22)');
    g.addColorStop(1, 'rgba(214,92,32,0)');
    mc.fillStyle = g; mc.beginPath(); mc.arc(x, y, r, 0, TAU); mc.fill();
  }
  // primary veins fan from the wrist toward the trailing edge
  const memBumpC = cv(MW, MH), mbc = memBumpC.getContext('2d');
  mbc.fillStyle = '#7a7a7a'; mbc.fillRect(0, 0, MW, MH);
  const vein = (ctx2, x0, y0, x1, y1, w, col) => {
    ctx2.strokeStyle = col; ctx2.lineWidth = w; ctx2.lineCap = 'round';
    ctx2.beginPath(); ctx2.moveTo(x0, y0);
    ctx2.quadraticCurveTo((x0 + x1) * 0.5 + 26, (y0 + y1) * 0.5, x1, y1);
    ctx2.stroke();
  };
  for (let i = 0; i <= 9; i++) {
    const x = (i / 9) * MW;
    vein(mc, MW * 0.5, 6, x, MH, 7, 'rgba(12,44,22,0.55)');
    vein(mc, MW * 0.5, 6, x, MH, 2.4, 'rgba(190,232,168,0.30)');
    vein(mbc, MW * 0.5, 6, x, MH, 8, 'rgba(255,255,255,0.55)');
  }
  for (let r = 1; r <= 6; r++) {
    const y = (r / 7) * MH;
    vein(mc, 0, y, MW, y + 16, 2.2, 'rgba(12,44,22,0.30)');
    vein(mbc, 0, y, MW, y + 16, 3, 'rgba(210,210,210,0.35)');
  }
  // alpha: solid at the arm, thinning to the trailing edge and tips
  const alphaC = cv(MW, MH), ac = alphaC.getContext('2d');
  ac.drawImage(memC, 0, 0);
  const ad = ac.getImageData(0, 0, MW, MH);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const v = y / MH, u = x / MW;
    const edge = Math.min(1, Math.min(u, 1 - u) * 9);
    let a = 255 * (1.0 - v * 0.13) * (0.82 + 0.18 * edge);
    a *= 0.90 + 0.10 * fbm(n1, x * 0.02, y * 0.02, 2);
    ad.data[(y * MW + x) * 4 + 3] = Math.max(0, Math.min(255, a));
  }
  ac.putImageData(ad, 0, 0);
  TEX.membrane = tex(alphaC, { repeat: false });
  TEX.memBump = tex(memBumpC, { repeat: false, srgb: false });

  TEX.memGlow = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i <= 9; i++) {
      const x = (i / 9) * s;
      ctx.strokeStyle = 'rgba(56,242,255,0.85)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(s * 0.5, 4);
      ctx.quadraticCurveTo((s * 0.5 + x) * 0.5 + 13, s * 0.5, x, s); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,63,212,0.75)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(2, s); ctx.lineTo(s - 2, s); ctx.stroke();
  }, { repeat: false });

  /* ---------------- eye ---------------- */
  TEX.eye = canvasTex(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 3, c, c, c - 4);
    g.addColorStop(0, '#ffe9a8');
    g.addColorStop(0.45, '#ffb02e');
    g.addColorStop(0.82, '#a8560c');
    g.addColorStop(1, '#2a1404');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c, c, c - 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,26,4,0.55)'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 12, c + Math.sin(a) * 12);
      ctx.lineTo(c + Math.cos(a) * (c - 8), c + Math.sin(a) * (c - 8));
      ctx.stroke();
    }
    ctx.fillStyle = '#08060a';
    ctx.beginPath(); ctx.ellipse(c, c, 6.5, c - 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(c - 13, c - 16, 7, 5, -0.5, 0, TAU); ctx.fill();
  }, { repeat: false });

  for (const k of Object.keys(TEX)) TEX[k].anisotropy = aniso;
}

const TAU = Math.PI * 2;
function hash(x, y) { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); }
