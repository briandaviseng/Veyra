// Every surface in the world is textured — all maps are generated here on canvas.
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
      img.data[i] = v * 235; img.data[i + 1] = v * 255; img.data[i + 2] = v * 240; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });

  TEX.bark = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#4a3b52'; ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 3) {
      const w = fbm(n2, x * 0.08, 0, 3);
      ctx.fillStyle = `rgba(${20 + w * 20},${14 + w * 14},${26 + w * 22},0.55)`;
      ctx.fillRect(x, 0, 2, s);
    }
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(120,220,200,${0.05 + rng() * 0.1})`;
      ctx.fillRect(rng() * s, rng() * s, 2, 6 + rng() * 18);
    }
  });

  TEX.leaf = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = fbm(n3, x * 0.045, y * 0.045, 4) * 0.5 + 0.5;
      const i = (y * s + x) * 4;
      img.data[i] = 18 + v * 40; img.data[i + 1] = 90 + v * 90; img.data[i + 2] = 70 + v * 70; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.strokeStyle = 'rgba(6,30,24,0.5)';
    for (let i = 0; i < 40; i++) {
      ctx.beginPath(); ctx.moveTo(rng() * s, rng() * s);
      ctx.lineTo(rng() * s, rng() * s); ctx.lineWidth = 1; ctx.stroke();
    }
  });

  TEX.fern = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let f = 0; f < 6; f++) {
      const bx = s * 0.5 + (rng() - 0.5) * 60, ang = -Math.PI / 2 + (rng() - 0.5) * 1.5;
      const len = 120 + rng() * 100;
      ctx.strokeStyle = `rgba(${30 + rng() * 40},${160 + rng() * 70},${110 + rng() * 60},0.95)`;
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

  TEX.skin = canvasTex(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#0d5468'); g.addColorStop(0.45, '#1a8fa0'); g.addColorStop(1, '#cdeee6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(4,30,38,0.22)'; ctx.lineWidth = 2;
    for (let y = 0; y < s; y += 14) {
      const off = (y / 14) % 2 ? 12 : 0;
      for (let x = -12; x < s + 12; x += 24) {
        ctx.beginPath(); ctx.arc(x + off, y, 12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    }
    for (let i = 0; i < 5; i++) {
      const y = 30 + i * 42;
      const gr = ctx.createLinearGradient(0, y, s, y + 60);
      gr.addColorStop(0, 'rgba(255,63,212,0.55)'); gr.addColorStop(1, 'rgba(255,154,46,0.5)');
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(s * 0.5, y + 46, s, y + 8);
      ctx.lineTo(s, y + 22); ctx.quadraticCurveTo(s * 0.5, y + 62, 0, y + 16); ctx.fill();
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

  TEX.membrane = canvasTex(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, 0);
    g.addColorStop(0, '#0e6b7d'); g.addColorStop(0.75, '#1798ab'); g.addColorStop(1, '#35f0ff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(4,40,50,0.6)'; ctx.lineWidth = 5;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.moveTo(0, s * 0.5);
      ctx.quadraticCurveTo(s * 0.5, s * (i / 6), s, s * (i / 6)); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,63,212,0.16)';
    for (let i = 0; i < 26; i++) { ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 8 + rng() * 22, 0, 7); ctx.fill(); }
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
  });
  TEX.riderGlow = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#9ff8ff';
    for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.arc(rng() * s, rng() * s, 2.2, 0, 7); ctx.fill(); }
  });

  TEX.rock = canvasTex(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const band = Math.sin(y * 0.11 + fbm(n1, x * 0.03, y * 0.03, 3) * 3) * 0.5 + 0.5;
      const v = 0.6 + band * 0.4 + (hash(x, y) - 0.5) * 0.14;
      const i = (y * s + x) * 4;
      img.data[i] = 74 * v; img.data[i + 1] = 63 * v; img.data[i + 2] = 99 * v; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });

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

function hash(x, y) { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); }
