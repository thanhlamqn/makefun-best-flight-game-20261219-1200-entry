// aircraft.js — the courier plane itself, drawn from the chase camera: a
// cream-and-ember high-wing monoplane with a spinning prop blur, lit canopy,
// control surfaces that move with the pilot's inputs, nav lights, a cargo
// crate slung underneath on the drop sortie, and exhaust puffs.

export function drawAircraft(ctx, W, H, plane, time, opts = {}) {
  const cx = W / 2;
  const cy = H * 0.60 - plane.pitch * H * 0.16;
  const s = (H / 720) * 0.66; // design scale, chase-camera distance
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.86);
  ctx.scale(s, s);

  const cream = '#f3e6cf';
  const creamShade = '#d9c6a4';
  const ember = '#d9552c';
  const emberDark = '#a83c1e';
  const ink = '#2b2f38';

  // Soft shadow-side under the wings first, so the airframe sits in the light.
  ctx.fillStyle = 'rgba(30,40,60,0.20)';
  ctx.beginPath();
  ctx.ellipse(0, 66, 252, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main wing: one long high wing with dihedral, ember tips, ailerons that
  // deflect opposite each other with roll input.
  const aileron = (opts.rollInput || 0) * 9;
  wingHalf(ctx, -1, cream, creamShade, ember, aileron);
  wingHalf(ctx, 1, cream, creamShade, ember, -aileron);
  // Wing struts down to the fuselage.
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 118, -34);
    ctx.lineTo(side * 26, 34);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 168, -30);
    ctx.lineTo(side * 26, 34);
    ctx.stroke();
  }

  // Tailplane and fin, behind the fuselage from this angle: drawn low and
  // wide so the silhouette reads "aeroplane" at a glance.
  ctx.fillStyle = creamShade;
  ctx.beginPath();
  ctx.moveTo(-118, 58); ctx.lineTo(-30, 44); ctx.lineTo(30, 44); ctx.lineTo(118, 58);
  ctx.lineTo(104, 74); ctx.lineTo(-104, 74);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = ember;
  ctx.beginPath();
  ctx.moveTo(-118, 58); ctx.lineTo(-92, 55); ctx.lineTo(-88, 72); ctx.lineTo(-104, 74);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, 58); ctx.lineTo(92, 55); ctx.lineTo(88, 72); ctx.lineTo(104, 74);
  ctx.closePath(); ctx.fill();
  // Fin rising above the tail with the courier's sun-roundel.
  ctx.fillStyle = ember;
  ctx.beginPath();
  ctx.moveTo(-7, 52); ctx.lineTo(-4, -6); ctx.quadraticCurveTo(0, -16, 7, -8);
  ctx.lineTo(10, 52);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(1.5, 22, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = emberDark;
  ctx.beginPath(); ctx.arc(1.5, 22, 4.2, 0, Math.PI * 2); ctx.fill();
  // Rudder deflection with yaw input.
  const rudder = (opts.yawInput || 0) * 7;
  ctx.fillStyle = emberDark;
  ctx.beginPath();
  ctx.moveTo(8, 6); ctx.lineTo(15 + rudder, 14); ctx.lineTo(14 + rudder, 50); ctx.lineTo(9, 52);
  ctx.closePath(); ctx.fill();

  // Fuselage: a tapered body seen from behind-above, ember cheatline.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, creamShade);
  body.addColorStop(0.42, cream);
  body.addColorStop(0.58, '#fff6e2');
  body.addColorStop(1, creamShade);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-30, 58);
  ctx.quadraticCurveTo(-38, 6, -27, -34);
  ctx.quadraticCurveTo(-18, -62, 0, -64);
  ctx.quadraticCurveTo(18, -62, 27, -34);
  ctx.quadraticCurveTo(38, 6, 30, 58);
  ctx.quadraticCurveTo(16, 70, 0, 70);
  ctx.quadraticCurveTo(-16, 70, -30, 58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = ember;
  ctx.beginPath();
  ctx.moveTo(-33, 26); ctx.quadraticCurveTo(0, 38, 33, 26);
  ctx.lineTo(31, 42); ctx.quadraticCurveTo(0, 54, -31, 42);
  ctx.closePath(); ctx.fill();

  // Canopy: lit glass with a pilot silhouette and a sun glint.
  const glass = ctx.createLinearGradient(-20, -58, 20, -6);
  glass.addColorStop(0, '#bfe0ee');
  glass.addColorStop(0.5, '#5d8aa8');
  glass.addColorStop(1, '#33566e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-19, -8);
  ctx.quadraticCurveTo(-21, -44, 0, -52);
  ctx.quadraticCurveTo(21, -44, 19, -8);
  ctx.quadraticCurveTo(0, 2, -19, -8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(24,30,42,0.85)';
  ctx.beginPath(); ctx.arc(0, -26, 8.5, 0, Math.PI * 2); ctx.fill(); // head
  ctx.beginPath();
  ctx.moveTo(-11, -6); ctx.quadraticCurveTo(0, -20, 11, -6);
  ctx.lineTo(11, 0); ctx.lineTo(-11, 0);
  ctx.closePath(); ctx.fill(); // shoulders
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-13, -44); ctx.quadraticCurveTo(-4, -50, 6, -47);
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -52); ctx.lineTo(0, -4);
  ctx.stroke();

  // Engine cowling ring and the propeller: a translucent blur disc with two
  // ghost blades, faster and fainter as throttle rises.
  const throttle = opts.throttle ?? 0.6;
  ctx.fillStyle = emberDark;
  ctx.beginPath(); ctx.ellipse(0, -62, 17, 9, 0, 0, Math.PI * 2); ctx.fill();
  const blur = 0.10 + throttle * 0.16;
  ctx.fillStyle = `rgba(40,44,54,${blur})`;
  ctx.beginPath(); ctx.ellipse(0, -66, 86, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(40,44,54,${0.25 + throttle * 0.3})`;
  ctx.lineWidth = 5;
  const bladeA = time * (14 + throttle * 46);
  for (const off of [0, Math.PI]) {
    const bx = Math.cos(bladeA + off) * 82;
    const by = Math.sin(bladeA + off) * 13;
    ctx.beginPath();
    ctx.moveTo(0, -66);
    ctx.lineTo(bx, -66 + by);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(0, -66, 6, 0, Math.PI * 2); ctx.fill();

  // Fixed landing gear with spats, and the cargo crate when slung.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 20, 52); ctx.lineTo(side * 44, 88);
    ctx.stroke();
    ctx.fillStyle = ember;
    ctx.beginPath();
    ctx.ellipse(side * 47, 94, 11, 17, side * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(side * 47, 106, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (opts.crate) {
    ctx.strokeStyle = 'rgba(43,47,56,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-16, 62); ctx.lineTo(-20, 92);
    ctx.moveTo(16, 62); ctx.lineTo(20, 92);
    ctx.stroke();
    ctx.fillStyle = '#a9743f';
    ctx.fillRect(-24, 92, 48, 34);
    ctx.strokeStyle = '#7c5227';
    ctx.lineWidth = 3;
    ctx.strokeRect(-24, 92, 48, 34);
    ctx.beginPath();
    ctx.moveTo(-24, 92); ctx.lineTo(24, 126);
    ctx.moveTo(24, 92); ctx.lineTo(-24, 126);
    ctx.stroke();
    ctx.fillStyle = '#f3e6cf';
    ctx.fillRect(-13, 102, 26, 13);
    ctx.fillStyle = emberDark;
    ctx.font = 'bold 9px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('POST', 0, 112);
  }

  // Navigation lights: red port, green starboard, white tail strobe.
  navLight(ctx, -248, -26, '#ff4a3a', 1);
  navLight(ctx, 248, -26, '#3aff7a', 1);
  const strobe = (time * 1.4) % 1 < 0.07 ? 1 : 0.15;
  navLight(ctx, 0, 72, '#ffffff', strobe);

  // Damage smoke when the hull is hurt.
  if (opts.smoke > 0) {
    for (let i = 0; i < 7; i++) {
      const t = ((time * 1.7 + i / 7) % 1);
      ctx.fillStyle = `rgba(52,52,58,${0.4 * opts.smoke * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(Math.sin(i * 7.3 + time * 3) * 10 * t, -58 + t * 130, 7 + t * 30, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function wingHalf(ctx, side, cream, shade, ember, aileronDrop) {
  // One wing half from root (x=±24) to tip (x=±252), slight dihedral.
  const grad = ctx.createLinearGradient(side * 24, 0, side * 252, 0);
  grad.addColorStop(0, cream);
  grad.addColorStop(0.75, shade);
  grad.addColorStop(1, ember);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(side * 22, -40);
  ctx.lineTo(side * 238, -30);
  ctx.quadraticCurveTo(side * 254, -27, side * 252, -18);
  ctx.lineTo(side * 246, -8 + aileronDrop);
  ctx.lineTo(side * 120, 2 + aileronDrop * 0.4);
  ctx.lineTo(side * 26, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(43,47,56,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Rib lines and the roundel near the tip.
  ctx.strokeStyle = 'rgba(120,96,64,0.4)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i <= 5; i++) {
    const x = side * (52 + i * 34);
    ctx.beginPath();
    ctx.moveTo(x, -37 + i * 1.6);
    ctx.lineTo(x, 3 - i * 0.6);
    ctx.stroke();
  }
  ctx.fillStyle = '#d9552c';
  ctx.beginPath(); ctx.arc(side * 196, -19, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(side * 196, -19, 7.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a83c1e';
  ctx.beginPath(); ctx.arc(side * 196, -19, 3.4, 0, Math.PI * 2); ctx.fill();
}

function navLight(ctx, x, y, colour, strength) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, 15);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = 0.85 * strength;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
}

// Falling cargo crate with a little parachute, drawn in screen space at the
// projected position the game supplies.
export function drawFallingCrate(ctx, p, scale, sway) {
  if (p.behind) return;
  const s = Math.max(2, Math.min(46, scale));
  ctx.save();
  ctx.translate(p.x + sway * s * 0.4, p.y);
  ctx.strokeStyle = 'rgba(43,47,56,0.8)';
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(-s * 0.9, -s * 1.15); ctx.lineTo(0, -s * 0.2);
  ctx.moveTo(s * 0.9, -s * 1.15); ctx.lineTo(0, -s * 0.2);
  ctx.stroke();
  ctx.fillStyle = '#e8703a';
  ctx.beginPath();
  ctx.arc(0, -s * 1.05, s * 0.95, Math.PI, 0);
  ctx.quadraticCurveTo(0, -s * 0.72, -s * 0.95, -s * 1.05);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3e6cf';
  ctx.beginPath();
  ctx.arc(0, -s * 1.05, s * 0.55, Math.PI, 0);
  ctx.quadraticCurveTo(0, -s * 0.86, -s * 0.55, -s * 1.05);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a9743f';
  ctx.fillRect(-s * 0.5, -s * 0.2, s, s * 0.72);
  ctx.strokeStyle = '#7c5227';
  ctx.strokeRect(-s * 0.5, -s * 0.2, s, s * 0.72);
  ctx.restore();
}
