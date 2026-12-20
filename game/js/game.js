// game.js — Ember Coast Courier: flight model, three sorties (ring run,
// parcel drop, landing), input, particles and the frame loop. Rendering
// lives in render3d.js / aircraft.js / hud.js; the world in terrain.js.

import { Renderer } from './render3d.js';
import { drawAircraft, drawFallingCrate } from './aircraft.js';
import {
  drawCompass, drawTapes, drawGauges, drawMissionCard, drawObjectiveMarker,
  drawMinimap, drawBanner, drawTitleScreen, drawEndScreen, drawPause,
} from './hud.js';
import { SoundBank } from './audio.js';
import { groundHeight, RUNWAY, TOWN, LIGHTHOUSE } from './terrain.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const renderer = new Renderer(canvas);
const sound = new SoundBank();

const ISLANDS_FOR_MAP = [
  { x: 0, z: 600, r: 3300 }, { x: -3600, z: 4200, r: 2400 },
  { x: 3400, z: 3600, r: 2700 }, { x: 1500, z: -4200, r: 3000 },
  { x: -4200, z: -2600, r: 2200 }, { x: 5200, z: -1400, r: 2000 },
  { x: -900, z: 7600, r: 2800 }, { x: 4600, z: 7200, r: 2400 },
];

// The ring course: out over the bay, around the east ridge, back across the
// lagoon — a tour of the whole coast before the parcel run to the lighthouse.
const RING_COURSE = [
  { x: 0, y: 300, z: 1700 },
  { x: 950, y: 390, z: 2850 },
  { x: 2250, y: 470, z: 2300 },
  { x: 2750, y: 420, z: 750 },
  { x: 1650, y: 340, z: -650 },
  { x: 50, y: 400, z: -1850 },
  { x: -1550, y: 480, z: -950 },
  { x: -2350, y: 430, z: 950 },
];
const DROP_TARGET = { x: LIGHTHOUSE.x + 520, z: LIGHTHOUSE.z - 380, r: 185 };

function makeRings() {
  let prev = { x: 0, z: -300 };
  return RING_COURSE.map((p) => {
    const heading = Math.atan2(p.x - prev.x, p.z - prev.z);
    prev = p;
    return { ...p, r: 88, heading, prevSide: null };
  });
}

const state = {
  phase: 'title', // title | flying | won | crashed
  paused: false,
  sortie: 1,
  time: 0,
  elapsed: 0,
  plane: null,
  throttle: 0,
  fuel: 100,
  hull: 100,
  score: 0,
  best: Number(localStorage.getItem('ember-coast-best') || 0),
  rings: makeRings(),
  ringIndex: 0,
  ringsDone: 0,
  dropTarget: null,
  crate: null, // {x,y,z,vx,vy,vz,landed}
  crateSlung: false,
  parcelText: 'still aboard',
  landingText: 'not yet',
  endReason: '',
  banner: null, // {text, sub, until}
  particles: [],
  shake: 0,
  flaps: false,
  camera: 'chase',
  objective: null,
  missionTitle: '',
  missionText: '',
  progressDone: 0,
  progressTotal: 8,
  rollInput: 0,
  yawInput: 0,
  shot: new URLSearchParams(location.search).get('shot'),
};

function freshPlane() {
  return {
    x: RUNWAY.x, y: RUNWAY.height + 5, z: RUNWAY.z - 330,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, vy: 0, onGround: true,
  };
}
state.plane = freshPlane();

function resetRun() {
  state.phase = 'flying';
  state.paused = false;
  state.sortie = 1;
  state.elapsed = 0;
  state.plane = freshPlane();
  state.throttle = 0;
  state.fuel = 100;
  state.hull = 100;
  state.score = 0;
  state.rings = makeRings();
  state.ringIndex = 0;
  state.ringsDone = 0;
  state.dropTarget = null;
  state.crate = null;
  state.crateSlung = false;
  state.parcelText = 'still aboard';
  state.landingText = 'not yet';
  state.particles = [];
  state.flaps = false;
  showBanner('SORTIE 1 · RING RUN', 'Throttle up with W, lift off, and thread the gold rings.');
  updateMissionCard();
}

function showBanner(text, sub, seconds = 3.6) {
  state.banner = { text, sub, until: state.time + seconds };
}

function updateMissionCard() {
  if (state.sortie === 1) {
    state.missionTitle = 'SORTIE 1 · RING RUN';
    state.missionText = `Thread ring ${Math.min(state.ringIndex + 1, 8)} of 8 over the Ember Coast.`;
    state.progressDone = state.ringsDone;
    state.progressTotal = 8;
    const ring = state.rings[state.ringIndex];
    state.objective = ring ? { x: ring.x, y: ring.y, z: ring.z, label: 'RING' } : null;
  } else if (state.sortie === 2) {
    state.missionTitle = 'SORTIE 2 · PARCEL DROP';
    state.missionText = state.crate
      ? 'Parcel away — watch her drift into the circle.'
      : 'Carry the mail to the lighthouse point. Space drops the crate.';
    state.progressDone = state.crate ? 1 : 0;
    state.progressTotal = 2;
    state.objective = { x: DROP_TARGET.x, y: groundHeight(DROP_TARGET.x, DROP_TARGET.z), z: DROP_TARGET.z, label: 'DROP' };
  } else {
    state.missionTitle = 'SORTIE 3 · HOME TO ROOST';
    state.missionText = 'Line up on the home strip, flaps down (F), and land her gently.';
    state.progressDone = 0;
    state.progressTotal = 1;
    state.objective = { x: RUNWAY.x, y: RUNWAY.height, z: RUNWAY.z - 200, label: 'RUNWAY' };
  }
}

// ---------- input ----------
const keys = new Set();
const mouse = { x: 0, y: 0, active: false };
addEventListener('keydown', (e) => {
  sound.unlock();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter') {
    if (state.phase === 'title' || state.phase === 'won' || state.phase === 'crashed') resetRun();
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state.phase === 'flying') state.paused = !state.paused;
  }
  if (e.code === 'KeyR' && state.phase === 'flying') resetRun();
  if (e.code === 'KeyM') sound.toggleMute();
  if (e.code === 'KeyF' && state.phase === 'flying') {
    state.flaps = !state.flaps;
    showBanner(state.flaps ? 'FLAPS DOWN' : 'FLAPS UP',
      state.flaps ? 'More lift, more drag — good for landing.' : 'Clean wing, full speed.', 1.6);
  }
  if (e.code === 'KeyC') state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'Space') dropCrate();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
});
canvas.addEventListener('pointerdown', () => {
  sound.unlock();
  if (state.phase === 'title' || state.phase === 'won' || state.phase === 'crashed') resetRun();
});
addEventListener('resize', fitCanvas);
function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H) * 0.995;
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
fitCanvas();

function dropCrate() {
  if (state.phase !== 'flying' || state.sortie !== 2 || !state.crateSlung) return;
  const p = state.plane;
  state.crateSlung = false;
  state.crate = {
    x: p.x, y: p.y - 8, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.92,
    vy: p.vy - 2,
    vz: Math.cos(p.heading) * p.speed * 0.92,
    landed: false,
  };
  sound.parcelDrop();
  showBanner('PARCEL AWAY', 'The little chute will slow her fall.', 2.2);
  updateMissionCard();
}

// ---------- flight model ----------
function stepFlight(dt) {
  const p = state.plane;
  // Throttle: W/S or Shift/Ctrl, eased so the engine spools.
  if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) {
    state.throttle = Math.min(1, state.throttle + dt * 0.55);
  }
  if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) {
    state.throttle = Math.max(0, state.throttle - dt * 0.7);
  }
  const engine = state.fuel > 0 ? state.throttle : 0;
  state.fuel = Math.max(0, state.fuel - engine * dt * 0.34);

  // Steering: mouse position is the stick; arrows/A,D override while held.
  let rollTarget = mouse.active ? mouse.x * 0.95 : 0;
  let pitchTarget = mouse.active ? -mouse.y * 0.42 : 0;
  if (keys.has('ArrowLeft')) rollTarget = -0.9;
  if (keys.has('ArrowRight')) rollTarget = 0.9;
  if (keys.has('ArrowUp')) pitchTarget = 0.38;
  if (keys.has('ArrowDown')) pitchTarget = -0.38;
  state.rollInput = rollTarget;
  state.yawInput = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);

  const authority = Math.min(1, p.speed / 34);
  if (!p.onGround) {
    p.roll += (rollTarget - p.roll) * Math.min(1, dt * 3.2);
    p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * 2.4);
    p.pitch = Math.max(-0.62, Math.min(0.58, p.pitch));
    // Banked turn plus a touch of rudder; turn rate fades at low speed.
    p.heading += (Math.sin(p.roll) * 0.62 * authority + state.yawInput * 0.16) * dt
      * (46 / Math.max(p.speed, 26));
  } else {
    p.roll *= 0.8;
    p.heading += state.yawInput * dt * 0.12 * Math.min(1, p.speed / 18);
    // Rotate for takeoff once the wing is flying.
    p.pitch = p.speed > 30 ? Math.max(0, pitchTarget) * authority : 0;
  }

  // Speed: thrust against drag, gravity along the flight path, flap drag.
  const dragK = state.flaps ? 0.0031 : 0.0022;
  const accel = engine * 15.5 - dragK * p.speed * p.speed
    - Math.sin(p.pitch) * 9.4 - (p.onGround ? 1.1 : 0);
  p.speed = Math.max(0, p.speed + accel * dt);
  if (p.speed > 104) { // overspeed shudder
    state.shake = Math.min(6, (p.speed - 104) * 0.35);
    state.hull = Math.max(0, state.hull - dt * 1.6);
  } else if (!p.onGround) state.shake = Math.max(0, state.shake - dt * 14);

  const stallSpeed = state.flaps ? 21 : 27;
  const stalled = !p.onGround && p.speed < stallSpeed;
  const liftSink = stalled ? -(stallSpeed - p.speed) * 0.85 : 0;
  p.vy = Math.sin(p.pitch) * p.speed + liftSink;
  if (stalled) p.pitch = Math.max(-0.5, p.pitch - dt * 0.55); // nose drops

  const horiz = Math.cos(p.pitch) * p.speed;
  p.x += Math.sin(p.heading) * horiz * dt;
  p.z += Math.cos(p.heading) * horiz * dt;
  p.y += p.vy * dt;

  // Keep the courier over her coast; a gentle nudge turns her home.
  const range = Math.hypot(p.x, p.z - 1200);
  if (range > 9800) {
    const home = Math.atan2(-p.x, 1200 - p.z);
    let diff = home - p.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.heading += diff * dt * 0.35;
    if (!state.banner || state.banner.until < state.time) {
      showBanner('EDGE OF THE CHART', 'Turn back toward the Ember Coast.', 2.4);
    }
  }
  if (p.y > 1500) { p.y = 1500; p.pitch = Math.min(p.pitch, 0); }

  handleGround(dt, stalled);
  sound.update(engine, p.speed, stalled, state.time);
  state.stalled = stalled;
}

function handleGround(dt, stalled) {
  const p = state.plane;
  const ground = groundHeight(p.x, p.z);
  const gearY = Math.max(ground, 0) + 5;
  if (p.onGround && p.speed > 30 && p.pitch > 0.03 && p.vy > 0.5) {
    p.onGround = false;
    p.y = gearY + 2;
    showBanner('AIRBORNE', 'Ring one is over the bay — climb and settle her.', 2.4);
    return;
  }
  if (p.y > gearY + 0.5) {
    if (p.onGround && p.speed > 30 && p.pitch > 0.03) {
      p.onGround = false;
      showBanner('AIRBORNE', 'Gear up in spirit — ring one is over the bay.', 2.4);
    }
    return;
  }
  const onRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.width / 2 + 6
    && Math.abs(p.z - RUNWAY.z) < RUNWAY.length / 2;
  const gentle = p.vy > -6.5 && Math.abs(p.roll) < 0.42;
  if (ground < 1.5) { // water
    crash('She ditched in the bay. The mail is soggy, the pilot is fine.');
    splash(p.x, p.z);
    return;
  }
  if (!p.onGround) {
    if (state.sortie === 3 && onRunway && gentle && p.speed < 52) {
      landSuccessfully();
      return;
    }
    if (state.sortie === 3 && gentle && p.speed < 40) {
      state.landingText = 'rough, in a field';
      finishRun(true, 'Down in a pasture, short of the strip — but down in one piece.');
      return;
    }
    if (gentle && p.speed >= 30) {
      // A bounce: scrape, lose hull, stagger back into the air.
      state.hull -= 13;
      state.shake = 7;
      sound.thud(true);
      dust(p.x, gearY, p.z);
      p.y = gearY + 7;
      p.pitch = Math.max(p.pitch, 0.1);
      p.speed *= 0.86;
      showBanner('BOUNCED!', 'That arrival cost some hull. Climb away and settle her.', 2.6);
      if (state.hull <= 0) crash('One bounce too many — the undercarriage gave up.');
      return;
    }
    crash(p.vy <= -6.5
      ? 'She came down far too hard and folded a wing.'
      : 'A wingtip caught the ground and she cartwheeled.');
    dust(p.x, gearY, p.z);
    return;
  }
  // Rolling on the ground.
  p.y = gearY;
  p.vy = 0;
  if (!onRunway && ground > 2) p.speed = Math.max(0, p.speed - dt * 7);
  if (p.speed < 0.4 && state.throttle < 0.05 && state.elapsed > 4 && state.sortie === 3) {
    landSuccessfully();
  }
  void stalled;
}

function landSuccessfully() {
  const p = state.plane;
  const smoothness = Math.max(0, 1 - Math.abs(p.vy) / 7);
  const centre = Math.max(0, 1 - Math.abs(p.x - RUNWAY.x) / (RUNWAY.width / 2));
  const bonus = Math.round(300 + smoothness * 350 + centre * 250);
  state.score += bonus;
  state.landingText = smoothness > 0.75 ? 'greased it on' : 'firm but fair';
  p.onGround = true;
  p.y = RUNWAY.height + 5;
  p.pitch = 0;
  p.roll = 0;
  finishRun(true, `Touchdown on the home strip (+${bonus}). The coast mail is delivered.`);
}

function finishRun(won, reason) {
  state.phase = won ? 'won' : 'crashed';
  state.endReason = reason;
  state.score += Math.round(state.hull) * 2 + Math.round(state.fuel);
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem('ember-coast-best', String(state.best));
  }
  sound.silence();
  if (won) sound.fanfare(); else sound.crash();
}

function crash(reason) {
  if (state.phase !== 'flying') return;
  state.landingText = 'did not arrive';
  state.shake = 10;
  finishRun(false, reason);
}

// ---------- sorties ----------
function stepSorties(dt) {
  const p = state.plane;
  if (state.sortie === 1) {
    const ring = state.rings[state.ringIndex];
    if (ring && !p.onGround) {
      const dirX = Math.sin(ring.heading), dirZ = Math.cos(ring.heading);
      const side = (p.x - ring.x) * dirX + (p.z - ring.z) * dirZ;
      if (ring.prevSide !== null && ring.prevSide < 0 && side >= 0) {
        const radial = Math.hypot(
          (p.x - ring.x) * dirZ - (p.z - ring.z) * dirX, p.y - ring.y,
        );
        if (radial < ring.r) {
          const accuracy = 1 - radial / ring.r;
          const points = Math.round(120 + accuracy * 180);
          state.score += points;
          state.ringsDone++;
          state.ringIndex++;
          sound.ringChime(state.ringsDone - 1);
          burst(p.x, p.y, p.z, '#ffc440');
          if (state.ringIndex >= state.rings.length) {
            state.sortie = 2;
            state.crateSlung = true;
            state.dropTarget = DROP_TARGET;
            showBanner('SORTIE 2 · PARCEL DROP',
              'The crate is slung. Make for the lighthouse point, north-west.', 4.2);
          } else {
            showBanner(`RING ${state.ringsDone} OF 8  +${points}`,
              accuracy > 0.72 ? 'Dead centre — beautiful flying.' : 'Through! On to the next.', 2.2);
          }
          updateMissionCard();
        } else if (radial < ring.r * 2.6) {
          showBanner('MISSED THE RING', 'Circle back and thread it cleanly.', 2.4);
          ring.prevSide = null;
        }
      }
      ring.prevSide = side;
    }
  } else if (state.sortie === 2 && state.crate && !state.crate.landed) {
    const c = state.crate;
    // Parachute: strong vertical drag, drift with a light sea breeze.
    c.vy += (-9.8 - c.vy * 0.85) * dt;
    c.vx += (4.5 - c.vx) * dt * 0.35;
    c.vz += (2.0 - c.vz) * dt * 0.35;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;
    const ground = Math.max(groundHeight(c.x, c.z), 0);
    if (c.y <= ground + 3) {
      c.y = ground + 3;
      c.landed = true;
      const dist = Math.hypot(c.x - DROP_TARGET.x, c.z - DROP_TARGET.z);
      if (dist < DROP_TARGET.r) {
        const points = Math.round(500 * (1 - dist / DROP_TARGET.r) + 250);
        state.score += points;
        state.parcelText = dist < 60 ? 'bullseye!' : 'in the circle';
        sound.parcelLanded(true);
        burst(c.x, c.y + 8, c.z, '#7fc46a');
        showBanner(`PARCEL DELIVERED  +${points}`, 'Now bring her home to the strip.', 3.6);
      } else {
        state.parcelText = ground <= 1 ? 'in the sea' : 'missed the circle';
        sound.parcelLanded(false);
        showBanner('PARCEL ASTRAY', 'The lighthouse keeper will row out for it. Head home.', 3.6);
      }
      state.sortie = 3;
      state.dropTarget = null;
      updateMissionCard();
    }
  }
  if (state.fuel <= 0 && state.phase === 'flying'
    && (!state.banner || state.banner.until < state.time)) {
    showBanner('TANKS DRY', 'Glide her home — pitch for speed, flaps for the flare.', 3);
  }
}

// ---------- particles ----------
function burst(x, y, z, colour) {
  for (let i = 0; i < 42; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
    const sp = 14 + Math.random() * 30;
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp, vz: Math.sin(a) * Math.cos(b) * sp,
      life: 0, maxLife: 0.9 + Math.random() * 0.7, colour, size: 2.6, gravity: -6,
    });
  }
}
function dust(x, y, z) {
  for (let i = 0; i < 30; i++) {
    state.particles.push({
      x: x + (Math.random() - 0.5) * 30, y, z: z + (Math.random() - 0.5) * 30,
      vx: (Math.random() - 0.5) * 22, vy: 6 + Math.random() * 14, vz: (Math.random() - 0.5) * 22,
      life: 0, maxLife: 1.1 + Math.random(), colour: 'rgba(196,172,132,0.8)', size: 5, gravity: -3,
    });
  }
}
function splash(x, z) {
  for (let i = 0; i < 46; i++) {
    state.particles.push({
      x, y: 2, z,
      vx: (Math.random() - 0.5) * 34, vy: 16 + Math.random() * 30, vz: (Math.random() - 0.5) * 34,
      life: 0, maxLife: 1.2, colour: 'rgba(220,240,250,0.9)', size: 3.4, gravity: -26,
    });
  }
}
function stepParticles(dt) {
  for (const pt of state.particles) {
    pt.life += dt;
    pt.vy += pt.gravity * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
  }
  state.particles = state.particles.filter((pt) => pt.life < pt.maxLife);
}
function drawParticles() {
  for (const pt of state.particles) {
    const p = renderer.project(pt.x, pt.y, pt.z);
    if (p.behind) continue;
    const a = 1 - pt.life / pt.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, pt.size * 240 / Math.max(p.dist, 1)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Exhaust puffs while the engine works hard.
let exhaustTimer = 0;
function stepExhaust(dt) {
  exhaustTimer -= dt;
  if (exhaustTimer > 0 || state.plane.onGround && state.throttle < 0.2) return;
  exhaustTimer = 0.05;
  const p = state.plane;
  state.particles.push({
    x: p.x - Math.sin(p.heading) * 14, y: p.y - 2, z: p.z - Math.cos(p.heading) * 14,
    vx: -Math.sin(p.heading) * 9, vy: -1.5, vz: -Math.cos(p.heading) * 9,
    life: 0, maxLife: 0.8, colour: 'rgba(240,238,232,0.55)', size: 3.2, gravity: 2,
  });
}

// ---------- screenshot scenes ----------
// ?shot=1..4 parks the game in a representative moment (real renders of the
// game's own code, used for the entry screenshots).
function setupShot(n) {
  state.phase = 'flying';
  state.time = 12.35;
  state.elapsed = 96;
  state.throttle = 0.72;
  state.fuel = 78;
  state.hull = 96;
  state.score = 1240;
  if (n === '1') {
    state.sortie = 1;
    state.ringIndex = 1;
    state.ringsDone = 1;
    state.plane = { x: 620, y: 384, z: 2320, heading: 0.55, pitch: 0.03, roll: -0.2, speed: 58, vy: 2, onGround: false };
  } else if (n === '2') {
    state.sortie = 3;
    state.ringIndex = 8;
    state.ringsDone = 8;
    state.flaps = true;
    state.throttle = 0.34;
    state.parcelText = 'in the circle';
    state.plane = { x: 74, y: 104, z: -1010, heading: -0.07, pitch: -0.055, roll: 0.08, speed: 34, vy: -2, onGround: false };
  } else if (n === '3') {
    state.sortie = 2;
    state.ringIndex = 8;
    state.ringsDone = 8;
    state.crateSlung = true;
    state.dropTarget = DROP_TARGET;
    state.plane = { x: -1620, y: 540, z: 2380, heading: -0.74, pitch: 0.01, roll: 0.3, speed: 55, vy: 0, onGround: false };
  } else {
    state.phase = 'title';
    state.plane = { x: 900, y: 430, z: 500, heading: 2.5, pitch: 0.02, roll: 0.34, speed: 52, vy: 0, onGround: false };
  }
  updateMissionCard();
}
if (state.shot) setupShot(state.shot);
else updateMissionCard();

// ---------- frame ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.shot) dt = 0.0001; // parked scene; only the prop and lights move
  state.time += state.shot ? 0.016 : dt;

  if (state.phase === 'title' && !state.shot) {
    // Slow orbit over the home island behind the title card.
    const t = state.time * 0.045;
    state.plane = {
      x: Math.sin(t) * 1500, y: 430 + Math.sin(state.time * 0.3) * 26,
      z: 900 + Math.cos(t) * 1500,
      heading: t + Math.PI / 2, pitch: 0.02, roll: 0.3,
      speed: 52, vy: 0, onGround: false,
    };
    state.throttle = 0.62;
  } else if (state.phase === 'flying' && !state.paused && !state.shot) {
    state.elapsed += dt;
    stepFlight(dt);
    stepSorties(dt);
    stepExhaust(dt);
  }
  stepParticles(state.shot ? 0 : dt);
  draw();
}

function draw() {
  const p = state.plane;
  renderer.drawWorld({
    plane: p,
    time: state.time,
    rings: state.sortie === 1 || state.shot === '1' ? state.rings : state.rings,
    ringIndex: state.ringIndex,
    dropTarget: state.dropTarget,
    shake: state.shake,
  });
  drawParticles();
  if (state.crate && !state.crate.landed) {
    const c = state.crate;
    const proj = renderer.project(c.x, c.y, c.z);
    drawFallingCrate(ctx, proj, 2600 / Math.max(proj.dist, 1), Math.sin(state.time * 2.2));
  }
  if (state.camera === 'chase' || state.phase === 'title') {
    drawAircraft(ctx, W, H, p, state.time, {
      throttle: state.throttle,
      crate: state.crateSlung,
      rollInput: state.rollInput,
      yawInput: state.yawInput,
      smoke: state.hull < 45 ? (45 - state.hull) / 45 : 0,
    });
  } else {
    drawCockpitFrame();
  }

  if (state.phase === 'title') {
    drawTitleScreen(ctx, W, H, state);
    return;
  }
  drawCompass(ctx, W, p.heading);
  drawTapes(ctx, W, H, p);
  drawGauges(ctx, W, H, state);
  drawMissionCard(ctx, state);
  drawMinimap(ctx, W, H, state, { islands: ISLANDS_FOR_MAP, runway: RUNWAY, town: TOWN });
  if (state.objective && state.phase === 'flying') {
    const o = state.objective;
    const proj = renderer.project(o.x, o.y, o.z);
    const dist = Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z);
    if (dist > 130) drawObjectiveMarker(ctx, W, H, proj, dist, o.label);
  }
  if (state.flaps) {
    ctx.fillStyle = '#ffc440';
    ctx.font = '600 14px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('FLAPS', 22, H - 24);
  }
  if (state.banner && state.time < state.banner.until && state.phase === 'flying') {
    const remain = state.banner.until - state.time;
    drawBanner(ctx, W, H, state.banner.text, state.banner.sub, Math.min(1, remain));
  }
  if (state.paused) drawPause(ctx, W, H);
  if (state.phase === 'won' || state.phase === 'crashed') {
    drawEndScreen(ctx, W, H, {
      ...state,
      ringsTotal: state.rings.length,
    });
  }
}

// Cockpit view: a glareshield, pillars and a lit instrument strip over the
// same world, for pilots who prefer to sit inside.
function drawCockpitFrame() {
  ctx.fillStyle = '#232733';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H * 0.80);
  ctx.quadraticCurveTo(W * 0.5, H * 0.70, W, H * 0.80);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(201,164,92,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#1b1f29';
  for (const side of [0, 1]) {
    ctx.beginPath();
    ctx.moveTo(side ? W : 0, 0);
    ctx.lineTo(side ? W - 54 : 54, 0);
    ctx.lineTo(side ? W - 130 : 130, H * 0.82);
    ctx.lineTo(side ? W : 0, H * 0.86);
    ctx.closePath();
    ctx.fill();
  }
  // Three lit dials on the glareshield.
  const dials = [
    ['RPM', state.throttle],
    ['FUEL', state.fuel / 100],
    ['HULL', state.hull / 100],
  ];
  dials.forEach(([name, frac], i) => {
    const cx = W / 2 + (i - 1) * 150, cy = H * 0.865, r = 42;
    ctx.fillStyle = '#12151f';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a45c';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (let t = 0; t <= 10; t++) {
      const a = Math.PI * 0.75 + t / 10 * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(246,236,214,0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
      ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + Math.min(1, Math.max(0, frac)) * Math.PI * 1.5;
    ctx.strokeStyle = '#e8703a';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
    ctx.stroke();
    ctx.fillStyle = '#f6ecd6';
    ctx.font = '600 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(name, cx, cy + r - 12);
  });
}

requestAnimationFrame(frame);
