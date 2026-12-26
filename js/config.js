// Central tuning + world layout for VEYRA — 8.4 km² across eight biomes.
export const WORLD = {
  size: 8400, half: 4200, waterY: 5.5,
  bounds: 3900, ceiling: 900,
  dayLength: 300,
  seed: 1337,
  fieldSeg: 512,   // height field resolution — mesh and heightAt share this exactly
  tile: 600        // vegetation culling tile size
};

export const RING_COUNT = 16;

export const riverX = (z) => 480 * Math.sin(z * 0.00075) + 260 * Math.sin(z * 0.0003 + 2.1);

export const BIOMES = [
  { name: 'Kinglor Rainforest', ga: 0x235c2e, gb: 0x2f7a38, rock: 0x4a4e58, tint: 0xffffff, fern: 0x57a83f, base: 16, amp: 34, ridge: 0,   forest: 1.00, shroom: true },
  { name: 'Golden Upper Plains', ga: 0xc2a13c, gb: 0xd9bc55, rock: 0x8a6f4a, tint: 0xe8d27a, fern: 0xd9bc55, base: 12, amp: 14, ridge: 0,   forest: 0.10, shroom: false },
  { name: 'Lime Steppe',         ga: 0x8fb84a, gb: 0xa9c95e, rock: 0x6f7a52, tint: 0xd6e89a, fern: 0xa9c95e, base: 15, amp: 20, ridge: 0,   forest: 0.22, shroom: false },
  { name: 'Clouded Forest',      ga: 0x8f7ab8, gb: 0xb49ad9, rock: 0x6a5f8a, tint: 0xc9b2f2, fern: 0xb9a0e8, base: 55, amp: 50, ridge: 60,  forest: 0.85, shroom: true },
  { name: 'Rust Canyons',        ga: 0xa8623a, gb: 0xc07a48, rock: 0x7a4a30, tint: 0xd9a06a, fern: 0xc07a48, base: 30, amp: 20, ridge: 170, forest: 0.05, shroom: false, terrace: 24 },
  { name: 'Ashen Spires',        ga: 0xb9c2cc, gb: 0xd8dde2, rock: 0x7d8590, tint: 0xdfe8f2, fern: 0xcfe0ea, base: 90, amp: 40, ridge: 380, forest: 0.04, shroom: false, snow: 240 },
  { name: 'Teal Wetlands',       ga: 0x2e7a6e, gb: 0x3f8f7a, rock: 0x3a6a62, tint: 0xbff2d9, fern: 0x4fc9a8, base: 1.5, amp: 7, ridge: 0,   forest: 0.55, shroom: true },
  { name: 'Rose Bloom',          ga: 0xb86a9e, gb: 0xd98fb8, rock: 0x8a5f7a, tint: 0xf2b2d9, fern: 0xf2b2d9, base: 18, amp: 26, ridge: 0,   forest: 0.60, shroom: true }
];

export const BIOME_SEEDS = [
  [-1200,-3000,6],[400,-3300,6],[1800,-2800,6],[-2400,-2600,6],[2600,-3400,6],[-400,-2300,6],
  [-1800,-1900,0],[900,-2000,0],[2200,-1600,0],[-2800,-1200,0],[300,-1300,0],
  [-900,-1500,7],[1500,-900,7],[-2000,-300,7],[2800,-2200,7],
  [-600,-200,2],[800,300,2],[-1600,600,2],[1800,-300,2],[0,900,2],
  [-300,1700,1],[1200,1500,1],[-1400,2000,1],[2200,900,1],[600,2400,1],
  [-800,3000,3],[700,3300,3],[-2200,2800,3],[2000,2600,3],[3200,1800,3],[-3200,1600,3],
  [3000,300,4],[3300,-800,4],[2600,1400,4],[-3000,-200,4],
  [-3300,600,5],[-3500,-800,5],[-2800,2200,5],[-3600,3000,5]
];

// Floating islands now arrive in chains; links get rocks, roots and vine bridges.
export const ISLAND_CHAINS = [
  [
    { x: -2600, z: -2400, y: 400, r: 190 },
    { x: -2050, z: -2050, y: 462, r: 150 },
    { x: -1500, z: -1750, y: 384, r: 120 },
    { x: -950,  z: -1500, y: 440, r: 170 }
  ],
  [
    { x: -1200, z: 2600, y: 420, r: 200 },
    { x: -500,  z: 2950, y: 500, r: 140 },
    { x: 250,   z: 3150, y: 392, r: 120 },
    { x: 950,   z: 2900, y: 462, r: 180 },
    { x: 1600,  z: 2500, y: 410, r: 130 }
  ],
  [
    { x: 2400, z: -600, y: 380, r: 160 },
    { x: 2800, z: 0,    y: 470, r: 200 },
    { x: 2600, z: 700,  y: 400, r: 130 },
    { x: 2100, z: 1300, y: 452, r: 150 }
  ]
];
export const ISLANDS = ISLAND_CHAINS.flat();

export const SITES = {
  trees: [
    { x: 900, z: -2000, name: 'Aylora of the Vale' },
    { x: 1200, z: 1500, name: 'Aylora of the Golden Field' },
    { x: -600, z: -200, name: 'Aylora of the Steppe' },
    { x: -800, z: 3000, name: 'Aylora of the Mist' },
    { x: -400, z: -2600, name: 'Aylora of the Reef' },
    { x: 1500, z: -900, name: 'Aylora of the Bloom' }
  ],
  bases: [
    { x: 3000, z: 300, name: 'Harvester KX-3' },
    { x: 3300, z: -800, name: 'Drill Platform AM-7' },
    { x: -300, z: 1700, name: 'Harvester KX-9' },
    { x: 2200, z: 900, name: 'Extraction Yard R-2' },
    { x: 800, z: 300, name: 'Drill Platform VE-1' },
    { x: 700, z: 3300, name: 'Harvester KX-12' },
    { x: 1800, z: -2800, name: 'Dredge Platform SL-4' },
    { x: -1800, z: -1900, name: 'Logger Camp TN-8' }
  ],
  islands: ISLANDS
};

// Vegetation budget. Tiling culls the off-screen share of this.
export const FLORA = {
  giants: 84,
  canopy: 34000,
  understory: 16000,
  palms: 3200,
  mushrooms: 2800,
  ferns: 30000,
  reeds: 4200,
  lilies: 1800,
  boulders: 1400,
  pines: 900,
  vines: 3000
};

export const QUALITY = {
  low:    { pr: 1,   bloom: false, shadow: 0,    flora: 0.26, spores: 0.4, clouds: 6,  fx: 0.5,  bloomMul: 0 },
  medium: { pr: 1.5, bloom: true,  shadow: 1024, flora: 0.5,  spores: 0.7, clouds: 10, fx: 0.75, bloomMul: 0.8 },
  high:   { pr: 2,   bloom: true,  shadow: 2048, flora: 0.85, spores: 1,   clouds: 12, fx: 1,    bloomMul: 1 },
  ultra:  { pr: 2,   bloom: true,  shadow: 4096, flora: 1,    spores: 1,   clouds: 12, fx: 1,    bloomMul: 1.2 }
};

export const FLIGHT = {
  base: 26, min: 4, max: 95,
  flapImpulse: 16, flapCost: 7,
  turn: 1.6, pitchRate: 1.2, pitchMax: 1.05, bankMax: 1.0,
  stamRegen: 12,
  diveGrav: 40, drag: 0.5,
  aimGlide: 11,
  rollTime: 0.7, rollCd: 1.5,
  perchSpeed: 10, perchAlt: 4.5,
  lookRate: 2.6, lookPitchRate: 2.0, lookYawMax: 2.9, lookPitchMax: 1.2, lookRecenter: 0.9
};

export const ARROWS = {
  swift:   { name: 'Swift',   dmg: 1, speed: 190, cd: 0.26, grav: 3.2, color: 0x7dfcff, pierce: 0, aoe: 0,  aoeDmg: 0 },
  burst:   { name: 'Burst',   dmg: 2, speed: 135, cd: 0.95, grav: 6,   color: 0xff9a2e, pierce: 0, aoe: 14, aoeDmg: 1.5 },
  piercer: { name: 'Piercer', dmg: 2, speed: 245, cd: 0.6,  grav: 1.2, color: 0xff3fd4, pierce: 2, aoe: 0,  aoeDmg: 0 }
};

export const DIFF = {
  calm:     { dmg: 0.6,  extra: -1, rate: 1.35, spread: 7,   label: 'Calm' },
  standard: { dmg: 1,    extra: 0,  rate: 1,    spread: 5,   label: 'Standard' },
  fierce:   { dmg: 1.45, extra: 1,  rate: 0.8,  spread: 3.5, label: 'Fierce' }
};

export const SCORE = { wasp: 150, rig: 220, drill: 600, seed: 40, ring: 60, trial: 800, event: 400 };
export const XP = { wasp: 45, rig: 70, drill: 160, seed: 12, event: 180, trial: 120 };

export const SPOTIFY_DEFAULT = 'spotify:playlist:37i9dQZF1DWZeKCadgRdKQ';

export const FIELD_NOTES = [
  { kind: 'FIELD NOTE · CREATURE', name: 'Veyra', body: 'Four-winged sky hunter of Lumara. Crimson-crowned, green-membraned. It chooses its rider once — the bond outlives every fall.', stats: ['SPAN 15 m', 'DIVE 340 km/h', 'BOND ∞'] },
  { kind: 'FIELD NOTE · THE LAND', name: 'Titan Grove', body: 'Hometrees rise 80 to 150 metres, buttressed at the root and limbed wide enough to fly between. The rivers and gorges beneath them are the old flight lanes.', stats: ['150 m TITANS', '8 BIOMES', '13 SPIRES'] },
  { kind: 'FIELD NOTE · SACRED FLORA', name: 'Aylora', body: 'Six spirit trees, one per great biome. Circle their light and wounds close. When raiders gather beneath one, its glow begins to fade — answer quickly.', stats: ['HEAL AURA 70 m', 'TENDRILS 72', 'AGE ???'] },
  { kind: 'FIELD NOTE · WILDLIFE', name: 'Herds & Flocks', body: 'Grazing herds break and run when you swoop low and fast. Roosting flocks burst out of the canopy in a single sheet of wings. Neither is prey — they are the world noticing you.', stats: ['10 HERDS', '12 FLOCKS', 'SKITTISH'] },
  { kind: 'FIELD NOTE · THE SKY', name: 'Vayu the Wanderer', body: 'The banded gas giant that Lumara orbits. It hangs in the sky day and night, storm-eye open. The floating spires drift in its pull like slow breath.', stats: ['ALWAYS WATCHING', 'STORM EYE', 'TIDE OF STONE'] }
];

export const LOAD_TIPS = [
  'The forest is grown on the same height field you fly over — nothing floats, nothing sinks.',
  'Titan hometrees reach 150 m. Their limbs are open — thread them.',
  'Rivers and gorges are lanes. The canopy closes over everything else.',
  'Swoop low and fast over a clearing and the herd will break.',
  'Pass close above the canopy at speed and roosting flocks burst out.',
  'At night the water and the leaves light up in your wake.',
  'Vine bridges link the floating chains. Fly under them.'
];
