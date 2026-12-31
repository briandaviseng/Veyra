// Central tuning + world layout for VEYRA — a 21.8 km world across eight biomes.

// The map is authored in "plan" metres and drawn STRETCH times wider. Heights and
// the size of things stay as they are; the country between them grows.
export const STRETCH = 1.3;
export const WORLD = {
  size: 16800 * STRETCH, half: 8400 * STRETCH, waterY: 5.5,
  bounds: 7900 * STRETCH, ceiling: 1650,
  dayLength: 1200,
  seed: 1337,
  fieldSeg: 768,
  tile: 1200
};
// Layout stretch: every landmark below was authored on the old 8.4 km map.
const K = 2;

export const RING_COUNT = 30;

// The northern river. Where it reaches the great cliff it feeds the Kinglor channels.
export const riverX = (z) => {
  const t = Math.min(1, Math.max(0, (z - 300) / 1600)), k = t * t * (3 - 2 * t);
  return -467 * (1 - k) + K * (480 * Math.sin(z / K * 0.00075) + 260 * Math.sin(z / K * 0.0003 + 2.1)) * k;
};

// the same river, in drawn metres
export const riverXAt = (z) => riverX(z / STRETCH) * STRETCH;
const drawn = (o) => ({ ...o, x: o.x * STRETCH, z: o.z * STRETCH });

// First take-off: over a river junction in Kinglor, looking north to the cliff.
const PLAN_SPAWN = { x: -930, y: 46, z: -1760, yaw: 0 };
export const SPAWN = drawn(PLAN_SPAWN);

export const BIOMES = [
  { name: 'Kinglor Rainforest',  ga: 0x1f4528, gb: 0x2a5731, rock: 0x6b675f, tint: 0xe6e8e4, fern: 0x3f6b36, base: 16, amp: 34, ridge: 0,   forest: 1.00, shroom: true },
  { name: 'Golden Upper Plains', ga: 0x8f7c3d, gb: 0xa38e4c, rock: 0x73634b, tint: 0xd9cfa8, fern: 0x9c8b4e, base: 12, amp: 14, ridge: 0,   forest: 0.10, shroom: false },
  { name: 'Lime Steppe',         ga: 0x687d3e, gb: 0x7b8f4d, rock: 0x5d644e, tint: 0xc2ccb0, fern: 0x7a8c4e, base: 15, amp: 20, ridge: 0,   forest: 0.22, shroom: false },
  { name: 'Clouded Forest',      ga: 0x645b78, gb: 0x7c7191, rock: 0x595369, tint: 0xb8aec9, fern: 0x82759c, base: 55, amp: 50, ridge: 60,  forest: 0.85, shroom: true },
  { name: 'Rust Canyons',        ga: 0x7d5139, gb: 0x916143, rock: 0x664635, tint: 0xc29e80, fern: 0x8f6246, base: 30, amp: 20, ridge: 170, forest: 0.05, shroom: false, terrace: 24 },
  { name: 'Ashen Spires',        ga: 0x989fa6, gb: 0xb3b8bd, rock: 0x686e75, tint: 0xcfd6dc, fern: 0xb2bec4, base: 90, amp: 40, ridge: 380, forest: 0.04, shroom: false, snow: 240 },
  { name: 'Teal Wetlands',       ga: 0x265750, gb: 0x32695e, rock: 0x344f4b, tint: 0xaac4ba, fern: 0x3b7a6c, base: 1.5, amp: 7, ridge: 0,   forest: 0.55, shroom: true },
  { name: 'Rose Bloom',          ga: 0x7c546e, gb: 0x946883, rock: 0x6b5262, tint: 0xc7aebd, fern: 0xa8829a, base: 18, amp: 26, ridge: 0,   forest: 0.60, shroom: true }
];

const SEEDS = [
  [-1200,-3000,6],[400,-3300,6],[1800,-2800,6],[-2400,-2600,6],[2600,-3400,6],[-400,-2300,6],
  [-1800,-1900,0],[900,-2000,0],[2200,-1600,0],[-2800,-1200,0],[300,-1300,0],
  [-900,-1500,7],[1500,-900,7],[-2000,-300,7],[2800,-2200,7],
  [-600,-200,2],[800,300,2],[-1600,600,2],[1800,-300,2],[0,900,2],
  [-300,1700,1],[1200,1500,1],[-1400,2000,1],[2200,900,1],[600,2400,1],
  [-800,3000,3],[700,3300,3],[-2200,2800,3],[2000,2600,3],[3200,1800,3],[-3200,1600,3],
  [3000,300,4],[3300,-800,4],[2600,1400,4],[-3000,-200,4],
  [-3300,600,5],[-3500,-800,5],[-2800,2200,5],[-3600,3000,5]
];
export const BIOME_SEEDS = SEEDS.map(([x, z, b]) => [x * K, z * K, b]);

const CHAINS = [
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
export const ISLAND_CHAINS = CHAINS.map(c => c.map(i => ({ x: i.x * K * STRETCH, z: i.z * K * STRETCH, y: i.y, r: i.r * 1.25 })));
export const ISLANDS = ISLAND_CHAINS.flat();

const PLAN_SITES = {
  trees: [
    { x: 876, z: -4230, name: 'Aylora of the Vale' },
    { x: 2400, z: 3000, name: 'Aylora of the Golden Field' },
    { x: -1200, z: -400, name: 'Aylora of the Steppe' },
    { x: -1600, z: 6000, name: 'Aylora of the Mist' },
    { x: -880, z: -5670, name: 'Aylora of the Reef' },
    { x: 2630, z: -3330, name: 'Aylora of the Bloom' }
  ],
  bases: [
    { x: 6000, z: 600, name: 'Harvester KX-3' },
    { x: -1314, z: -900, name: 'Drill Platform AM-7' },
    { x: -600, z: 3400, name: 'Harvester KX-9' },
    { x: 4400, z: 1800, name: 'Extraction Yard R-2' },
    { x: 1600, z: 600, name: 'Drill Platform VE-1' },
    { x: 1400, z: 6600, name: 'Harvester KX-12' },
    { x: -5139, z: -5634, name: 'Dredge Platform SL-4' },
    { x: 3095, z: -5040, name: 'Logger Camp TN-8' }
  ]
};
export const SITES = { trees: PLAN_SITES.trees.map(drawn), bases: PLAN_SITES.bases.map(drawn), islands: ISLANDS };
// what the ground is shaped from, before it is drawn wider
export const PLAN = { sites: PLAN_SITES, spawn: PLAN_SPAWN };

// Titans and spirit seeds are placed once; everything else streams in around the rider.
export const FLORA = {
  giants: 520,
  seeds: 200
};

// Look tuning: change a number, reload.
export const PASS1_TUNE = {
  fogDensity: 1.45,
  fogHeight: 80,
  bloomStrength: 0.22,
  toneMappingExposure: 1.02
};

// Water, night glow and motion. 1 is the designed amount, 0 switches a thing off.
export const PASS3_TUNE = {
  falls: { foam: 1, mist: 1, apron: 1, moon: 1 },     // falling water, spray, foam where it lands, cool glint after dark
  night: { foliage: 1, vines: 1, spirit: 1, spores: 1, motes: 1, fill: 1, bloom: 1 },
  wake:  1,                                           // the light you stir up in water and leaves
  air:   { rays: 1, contrast: 1 },                    // god rays; how far cloud puffs split into lit tops and shaded bellies
  life:  { sway: 1, drift: 1, pulse: 1 },             // gusts through the forest; mist, spores and motes; breathing glow
  tier: {                                             // glow is lifted on low, which has no bloom to help it
    low:    { glow: 1.12, apron: 0, motion: 0 },
    medium: { glow: 1,    apron: 1, motion: 0.8 },
    high:   { glow: 1,    apron: 1, motion: 1 },
    ultra:  { glow: 1,    apron: 1, motion: 1 }
  }
};

// Scale contrast and depth layering. Change a number, reload.
export const PASS4_TUNE = {
  scale: {             // 0 to 1: 1 = designed contrast, 0 = sizes as they were
    forest: 1,         // smaller streamed trees, canopy trees and ground plants
    ledge: 1,          // smaller, busier growth on cliffs, rock stacks and arches
    hero: 1            // taller hero titans, canopy giants, spires and great arches
  },
  depth: {
    haze: 0.75,        // even distance haze; 1 = as thick as before
    peaks: 1,          // thins that haze on high ground, so ridges, spires and islands stay sharp
    valley: 1,         // gathers ground mist into rivers and gorges; 0 = spread as before
    sunward: 1         // warm glow in the air toward the sun
  }
};
for (const k in PASS4_TUNE.scale) PASS4_TUNE.scale[k] = Math.min(1, Math.max(0, PASS4_TUNE.scale[k]));   // past 1, plants would turn inside out

// Surface and layering look. 1 is the designed amount, 0 switches a thing off.
export const PASS2_TUNE = {
  rock:    { strata: 1, crevice: 1, grain: 1, bump: 1 },
  ground:  { moss: 1, scree: 1, shore: 1, patch: 1 },        // moss, rubble, water's edge, patchiness
  foliage: { variation: 1, sunlit: 1, height: 1, density: 1 },
  mist:    { banks: 1, rays: 1, puffs: 1 },                  // on top of PASS1_TUNE's ground mist
  // What each quality setting pays for. detail: 0 none, 1 strata and ground, 2 adds fine beds.
  tier: {
    low:    { detail: 0, growth: 0,   mist: 0.6 },
    medium: { detail: 1, growth: 0.5, mist: 0.85 },
    high:   { detail: 2, growth: 1,   mist: 1 },
    ultra:  { detail: 2, growth: 1,   mist: 1 }
  }
};

export const QUALITY = {
  low:    { pr: 1,   bloom: false, shadow: 0,    flora: 0.26, spores: 0.4, clouds: 6,  fx: 0.5,  bloomMul: 0 },
  medium: { pr: 1.5, bloom: true,  shadow: 1024, flora: 0.5,  spores: 0.7, clouds: 10, fx: 0.75, bloomMul: 0.8 },
  high:   { pr: 2,   bloom: true,  shadow: 2048, flora: 0.85, spores: 1,   clouds: 12, fx: 1,    bloomMul: 1 },
  ultra:  { pr: 2,   bloom: true,  shadow: 4096, flora: 1,    spores: 1,   clouds: 12, fx: 1,    bloomMul: 1.2 }
};

// Pitch is throttle. Dives build and KEEP speed; brake is its own control.
// Paced to the map: a level glide (about 46 km/h) takes some 28 minutes to cross it.
export const FLIGHT = {
  base: 13, min: 2.2, max: 72,
  flapImpulse: 9, flapCost: 7, flapDiveBonus: 0.95,
  turn: 1.55, pitchRate: 1.2, pitchMax: 1.05, bankMax: 1.0,
  stamRegen: 12,
  diveGrav: 34, drag: 0.17,
  brakeSpeed: 2.6, brakeDrag: 1.7,
  rollTime: 0.7, rollCd: 1.5,
  perchSpeed: 8, perchAlt: 5.5,
  climbSpeed: 17,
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
  { kind: 'FIELD NOTE · CREATURE', name: 'Veyra', body: 'Sunset-winged sky hunter of Lumara. Hook-beaked, twin-crested, with an eyespot on each sail. It chooses its rider once — the bond outlives every fall.', stats: ['SPAN 15 m', 'DIVE 260 km/h', 'BOND ∞'] },
  { kind: 'FIELD NOTE · THE LAND', name: 'Kinglor Forest', body: 'The southern forest: a second canopy rides 50 metres up, with room to fly beneath it. Hometrees rise 100 to 170 metres, and the great ones 440 to 620, buttressed at the root and limbed wide enough to fly between. Sheer tablelands shed broad falls into the river gorges. The floating peaks of the Boundless Range hang over Shadow Wood, far above the treetops.', stats: ['600 m HOMETREE', '8 BIOMES', 'RISING SPIRES'] },
  { kind: 'FIELD NOTE · SACRED FLORA', name: 'Aylora', body: 'Six spirit trees, one per great biome. Circle their light — anywhere in the column, canopy included — and wounds close.', stats: ['HEAL COLUMN 70 m', 'TENDRILS 72', 'AGE ???'] },
  { kind: 'FIELD NOTE · WILDLIFE', name: 'Herds & Flocks', body: 'Sailbacks graze the clearings, stilt-waders work the shallows, mantles ride the warm air. Swoop low and fast and herds run and flocks scatter. None is prey — they are the world noticing you.', stats: ['HERDS', 'FLOCKS', 'SKITTISH'] },
  { kind: 'FIELD NOTE · THE SKY', name: 'Vayu the Wanderer', body: 'The banded gas giant that Lumara orbits. It hangs in the sky day and night, storm-eye open. The floating spires drift in its pull like slow breath.', stats: ['ALWAYS WATCHING', 'STORM EYE', 'TIDE OF STONE'] }
];

export const LOAD_TIPS = [
  'Dive to build speed and keep it — then flap on the way down for a bigger burst.',
  'Brake (LB / Z) drags you to a hover. Hold it near the ground and you perch.',
  'Aim (LT / RMB) only zooms and frees the look — it no longer brakes you.',
  'Titan trunks are solid all the way up. Their limbs are not — thread them.',
  'Circle an Aylora at canopy height and it still mends you.',
  'Back / Select opens settings from the menu or the pause screen.',
  'At night the water and the leaves light up in your wake.'
];
