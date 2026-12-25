# VEYRA — Skies of Lumara 🐉

A fully 3D, open-world **dragon-riding flight game** in a bioluminescent alien world inspired by Pandora-like jungles — floating mountains, glowing rivers, spirit trees, a banded gas giant overhead, and a rider on the saddle shooting arrows at gunships in the air and harvester rigs on the ground.

**Zero build step. Zero binary assets.** Every model, texture and sound is generated in code at load. Ships as an installable, offline-capable **PWA** hosted on **GitHub Pages**.

> Original world and creatures. Not affiliated with any film franchise.

## Deploy to GitHub Pages

1. Push this repo to GitHub (branch `main`). `index.html`, `css/`, `js/`, `icons/`, `sw.js` and `manifest.webmanifest` must sit at the **repository root**.
2. Repo **Settings → Pages → Source: GitHub Actions** (the included workflow generates PNG icons and deploys).
   - Using **Deploy from a branch** instead also works — pick `main` / `(root)`. PNG icons are skipped; the SVG icon is used.
3. Wait for the deployment to show a green check, then open `https://<user>.github.io/<repo>/`.

## Run locally

```bash
npm start            # serves on http://localhost:8080
# or: python3 -m http.server 8080
