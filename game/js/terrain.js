// terrain.js — the Ember Coast itself: a deterministic heightfield of islands,
// a harbour town, a lighthouse point and one grass-and-asphalt runway.
// Everything here is a pure function of (x, z) so the world is identical on
// every load and the renderer, physics and minimap all agree about the ground.

export const SEA_LEVEL = 0;
export const RUNWAY = { x: 0, z: 0, heading: 0, length: 900, width: 64, height: 14 };
export const LIGHTHOUSE = { x: -2600, z: 3400 };
export const TOWN = { x: 1900, z: 1500, radius: 850 };

// Small hash noise: value noise from integer lattice points, smoothstepped.
function lattice(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz), b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1), d = lattice(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm(x, z) {
  return smoothNoise(x, z) * 0.55
    + smoothNoise(x * 2.13 + 7.3, z * 2.13 + 3.1) * 0.28
    + smoothNoise(x * 4.7 + 13.7, z * 4.7 + 9.2) * 0.17;
}

// Island blobs: centre, radius, peak height. The coast is the sum of these
// raised over a drowned base, which gives bays, headlands and a lagoon.
const ISLANDS = [
  { x: 0, z: 600, r: 3300, h: 210 },      // home island, holds the runway
  { x: -3600, z: 4200, r: 2400, h: 330 }, // lighthouse island, steep
  { x: 3400, z: 3600, r: 2700, h: 260 },  // east ridge
  { x: 1500, z: -4200, r: 3000, h: 190 }, // south pasture island
  { x: -4200, z: -2600, r: 2200, h: 240 },
  { x: 5200, z: -1400, r: 2000, h: 170 },
  { x: -900, z: 7600, r: 2800, h: 300 },  // far north peaks
  { x: 4600, z: 7200, r: 2400, h: 220 },
];

export function groundHeight(x, z) {
  let h = -46; // seabed
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isl.r;
    if (d < 1.35) {
      const fall = Math.max(0, 1 - d * d);
      h += isl.h * fall * fall * (0.72 + 0.55 * fbm(x / 900, z / 900));
    }
  }
  h += (fbm(x / 420, z / 420) - 0.5) * 46;
  // Flatten the airfield plateau and the town shelf so buildings sit level.
  h = blendFlat(h, x, z, RUNWAY.x, RUNWAY.z + 200, 1150, RUNWAY.height);
  h = blendFlat(h, x, z, TOWN.x, TOWN.z, TOWN.radius, 26);
  h = blendFlat(h, x, z, LIGHTHOUSE.x, LIGHTHOUSE.z, 420, 96);
  return h;
}

function blendFlat(h, x, z, cx, cz, radius, target) {
  const dx = x - cx, dz = z - cz;
  const d = Math.sqrt(dx * dx + dz * dz) / radius;
  if (d >= 1) return h;
  const t = d < 0.55 ? 1 : 1 - (d - 0.55) / 0.45;
  const s = t * t * (3 - 2 * t);
  return h + (target - h) * s;
}

// Colour of a terrain facet by height, slope and a whisper of noise so large
// fields break into pasture, scrub and rock instead of one flat fill.
export function groundColour(h, slope, x, z) {
  const n = fbm(x / 260 + 31, z / 260 + 17);
  if (h < 2.5) return mix([238, 214, 160], [214, 186, 128], n);          // sand
  if (h < 60) {
    // Patchwork fields: each 370 m cell picks a crop colour, noise softens it.
    const cell = lattice(Math.floor(x / 370), Math.floor(z / 370));
    const crops = [
      [96, 152, 74], [140, 168, 82], [178, 172, 92],
      [84, 138, 78], [156, 150, 84], [110, 160, 88],
    ];
    const base = crops[Math.floor(cell * crops.length) % crops.length];
    return mix(base, [128, 164, 84], n * 0.45);
  }
  if (h < 130) return mix([74, 128, 70], [112, 140, 74], n);             // scrub hills
  if (h < 215) return mix([104, 112, 84], [138, 124, 96], n);            // high moor
  if (slope > 0.55 || h < 300) return mix([122, 112, 104], [152, 140, 128], n); // rock
  return mix([236, 240, 244], [255, 252, 246], n);                       // snow caps
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Deterministic scatter: trees, town houses and harbour boats. Positions are
// generated once from a seeded walk so every frame draws the same world.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function scatterTrees(count = 900) {
  const rnd = seeded(20261219);
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rnd() - 0.5) * 15000, z = (rnd() - 0.5) * 15000 + 1600;
    const h = groundHeight(x, z);
    if (h < 6 || h > 170) continue;
    if (Math.abs(x - RUNWAY.x) < 190 && Math.abs(z - RUNWAY.z) < 760) continue;
    trees.push({ x, z, h, s: 0.75 + rnd() * 0.9, hue: rnd() });
  }
  return trees;
}

export function scatterTown(count = 130) {
  const rnd = seeded(77031);
  const houses = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * TOWN.radius * 0.92;
    const x = TOWN.x + Math.cos(a) * r, z = TOWN.z + Math.sin(a) * r * 0.8;
    houses.push({
      x, z, h: groundHeight(x, z),
      w: 26 + rnd() * 30, d: 24 + rnd() * 26, tall: 18 + rnd() * 42,
      rot: Math.floor(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.2,
      wall: rnd(), roof: rnd(),
    });
  }
  return houses;
}

export function scatterBoats(count = 26) {
  const rnd = seeded(4451);
  const boats = [];
  let guard = 0;
  while (boats.length < count && guard++ < count * 40) {
    const x = (rnd() - 0.5) * 12000, z = (rnd() - 0.5) * 12000 + 1400;
    if (groundHeight(x, z) > -8) continue;
    boats.push({ x, z, rot: rnd() * Math.PI * 2, sail: rnd() });
  }
  return boats;
}

export function scatterClouds(count = 64) {
  const rnd = seeded(90210);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 22000,
      z: (rnd() - 0.5) * 22000 + 2000,
      y: 620 + rnd() * 520,
      s: 260 + rnd() * 520,
      puffs: 4 + Math.floor(rnd() * 4),
      seed: rnd() * 100,
    });
  }
  return clouds;
}
