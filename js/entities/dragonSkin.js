// Canvas-painted maps for the Veyra: body, head, wing sail, eye.
// Colours are a sunset bird: ink-teal back, cream belly, coral-to-gold wings
// with one big sunbittern eyespot each, so it reads against the green forest.
import * as THREE from 'three';
import { mulberry32 } from '../utils/math.js';

const TAU = Math.PI * 2;

// Wing plan space (dragon-local, rest pose). The sail texture is painted as if
// looking straight down on the spread wing, so markings land where drawn.
export const PLAN = { span: 12.3, front: 5.9, back: 0.3 };
export const planUV = (x, z, out, i) => {
  out[i] = Math.min(1, Math.abs(x) / PLAN.span);
  out[i + 1] = Math.min(1, Math.max(0, (PLAN.front - z) / (PLAN.front - PLAN.back)));
};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { srgb = true, flip = true, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) t.wrapS = THREE.RepeatWrapping;
  t.flipY = flip;
  t.anisotropy = 8;
  return t;
}
function gradient(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, col] of stops) g.addColorStop(at, col);
  return g;
}
function blob(ctx, x, y, rx, ry, inner, outer) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, inner); g.addColorStop(0.55, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill();
  ctx.restore();
}
// pebbled hide: the same scale layout drawn into colour and height
function scales(c, b, w, h, cols, rows, strength) {
  const cw = w / cols, ch = h / rows;
  for (let r = 0; r <= rows; r++) {
    const off = (r & 1) ? cw * 0.5 : 0;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off + cw * 0.5, y = r * ch;
      c.strokeStyle = `rgba(4,10,24,${strength})`; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(x, y, cw * 0.55, ch * 0.62, 0, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
      c.strokeStyle = `rgba(255,240,210,${strength * 0.45})`; c.lineWidth = 1;
      c.beginPath(); c.ellipse(x, y - 1.5, cw * 0.42, ch * 0.48, 0, 1.15 * Math.PI, 1.85 * Math.PI); c.stroke();
      if (!b) continue;
      const g = b.createRadialGradient(x, y - ch * 0.1, 1, x, y, cw * 0.62);
      g.addColorStop(0, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0.4)');
      b.fillStyle = g;
      b.beginPath(); b.ellipse(x, y, cw * 0.54, ch * 0.62, 0, 0, TAU); b.fill();
    }
  }
}

// Body: x = around (0 and 1 are the spine, 0.5 the belly), y = head (top) to tail tip.
function body() {
  const W = 1024, H = 1024, rng = mulberry32(7);
  const [c, x] = canvas(W, H);
  x.fillStyle = gradient(x, 0, 0, W, 0, [
    [0, '#161d45'], [0.11, '#123a5c'], [0.23, '#137a80'], [0.31, '#2a9d8f'], [0.38, '#e0a44e'], [0.5, '#f6e2ae'],
    [0.62, '#e0a44e'], [0.69, '#2a9d8f'], [0.77, '#137a80'], [0.89, '#123a5c'], [1, '#161d45']]);
  x.fillRect(0, 0, W, H);
  // coral saddle-chevrons pointing toward the head, along the spine
  for (let i = 0; i < 17; i++) {
    const y = 40 + i * 58 + rng() * 12, len = 150 + rng() * 80, th = 17 + rng() * 9;
    for (const [sx, dir] of [[0, 1], [W, -1]]) {
      x.fillStyle = gradient(x, sx, 0, sx + dir * len, 0, [[0, '#ff7a3c'], [0.6, '#e0412f'], [1, 'rgba(160,30,60,0)']]);
      x.beginPath();
      x.moveTo(sx, y - 26);
      x.quadraticCurveTo(sx + dir * len * 0.55, y - 6, sx + dir * len, y + 34);
      x.quadraticCurveTo(sx + dir * len * 0.5, y + th, sx, y - 26 + th * 1.6);
      x.closePath(); x.fill();
    }
  }
  // flank freckles
  for (let i = 0; i < 260; i++) {
    const side = i & 1 ? 0.27 : 0.73;
    const px = (side + (rng() - 0.5) * 0.13) * W, py = rng() * H, r = 2.5 + rng() * 6;
    blob(x, px, py, r, r * 1.3, rng() < 0.7 ? '#6ff0d8' : '#ffd36a', 'rgba(20,60,80,0)');
  }
  // throat blaze under the neck and gold rings down the tail
  blob(x, W * 0.5, 40, 150, 260, 'rgba(226,60,48,0.85)', 'rgba(226,60,48,0)');
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i & 1 ? 'rgba(255,190,70,0.85)' : 'rgba(228,70,48,0.85)';
    x.fillRect(0, H - 300 + i * 48, W, 17);
  }
  // belly plates
  for (let y = 0; y < H; y += 21) {
    x.fillStyle = 'rgba(120,66,30,0.28)'; x.fillRect(W * 0.42, y, W * 0.16, 3);
    x.fillStyle = 'rgba(255,246,214,0.25)'; x.fillRect(W * 0.42, y + 3, W * 0.16, 7);
  }
  const [bc, b] = canvas(W, H);
  b.fillStyle = '#808080'; b.fillRect(0, 0, W, H);
  scales(x, b, W, H, 64, 96, 0.3);

  const [gc, g] = canvas(256, 512);
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 512);
  for (let y = 8; y < 512; y += 13) {
    for (const u of [0.245, 0.755]) blob(g, (u + Math.sin(y * 0.05) * 0.025) * 256, y, 3, 3.6, '#7dfcff', 'rgba(0,0,0,0)');
    if (y % 39 < 13) for (const u of [0.04, 0.96]) blob(g, u * 256, y, 3.5, 5, '#ffb45e', 'rgba(0,0,0,0)');
  }
  return { map: tex(c), bump: tex(bc, { srgb: false }), glow: tex(gc) };
}

// Head: x = around, y = skull back (bottom) to beak tip (top).
function head() {
  const W = 512, H = 512, rng = mulberry32(31);
  const [c, x] = canvas(W, H);
  x.fillStyle = gradient(x, 0, 0, W, 0, [
    [0, '#1a2250'], [0.14, '#14486a'], [0.26, '#1d8a86'], [0.38, '#f0b44c'], [0.5, '#f6dfa8'],
    [0.62, '#f0b44c'], [0.74, '#1d8a86'], [0.86, '#14486a'], [1, '#1a2250']]);
  x.fillRect(0, 0, W, H);
  // coral mask sweeping back through each eye
  for (const u of [0.2, 0.8]) {
    blob(x, u * W, H * 0.74, 62, 150, '#e8452f', 'rgba(232,69,47,0)');
    blob(x, u * W, H * 0.75, 30, 62, '#0c1028', 'rgba(12,16,40,0)');
  }
  // horn beak
  x.fillStyle = gradient(x, 0, H * 0.55, 0, 0, [[0, 'rgba(40,24,40,0)'], [0.3, 'rgba(56,30,44,0.92)'], [0.72, 'rgba(120,62,40,0.95)'], [1, '#f4dfae']]);
  x.fillRect(0, 0, W, H * 0.55);
  for (let i = 0; i < 70; i++) {
    const px = rng() * W, py = H * (0.45 + rng() * 0.55), r = 2 + rng() * 4;
    blob(x, px, py, r, r, '#ffd36a', 'rgba(255,211,106,0)');
  }
  const [bc, b] = canvas(W, H);
  b.fillStyle = '#808080'; b.fillRect(0, 0, W, H);
  scales(x, b, W, H, 34, 46, 0.26);
  const [gc, g] = canvas(128, 128);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  for (let y = 62; y < 126; y += 9) for (const u of [0.13, 0.87]) blob(g, u * 128, y, 2.2, 2.6, '#7dfcff', 'rgba(0,0,0,0)');
  return { map: tex(c), bump: tex(bc, { srgb: false }), glow: tex(gc) };
}

function wing() {
  const W = 1024, H = 512, rng = mulberry32(53);
  const [c, x] = canvas(W, H);
  const [bc, b] = canvas(W, H);
  const P = (px, pz) => [(px / PLAN.span) * W, ((PLAN.front - pz) / (PLAN.front - PLAN.back)) * H];
  x.fillStyle = gradient(x, 0, 0, 0, H, [
    [0, '#2a1244'], [0.2, '#6d1b4f'], [0.4, '#c62f35'], [0.62, '#f06a22'], [0.82, '#ffb130'], [1, '#ffe08a']]);
  x.fillRect(0, 0, W, H);
  // teal root to marry the sail to the body, ink toward the tips
  x.fillStyle = gradient(x, 0, 0, W * 0.3, 0, [[0, 'rgba(19,92,108,0.95)'], [0.5, 'rgba(30,130,130,0.55)'], [1, 'rgba(30,130,130,0)']]);
  x.fillRect(0, 0, W * 0.3, H);
  x.fillStyle = gradient(x, W * 0.68, 0, W, 0, [[0, 'rgba(24,12,48,0)'], [0.65, 'rgba(24,12,48,0.82)'], [1, 'rgba(14,8,32,0.98)']]);
  x.fillRect(W * 0.68, 0, W * 0.32, H);
  // torn-edge barring toward the trailing side
  for (let i = 0; i < 70; i++) {
    const px = rng() * W, py = H * (0.55 + rng() * 0.45), rx = 5 + rng() * 14, ry = 14 + rng() * 46;
    x.save(); x.translate(px, py); x.rotate(-(px / W) * 1.1);
    blob(x, 0, 0, rx, ry, 'rgba(70,14,48,0.55)', 'rgba(70,14,48,0)');
    x.restore();
  }
  // eyespots
  const eye = (px, pz, r) => {
    const [ex, ey] = P(px, pz), sx = r * W / PLAN.span, sy = r * H / (PLAN.front - PLAN.back);
    blob(x, ex, ey, sx * 1.45, sy * 1.45, 'rgba(38,12,52,0.95)', 'rgba(38,12,52,0)');
    blob(x, ex, ey, sx * 1.08, sy * 1.08, '#fff0b8', 'rgba(255,240,184,0.9)');
    blob(x, ex, ey, sx * 0.88, sy * 0.88, '#e63b2e', '#b51f3c');
    blob(x, ex + sx * 0.08, ey - sy * 0.06, sx * 0.56, sy * 0.56, '#17103a', '#251a5c');
    blob(x, ex + sx * 0.26, ey - sy * 0.24, sx * 0.17, sy * 0.15, '#7dfcff', 'rgba(125,252,255,0.6)');
  };
  eye(7.15, 2.75, 0.82);
  eye(3.15, 2.35, 0.5);
  // veins fanning from elbow and wrist
  b.fillStyle = '#7a7a7a'; b.fillRect(0, 0, W, H);
  const vein = (a, z, bend, wd) => {
    const [x0, y0] = P(...a), [x1, y1] = P(...z);
    const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2;
    for (const [ctx, col, k] of [[x, 'rgba(40,6,40,0.45)', 1], [x, 'rgba(255,214,150,0.28)', 0.35], [b, 'rgba(255,255,255,0.6)', 1.3]]) {
      ctx.strokeStyle = col; ctx.lineWidth = wd * k; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
    }
  };
  const wrist = [5.5, 4.7], elbow = [2.7, 3.55];
  for (const end of [[11.4, 3.2], [9.6, 1.9], [8.9, 1.4], [8.0, 1.2], [7.0, 1.3], [6.2, 1.3], [5.0, 0.9]]) vein(wrist, end, 14, 5);
  for (const end of [[4.3, 0.9], [3.3, 0.9], [2.3, 1.0], [1.4, 1.2]]) vein(elbow, end, 10, 4);
  for (let i = 0; i < 1400; i++) {
    const px = rng() * W, py = rng() * H;
    x.fillStyle = rng() < 0.5 ? 'rgba(255,225,170,0.13)' : 'rgba(30,4,34,0.16)';
    x.beginPath(); x.arc(px, py, 1 + rng() * 2.4, 0, TAU); x.fill();
  }
  const [gc, g] = canvas(512, 256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
  for (const [px, pz, r] of [[7.15, 2.75, 0.82], [3.15, 2.35, 0.5]]) {
    const [ex, ey] = P(px, pz);
    g.strokeStyle = '#7dfcff'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(ex / 2, ey / 2, r * 0.95 * 512 / PLAN.span, r * 0.95 * 256 / (PLAN.front - PLAN.back), 0, 0, TAU); g.stroke();
  }
  for (let i = 0; i < 150; i++) {
    const px = rng() * 512, py = 256 * (0.6 + rng() * 0.4);
    blob(g, px, py, 2.4, 2.4, rng() < 0.75 ? '#7dfcff' : '#ff5fd8', 'rgba(0,0,0,0)');
  }
  return { map: tex(c, { flip: false, wrap: false }), bump: tex(bc, { srgb: false, flip: false, wrap: false }), glow: tex(gc, { flip: false, wrap: false }) };
}

function eye() {
  const S = 128, m = S / 2;
  const [c, x] = canvas(S, S);
  const g = x.createRadialGradient(m, m, 3, m, m, m - 3);
  g.addColorStop(0, '#fff3b0'); g.addColorStop(0.45, '#ffb62e'); g.addColorStop(0.8, '#d8431c'); g.addColorStop(1, '#30070a');
  x.fillStyle = g; x.beginPath(); x.arc(m, m, m - 3, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(80,20,4,0.5)'; x.lineWidth = 1.3;
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU;
    x.beginPath(); x.moveTo(m + Math.cos(a) * 14, m + Math.sin(a) * 14); x.lineTo(m + Math.cos(a) * (m - 9), m + Math.sin(a) * (m - 9)); x.stroke();
  }
  x.fillStyle = '#07040a'; x.beginPath(); x.ellipse(m, m, 9, m - 16, 0, 0, TAU); x.fill();
  x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.ellipse(m - 15, m - 18, 9, 6, -0.6, 0, TAU); x.fill();
  return tex(c, { wrap: false });
}

export function buildDragonSkin() {
  return { body: body(), head: head(), wing: wing(), eye: eye() };
}
