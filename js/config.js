// Central tuning + world layout for VEYRA.
export const WORLD = {
  size: 4200, half: 2100, waterY: 5.5,
  bounds: 1900, ceiling: 820,
  dayLength: 300, // seconds per full day at timeSpeed 1
  seed: 1337
};

export const riverX = (z) => 240 * Math.sin(z * 0.0015) + 130 * Math.sin(z * 0.0006 + 2.1);

export const SITES = {
  trees: [
    { x: -420, z: -300, name: 'Aylora of the Vale' },
    { x: 520, z: 640, name: 'Aylora of Twin Rivers' },
    { x: -160, z: 1180, name: 'Aylora of the Mist' },
    { x: 330, z: -1080, name: 'Aylora of the Falls' }
  ],
  bases: [
    { x: -920, z: 420, name: 'Harvester KX-3' },
    { x: 960, z: -540, name: 'Drill Platform AM-7' },
    { x: 720, z: 1320, name: 'Harvester KX-9' },
    { x: -1060, z: -920, name: 'Extraction Yard R-2' },
    { x: 140, z: -1520, name: 'Drill Platform VE-1' }
  ],
  islands: [
    { x: -620, z: 180, y: 300, r: 120 },
    { x: 460, z: -720, y: 345, r: 150 },
    { x: 920, z: 520, y: 265, r: 100 },
    { x: -320, z: -1320, y: 385, r: 170 },
    { x: 120, z: 930, y: 300, r: 110 },
    { x: -1120, z: -420, y: 330, r: 130 }
  ]
};

export const QUALITY = {
  low:    { pr: 1,   bloom: false, shadow: 0,    flora: 0.32, spores: 0.4, clouds: 6,  fx: 0.5,  bloomMul: 0 },
  medium: { pr: 1.5, bloom: true,  shadow: 1024, flora: 0.6,  spores: 0.7, clouds: 10, fx: 0.75, bloomMul: 0.8 },
  high:   { pr: 2,   bloom: true,  shadow: 2048, flora: 1,    spores: 1,   clouds: 12, fx: 1,    bloomMul: 1 },
  ultra:  { pr: 2,   bloom: true,  shadow: 4096, flora: 1,    spores: 1,   clouds: 12, fx: 1,    bloomMul: 1.2 }
};

export const FLIGHT = {
  base: 36, boostAdd: 42, min: 18, max: 118,
  turn: 1.55, pitchRate: 1.15, pitchMax: 0.85, bankMax: 0.9,
  boostDrain: 16, stamRegen: 12, boostRegenDelay: 0.8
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
  { kind: 'FIELD NOTE · CREATURE', name: 'Veyra', body: 'Four-winged sky hunter of Lumara. It chooses its rider once — the bond outlives every fall. Its wing membranes carry light of its own after dark.', stats: ['SPAN 15 m', 'TOP 118 km/h', 'BOND ∞'] },
  { kind: 'FIELD NOTE · SACRED FLORA', name: 'Aylora', body: 'Spirit trees older than memory. Circle their light and wounds close. When raiders gather beneath one, its glow begins to fade — answer quickly.', stats: ['HEAL AURA 70 m', 'TENDRILS 60', 'AGE ???'] },
  { kind: 'FIELD NOTE · PHENOMENON', name: 'Atokirina', body: 'Drifting spirit seeds, pure and curious. They gather near the river and the groves. Catch them mid-flight to mend your Veyra and feed the bond.', stats: ['HEAL +6', 'BOND +4', 'SCORE +40'] },
  { kind: 'FIELD NOTE · THREAT', name: 'Wasp Gunship', body: 'Harvester rotorcraft. They lead their tracers — bank hard when the bolts glow, or dive beneath their orbit. Three swift arrows end one.', stats: ['HP 3', 'TRACERS 8 dmg', 'ORBIT 70–110 m'] },
  { kind: 'FIELD NOTE · THE SKY', name: 'Vayu the Wanderer', body: 'The banded gas giant that Lumara orbits. It hangs in the sky day and night, storm-eye open. The floating spires drift in its pull like slow breath.', stats: ['ALWAYS WATCHING', 'STORM EYE', 'TIDE OF STONE'] }
];

export const LOAD_TIPS = [
  'Atokirina drift where the world dreams. Follow them to healing groves.',
  'Wasp gunships lead their shots — bank hard when the tracers glow.',
  'Diving trades height for speed. Pull up before the canopy.',
  'The Aylora mends those who circle its light.',
  'At night, Lumara breathes in color. Your wings remember it.',
  'Fill the bond, then press R — Spirit Surge doubles every arrow.',
  'White rings along the river begin a Sky Trial. Beat your best time.'
];
