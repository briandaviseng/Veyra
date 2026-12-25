// Rasterizes the SVG icon to PNGs and patches the manifest + apple-touch-icon.
// Runs in CI (GitHub Actions) so the deployed PWA has full icon coverage.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const svg = await readFile(new URL('../icons/icon.svg', import.meta.url));
const sizes = [192, 512, 180];
for (const s of sizes) {
  await sharp(svg, { density: 300 }).resize(s, s).png().toFile(new URL(`../icons/icon-${s}.png`, import.meta.url).pathname);
  console.log(`icon-${s}.png written`);
}

const manifestPath = new URL('../manifest.webmanifest', import.meta.url);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
manifest.icons = [
  ...manifest.icons,
  { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
];
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log('manifest patched with PNG icons');

const indexPath = new URL('../index.html', import.meta.url);
let html = await readFile(indexPath, 'utf8');
html = html.replace('href="./icons/icon.svg" id="apple-icon"', 'href="./icons/icon-180.png" id="apple-icon"');
await writeFile(indexPath, html);
console.log('apple-touch-icon patched');
