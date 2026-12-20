// hud.js — everything the pilot reads: heading compass, speed and altitude
// tapes, artificial horizon, throttle/fuel/hull gauges, the mission card,
// objective marker, minimap, and the title / briefing / debrief screens.
// Brass-and-cream instrument styling to match the aircraft.

const BRASS = '#c9a45c';
const CREAM = '#f6ecd6';
const INK = 'rgba(16,20,30,0.82)';
const EMBER = '#e8703a';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.strokeStyle = 'rgba(201,164,92,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, colour = BRASS, align = 'center') {
  ctx.fillStyle = colour;
  ctx.font = `600 ${size}px Georgia, serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function headingDeg(heading) {
  const d = (heading * 180 / Math.PI) % 360;
  return (d + 360) % 360;
}

export function drawCompass(ctx, W, heading) {
  const w = 430, h = 40, x = W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, h, 20);
  const deg = headingDeg(heading);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 16); ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -70; d <= 70; d += 5) {
    const world = ((Math.round((deg + d) / 5) * 5) % 360 + 360) % 360;
    const offset = ((world - deg + 540) % 360) - 180;
    const px = W / 2 + offset * pxPerDeg;
    if (px < x + 8 || px > x + w - 8) continue;
    const major = world % 45 === 0;
    ctx.strokeStyle = major ? CREAM : 'rgba(246,236,214,0.45)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(px, y + h - 8);
    ctx.lineTo(px, y + h - (major ? 20 : 14));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      label(ctx, names[world], px, y + 13, 14, world === 0 ? EMBER : CREAM);
    }
  }
  ctx.restore();
  // Fixed lubber line and digital heading.
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, y + 2); ctx.lineTo(W / 2 + 7, y + 2); ctx.lineTo(W / 2, y + 12);
  ctx.closePath(); ctx.fill();
  label(ctx, `${String(Math.round(deg)).padStart(3, '0')}°`, W / 2, y + h + 15, 15, CREAM);
}

function tape(ctx, x, y, w, h, value, step, format, title, warn) {
  panel(ctx, x, y, w, h, 10);
  label(ctx, title, x + w / 2, y + 14, 11);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 24, w - 6, h - 52, 6); ctx.clip();
  const pxPerUnit = (h - 60) / (step * 6);
  const base = Math.round(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    const py = y + h / 2 - (v - value) * pxPerUnit;
    if (py < y + 26 || py > y + h - 30) continue;
    ctx.strokeStyle = 'rgba(246,236,214,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, py); ctx.lineTo(x + w - 6, py);
    ctx.stroke();
    label(ctx, format(v), x + w / 2 - 6, py, 13, 'rgba(246,236,214,0.85)');
  }
  ctx.restore();
  // Centre readout box.
  ctx.beginPath();
  ctx.roundRect(x + 5, y + h / 2 - 15, w - 10, 30, 6);
  ctx.fillStyle = warn ? '#7e2a1c' : '#24304a';
  ctx.fill();
  ctx.strokeStyle = warn ? EMBER : BRASS;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  label(ctx, format(Math.round(value)), x + w / 2, y + h / 2 + 1, 17, '#ffffff');
}

export function drawTapes(ctx, W, H, plane) {
  const knots = plane.speed * 1.94;
  const feet = Math.max(0, plane.y * 3.28);
  tape(ctx, 18, H * 0.30, 92, H * 0.40, knots, 20,
    (v) => String(Math.max(0, v)), 'SPEED KT', knots < 62);
  tape(ctx, W - 110, H * 0.30, 92, H * 0.40, feet, 200,
    (v) => String(Math.max(0, v)), 'ALT FT', false);
  // Vertical speed needle under the altitude tape.
  const vy = plane.vy * 196.85;
  label(ctx, `VS ${vy >= 0 ? '+' : ''}${Math.round(vy / 50) * 50}`, W - 64, H * 0.30 + H * 0.40 + 16, 13,
    vy < -700 ? EMBER : CREAM);
  if (knots < 62 && plane.y > 40) {
    label(ctx, 'STALL', 64, H * 0.30 - 20, 17, EMBER);
  }
}

export function drawHorizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchPx = pitch * r * 1.5;
  const sky = ctx.createLinearGradient(0, -r, 0, r);
  sky.addColorStop(0, '#7fb2d9'); sky.addColorStop(1, '#cfe4ef');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6b48';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(246,236,214,0.7)';
  ctx.lineWidth = 1.4;
  for (const d of [-20, -10, 10, 20]) {
    const py = pitchPx + d * r * 0.026;
    const half = d % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath(); ctx.moveTo(-half, py); ctx.lineTo(half, py); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.16, cy); ctx.lineTo(cx, cy + r * 0.14);
  ctx.lineTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

function gauge(ctx, x, y, w, title, frac, colour, text) {
  label(ctx, title, x, y, 11, BRASS, 'left');
  ctx.beginPath();
  ctx.roundRect(x, y + 9, w, 11, 5);
  ctx.fillStyle = 'rgba(246,236,214,0.16)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y + 9, Math.max(6, w * Math.min(1, Math.max(0, frac))), 11, 5);
  ctx.fillStyle = colour;
  ctx.fill();
  label(ctx, text, x + w + 8, y + 15, 12, CREAM, 'left');
}

export function drawGauges(ctx, W, H, state) {
  const w = 470, h = 104, x = W / 2 - w / 2, y = H - h - 14;
  panel(ctx, x, y, w, h, 14);
  drawHorizon(ctx, x + 66, y + 50, 40, state.plane.pitch, state.plane.roll);
  const gx = x + 132, gw = 218;
  gauge(ctx, gx, y + 16, gw, 'THROTTLE', state.throttle, EMBER,
    `${Math.round(state.throttle * 100)}%`);
  gauge(ctx, gx, y + 44, gw, 'FUEL', state.fuel / 100,
    state.fuel < 22 ? '#e8483a' : '#d9a84e', `${Math.round(state.fuel)}`);
  gauge(ctx, gx, y + 72, gw, 'HULL', state.hull / 100,
    state.hull < 35 ? '#e8483a' : '#7fc46a', `${Math.round(state.hull)}`);
  // Score and clock on the right of the panel.
  label(ctx, 'SCORE', x + w - 52, y + 22, 11);
  label(ctx, String(state.score), x + w - 52, y + 44, 24, '#ffffff');
  const t = Math.max(0, Math.floor(state.elapsed));
  label(ctx, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`,
    x + w - 52, y + 74, 16, CREAM);
}

export function drawMissionCard(ctx, state) {
  const w = 330, x = 18, y = 14;
  panel(ctx, x, y, w, 86, 12);
  label(ctx, state.missionTitle, x + 16, y + 20, 15, '#ffd98a', 'left');
  ctx.fillStyle = CREAM;
  ctx.font = '14px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  wrapText(ctx, state.missionText, x + 16, y + 44, w - 32, 19);
  // Progress pips.
  for (let i = 0; i < state.progressTotal; i++) {
    ctx.fillStyle = i < state.progressDone ? '#7fc46a' : 'rgba(246,236,214,0.3)';
    ctx.beginPath();
    ctx.arc(x + 22 + i * 20, y + 74, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, ly);
      line = word; ly += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, ly);
}

// Objective marker: a diamond clamped to the screen edge with distance, so
// the pilot always knows where the next ring / drop / runway lies.
export function drawObjectiveMarker(ctx, W, H, p, dist, text) {
  let mx = p.x, my = p.y;
  const margin = 70;
  const off = p.behind || mx < margin || mx > W - margin || my < margin || my > H - 150;
  if (p.behind) { mx = W - mx; my = H - 170; }
  mx = Math.max(margin, Math.min(W - margin, mx));
  my = Math.max(margin + 30, Math.min(H - 170, my));
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#ffc440';
  ctx.lineWidth = 3;
  ctx.strokeRect(-11, -11, 22, 22);
  ctx.fillStyle = 'rgba(255,196,64,0.25)';
  ctx.fillRect(-11, -11, 22, 22);
  ctx.restore();
  if (off) {
    const ang = Math.atan2(p.behind ? 1 : p.y - my, p.behind ? (W / 2 - mx) : p.x - mx);
    ctx.fillStyle = '#ffc440';
    ctx.save();
    ctx.translate(mx + Math.cos(ang) * 30, my + Math.sin(ang) * 30);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(10, 0); ctx.lineTo(-6, -6); ctx.lineTo(-6, 6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  label(ctx, `${text}  ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`}`,
    mx, my + 30, 14, '#ffe2a0');
}

export function drawMinimap(ctx, W, H, state, world) {
  const r = 86, cx = W - r - 22, cy = r + 24;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(24,54,78,0.88)';
  ctx.fill();
  ctx.clip();
  const scale = r / 6200;
  const toMap = (x, z) => [cx + (x - state.plane.x) * scale, cy - (z - state.plane.z) * scale];
  // Coast blobs as soft discs, runway as a strip, town as a dot cluster.
  ctx.fillStyle = 'rgba(110,160,96,0.9)';
  for (const isl of world.islands) {
    const [mx, my] = toMap(isl.x, isl.z);
    ctx.beginPath(); ctx.arc(mx, my, isl.r * scale * 0.82, 0, Math.PI * 2); ctx.fill();
  }
  const [rx, ry] = toMap(world.runway.x, world.runway.z);
  ctx.strokeStyle = '#f6ecd6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rx, ry + world.runway.length / 2 * scale);
  ctx.lineTo(rx, ry - world.runway.length / 2 * scale);
  ctx.stroke();
  const [tx, ty] = toMap(world.town.x, world.town.z);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(tx, ty, 5, 0, Math.PI * 2); ctx.fill();
  if (state.objective) {
    const [ox, oy] = toMap(state.objective.x, state.objective.z);
    ctx.strokeStyle = '#ffc440';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(ox, oy, 8, 0, Math.PI * 2); ctx.stroke();
  }
  // Own ship: a little ember dart pointing along heading.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = EMBER;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  label(ctx, 'N', cx, cy - r + 12, 12, EMBER);
}

export function drawBanner(ctx, W, H, text, sub, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = Math.min(680, W - 120);
  panel(ctx, W / 2 - w / 2, H * 0.20, w, sub ? 96 : 64, 14);
  label(ctx, text, W / 2, H * 0.20 + 34, 30, '#ffd98a');
  if (sub) label(ctx, sub, W / 2, H * 0.20 + 68, 16, CREAM);
  ctx.restore();
}

export function drawTitleScreen(ctx, W, H, state) {
  // Dim the live scene behind (the game renders a slow orbit for the title).
  ctx.fillStyle = 'rgba(10,14,24,0.38)';
  ctx.fillRect(0, 0, W, H);
  label(ctx, 'EMBER COAST', W / 2, H * 0.16, 64, '#ffd98a');
  label(ctx, 'C O U R I E R', W / 2, H * 0.16 + 52, 30, CREAM);
  label(ctx, 'One little aeroplane, three sorties, and the whole coast to cross.',
    W / 2, H * 0.16 + 92, 17, 'rgba(246,236,214,0.9)');
  const w = 620, x = W / 2 - w / 2, y = H * 0.40;
  panel(ctx, x, y, w, 252, 16);
  const rows = [
    ['1 · RING RUN', 'Thread the eight gold rings over the bay and ridge.'],
    ['2 · PARCEL DROP', 'Sling the mail crate into the red circle by the lighthouse.'],
    ['3 · HOME TO ROOST', 'Bring her back and land gently on the home strip.'],
  ];
  rows.forEach(([head, body], i) => {
    label(ctx, head, x + 34, y + 38 + i * 46, 16, '#ffc440', 'left');
    label(ctx, body, x + 34, y + 60 + i * 46, 14.5, CREAM, 'left');
  });
  label(ctx, 'Mouse or arrow keys steer · W/S throttle · A/D rudder',
    W / 2, y + 196, 14, 'rgba(246,236,214,0.85)');
  label(ctx, 'Space drops the crate · F flaps · C camera · P pause · M mute',
    W / 2, y + 220, 14, 'rgba(246,236,214,0.85)');
  const pulse = 0.75 + 0.25 * Math.sin(state.time * 3.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, 'Press ENTER or click to take off', W / 2, y + 292, 22, '#ffffff');
  ctx.restore();
  if (state.best > 0) {
    label(ctx, `Best score so far: ${state.best}`, W / 2, y + 326, 15, BRASS);
  }
}

export function drawEndScreen(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(10,14,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  const won = state.phase === 'won';
  label(ctx, won ? 'DELIVERED!' : 'DOWN IN THE DRINK', W / 2, H * 0.24, 52,
    won ? '#ffd98a' : EMBER);
  label(ctx, state.endReason, W / 2, H * 0.24 + 48, 18, CREAM);
  const w = 440, x = W / 2 - w / 2, y = H * 0.40;
  panel(ctx, x, y, w, 190, 16);
  const lines = [
    ['Rings threaded', `${state.ringsDone} / ${state.ringsTotal}`],
    ['Parcel', state.parcelText],
    ['Landing', state.landingText],
    ['Hull remaining', `${Math.round(state.hull)}%`],
    ['Flight time', `${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`],
  ];
  lines.forEach(([k, v], i) => {
    label(ctx, k, x + 36, y + 32 + i * 30, 15, BRASS, 'left');
    label(ctx, v, x + w - 36, y + 32 + i * 30, 15, CREAM, 'right');
  });
  label(ctx, `SCORE  ${state.score}`, W / 2, y + 226, 30, '#ffffff');
  if (state.score >= state.best && state.score > 0) {
    label(ctx, 'A new best for the Ember Coast run!', W / 2, y + 262, 16, '#ffc440');
  }
  label(ctx, 'Press ENTER to fly again', W / 2, y + 300, 19, CREAM);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(10,14,24,0.5)';
  ctx.fillRect(0, 0, W, H);
  label(ctx, 'PAUSED', W / 2, H * 0.42, 44, '#ffd98a');
  label(ctx, 'P or Esc to resume · R to restart the sortie', W / 2, H * 0.42 + 44, 16, CREAM);
}
