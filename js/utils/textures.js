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

export function buildTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const n1 = makeNoise2D(11), n2 = makeNoise2D(23), n3 = makeNoise2D(47);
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

  // Green body skin with crimson/orange dorsal bands.
  TEX.skin = canvasTex(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#2f7a33'); g.addColorStop(0.45, '#4f9a3f'); g.addColorStop(1, '#d8e8c0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(10,40,14,0.24)'; ctx.lineWidth = 2;
    for (let y = 0; y < s; y += 14) {
      const off = (y / 14) % 2 ? 12 : 0;
      for (let x = -12; x < s + 12; x += 24) {
        ctx.beginPath(); ctx.arc(x + off, y, 12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    }
    for (let i = 0; i < 5; i++) {
      const y = 26 + i * 40;
      const gr = ctx.createLinearGradient(0, y, s, y + 60);
      gr.addColorStop(0, 'rgba(192,57,43,0.6)'); gr.addColorStop(1, 'rgba(230,126,34,0.55)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(s * 0.5, y + 46, s, y + 8);
      ctx.lineTo(s, y + 22); ctx.quadraticCurveTo(s * 0.5, y + 62, 0, y + 16); ctx.fill();
    }
    ctx.fillStyle = 'rgba(230,126,34,0.5)';
    for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.arc(rng() * s, 60 + rng() * 200, 3 + rng() * 5, 0, 7); ctx.fill(); }
  });

  // Crimson head / chest map (reference ikran head).
  TEX.skinHead = canvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#a83226'); g.addColorStop(0.6, '#c94f2a'); g.addColorStop(1, '#e8b06a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(60,14,10,0.35)'; ctx.lineWidth = 2;
    for (let y = 0; y < s; y += 10) {
      const off = (y / 10) % 2 ? 8 : 0;
      for (let x = -8; x < s + 8; x += 16) {
        ctx.beginPath(); ctx.arc(x + off, y, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(230,126,34,0.7)'; ctx.lineWidth = 6;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(0, 30 + i * 52);
      ctx.quadraticCurveTo(s * 0.5, 50 + i * 52, s, 26 + i * 52); ctx.stroke();
    }
  });

  TEX.skinGlow = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#7dfcff';
    for (let i = 0; i < 5; i++) {
      const y = 40 + i * 42;
      for (let x = 14; x < s; x += 34) { ctx.beginPath(); ctx.arc(x, y + 18 + Math.sin(x * 0.05) * 12, 3.4, 0, 7); ctx.fill(); }
    }
  });

  // Green membrane, crimson leading edge, orange spots, dark finger veins.
  TEX.membrane = canvasTex(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, 0);
    g.addColorStop(0, '#2f8f3a'); g.addColorStop(0.7, '#5fb843'); g.addColorStop(1, '#8fd94f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    const edge = ctx.createLinearGradient(0, 0, 0, s);
    edge.addColorStop(0, 'rgba(192,57,43,0.85)'); edge.addColorStop(0.25, 'rgba(192,57,43,0.25)'); edge.addColorStop(0.5, 'rgba(192,57,43,0)');
    ctx.fillStyle = edge; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(10,44,16,0.6)'; ctx.lineWidth = 5;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.moveTo(0, s * 0.5);
      ctx.quadraticCurveTo(s * 0.5, s * (i / 6), s, s * (i / 6)); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(230,126,34,0.4)';
    for (let i = 0; i < 30; i++) { ctx.beginPath(); ctx.arc(rng() * s, rng() * s * 0.6, 6 + rng() * 16, 0, 7); ctx.fill(); }
  });

  TEX.memGlow = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#38f2ff'; ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.moveTo(0, s * 0.5);
      ctx.quadraticCurveTo(s * 0.5, s * (i / 6), s, s * (i / 6)); ctx.stroke();
    }
    ctx.strokeStyle = '#ff3fd4'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(s - 4, 0); ctx.lineTo(s - 4, s); ctx.stroke();
  });

  TEX.rider = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#4a86e8'; ctx.fillRect(0, 0, s, s);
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
    for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 2.2, 0, 7); ctx.fill(); }
  });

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

  for (const k of Object.keys(TEX)) TEX[k].anisotropy = aniso;
}

const TAU = Math.PI * 2;
function hash(x, y) { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); }
