# VEYRA — Skies of Lumara 🐉

A fully 3D, open-world **dragon-riding flight game** in a bioluminescent alien world inspired by Pandora-like jungles — floating mountains, glowing rivers, spirit trees, a banded gas giant overhead, and a rider on the saddle shooting arrows at gunships in the air and harvester rigs on the ground.

**Zero build step. Zero binary assets.** Every model, texture and sound is generated in code at load. Ships as an installable, offline-capable **PWA** hosted on **GitHub Pages**.

> Original world and creatures. Not affiliated with any film franchise.

## Deploy to GitHub Pages

1. Push this repo to GitHub (branch `main`).
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. The included workflow generates PNG icons, then deploys. Your game is live at `https://<user>.github.io/<repo>/`.

## Run locally

```bash
npm start            # serves on http://localhost:8080
# or: python3 -m http.server 8080
```
