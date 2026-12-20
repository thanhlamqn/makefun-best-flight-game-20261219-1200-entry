// render3d.js — a small software 3D renderer on a 2D canvas. It projects the
// Ember Coast heightfield, sea, runway, town, trees, boats, lighthouse,
// clouds and mission rings from a chase camera behind the aircraft.
// Painter's algorithm throughout: far facets first, fog toward the horizon.

import {
  groundHeight, groundColour, RUNWAY, LIGHTHOUSE, TOWN,
  scatterTrees, scatterTown, scatterBoats, scatterClouds,
} from './terrain.js';

const HORIZON = [198, 219, 233];
const SUN_DIR = norm([-0.55, 0.42, 0.72]);

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

export class Renderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width;
    this.H = canvas.height;
    this.focal = this.H * 1.02;
    this.trees = scatterTrees();
    this.houses = scatterTown();
    this.boats = scatterBoats();
    this.clouds = scatterClouds();
    this.cam = { x: 0, y: 100, z: -100 };
    this.basis = null;
  }

  // Chase camera: behind and a little above the aircraft, rolled with it but
  // only part-way, so the horizon leans without making the pilot seasick.
  placeCamera(plane, shake = 0) {
    const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
    const fwd = [Math.sin(plane.heading) * cp, sp, Math.cos(plane.heading) * cp];
    const back = 46, lift = 13;
    this.cam = {
      x: plane.x - fwd[0] * back + (shake ? (Math.random() - 0.5) * shake : 0),
      y: plane.y - fwd[1] * back + lift + (shake ? (Math.random() - 0.5) * shake : 0),
      z: plane.z - fwd[2] * back,
    };
    let right = norm(cross([0, 1, 0], fwd));
    if (!isFinite(right[0])) right = [1, 0, 0];
    let up = cross(fwd, right);
    const roll = plane.roll * 0.72;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = [
      right[0] * cr - up[0] * sr,
      right[1] * cr - up[1] * sr,
      right[2] * cr - up[2] * sr,
    ];
    const u2 = [
      right[0] * sr + up[0] * cr,
      right[1] * sr + up[1] * cr,
      right[2] * sr + up[2] * cr,
    ];
    this.basis = { fwd, right: r2, up: u2 };
    this.plane = plane;
  }

  project(x, y, z) {
    const rel = [x - this.cam.x, y - this.cam.y, z - this.cam.z];
    const cz = dot(rel, this.basis.fwd);
    const cx = dot(rel, this.basis.right);
    const cy = dot(rel, this.basis.up);
    return {
      x: this.W / 2 + (cx / Math.max(cz, 0.001)) * this.focal,
      y: this.H * 0.47 - (cy / Math.max(cz, 0.001)) * this.focal,
      z: cz,
      dist: Math.hypot(rel[0], rel[1], rel[2]),
      behind: cz <= 1,
    };
  }

  fogColour(rgb, dist) {
    const t = Math.min(1, Math.max(0, (dist - 1400) / 6200));
    const f = t * t * 0.88;
    return `rgb(${Math.round(rgb[0] + (HORIZON[0] - rgb[0]) * f)},${
      Math.round(rgb[1] + (HORIZON[1] - rgb[1]) * f)},${
      Math.round(rgb[2] + (HORIZON[2] - rgb[2]) * f)})`;
  }

  poly(points, fill, stroke = null, lineWidth = 1) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }

  drawSky(time) {
    const ctx = this.ctx, { W, H } = this;
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
    g.addColorStop(0, '#2e5f9e');
    g.addColorStop(0.42, '#6fa8cf');
    g.addColorStop(0.78, '#bcd9e8');
    g.addColorStop(1, '#f6ddae');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Sun: projected far away along its fixed direction, with a warm halo.
    const sun = this.project(
      this.cam.x + SUN_DIR[0] * 9000,
      this.cam.y + SUN_DIR[1] * 9000,
      this.cam.z + SUN_DIR[2] * 9000,
    );
    if (!sun.behind) {
      const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 260);
      halo.addColorStop(0, 'rgba(255,244,200,0.95)');
      halo.addColorStop(0.18, 'rgba(255,226,160,0.55)');
      halo.addColorStop(1, 'rgba(255,226,160,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(sun.x - 260, sun.y - 260, 520, 520);
      ctx.fillStyle = '#fff7d8';
      ctx.beginPath(); ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2); ctx.fill();
    }
    void time;
  }

  drawSea(time) {
    const ctx = this.ctx;
    const R = 26000, cx = this.cam.x, cz = this.cam.z;
    const corners = [
      this.project(cx - R, 0, cz - R), this.project(cx + R, 0, cz - R),
      this.project(cx + R, 0, cz + R), this.project(cx - R, 0, cz + R),
    ];
    if (corners.some((c) => c.behind)) {
      // Camera looking down at the water: fill the lower frame instead.
      const g = ctx.createLinearGradient(0, this.H * 0.3, 0, this.H);
      g.addColorStop(0, '#7fb2c9'); g.addColorStop(1, '#2e6d8f');
      ctx.fillStyle = g;
      ctx.fillRect(0, this.H * 0.3, this.W, this.H * 0.7);
      return;
    }
    const g = ctx.createLinearGradient(0, this.H * 0.34, 0, this.H);
    g.addColorStop(0, '#a8cddd');
    g.addColorStop(0.35, '#5d97b5');
    g.addColorStop(1, '#2c6a8c');
    this.poly(corners, g);
    // Sun glitter: short deterministic dashes on the water toward the sun.
    ctx.strokeStyle = 'rgba(255,240,200,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 90; i++) {
      const a = (i * 137.5) % 360 * Math.PI / 180;
      const r = 500 + ((i * 733) % 5200);
      const x = cx + Math.sin(a) * r - 1400 + Math.sin(time * 0.7 + i) * 30;
      const z = cz + Math.cos(a) * r + 1600;
      if (groundHeight(x, z) > -4) continue;
      const p = this.project(x, 1, z);
      const q = this.project(x + 46, 1, z);
      if (p.behind || q.behind) continue;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
  }

  drawTerrain() {
    const step = 185, n = 58;
    const ox = Math.round(this.cam.x / step) * step - (n / 2) * step;
    const oz = Math.round(this.cam.z / step) * step - (n / 2) * step;
    const heights = [];
    for (let j = 0; j <= n; j++) {
      heights.push([]);
      for (let i = 0; i <= n; i++) {
        heights[j].push(groundHeight(ox + i * step, oz + j * step));
      }
    }
    const quads = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const h00 = heights[j][i], h10 = heights[j][i + 1];
        const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
        const hAvg = (h00 + h10 + h01 + h11) / 4;
        if (hAvg < -14) continue; // deep seabed: the sea quad covers it
        const x = ox + (i + 0.5) * step, z = oz + (j + 0.5) * step;
        const dist = Math.hypot(x - this.cam.x, z - this.cam.z);
        quads.push({ i, j, h00, h10, h01, h11, hAvg, x, z, dist });
      }
    }
    quads.sort((a, b) => b.dist - a.dist);
    for (const q of quads) {
      const x0 = ox + q.i * step, z0 = oz + q.j * step;
      const pts = [
        this.project(x0, Math.max(q.h00, -6), z0),
        this.project(x0 + step, Math.max(q.h10, -6), z0),
        this.project(x0 + step, Math.max(q.h11, -6), z0 + step),
        this.project(x0, Math.max(q.h01, -6), z0 + step),
      ];
      if (pts.every((p) => p.behind)) continue;
      if (pts.some((p) => p.behind)) continue;
      const slope = Math.max(
        Math.abs(q.h10 - q.h00), Math.abs(q.h01 - q.h00),
        Math.abs(q.h11 - q.h10), Math.abs(q.h11 - q.h01),
      ) / step;
      let rgb = groundColour(q.hAvg, slope, q.x, q.z);
      // Simple hill shading from the sun side.
      const shade = 0.82 + 0.3 * Math.max(0, (q.h10 - q.h00 + q.h11 - q.h01) / (2 * step) * -1 + 0.4);
      rgb = rgb.map((v) => Math.min(255, Math.round(v * shade)));
      this.poly(pts, this.fogColour(rgb, q.dist));
    }
  }

  drawRunway(time) {
    const { x, z, length, width, height } = RUNWAY;
    const hw = width / 2, hl = length / 2, y = height + 1.2;
    const corners = [
      this.project(x - hw, y, z - hl), this.project(x + hw, y, z - hl),
      this.project(x + hw, y, z + hl), this.project(x - hw, y, z + hl),
    ];
    if (corners.some((c) => c.behind)) return;
    this.poly(corners, '#3c4148');
    // Edge lines and threshold bars.
    const strip = (x0, z0, x1, z1, w, colour) => {
      const pts = [
        this.project(x0 - w, y + 0.4, z0), this.project(x0 + w, y + 0.4, z0),
        this.project(x1 + w, y + 0.4, z1), this.project(x1 - w, y + 0.4, z1),
      ];
      if (!pts.some((p) => p.behind)) this.poly(pts, colour);
    };
    strip(x - hw + 3, z - hl, x - hw + 3, z + hl, 1.4, '#e8e4d8');
    strip(x + hw - 3, z - hl, x + hw - 3, z + hl, 1.4, '#e8e4d8');
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      strip(x + i * 7.5, z - hl + 26, x + i * 7.5, z - hl + 96, 2.1, '#f2eee2');
      strip(x + i * 7.5, z + hl - 96, x + i * 7.5, z + hl - 26, 2.1, '#f2eee2');
    }
    for (let d = -hl + 150; d < hl - 120; d += 92) {
      strip(x, z + d, x, z + d + 46, 1.7, '#f6f2e4');
    }
    // Edge lights, gently pulsing; approach lights south of the threshold.
    const ctx = this.ctx;
    for (let d = -hl; d <= hl; d += 75) {
      for (const side of [-1, 1]) {
        const p = this.project(x + side * (hw + 7), y + 3, z + d);
        if (p.behind) continue;
        const r = Math.max(1.4, 340 / p.dist);
        ctx.fillStyle = `rgba(255,214,130,${0.65 + 0.35 * Math.sin(time * 3 + d * 0.05)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Hangar and windsock beside the strip.
    this.drawBox(x + 150, height, z - 190, 90, 70, 34, 0, [148, 96, 70], [96, 58, 46]);
    this.drawBox(x - 135, height, z + 240, 56, 48, 26, 0, [120, 128, 138], [70, 78, 92]);
    const sockBase = this.project(x + 95, height, z + 60);
    const sockTop = this.project(x + 95, height + 42, z + 60);
    if (!sockBase.behind && !sockTop.behind) {
      ctx.strokeStyle = '#d8d4c8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const tip = this.project(x + 95 + 30 + Math.sin(time * 2.2) * 4, height + 38, z + 60);
      ctx.fillStyle = '#e8703a';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y - 4); ctx.lineTo(tip.x, tip.y); ctx.lineTo(sockTop.x, sockTop.y + 4);
      ctx.closePath(); ctx.fill();
    }
  }

  drawBox(cx, baseY, cz, w, d, tall, rot, wallRgb, roofRgb) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const corner = (lx, ly, lz) => this.project(
      cx + lx * cos - lz * sin, baseY + ly, cz + lx * sin + lz * cos,
    );
    const hw = w / 2, hd = d / 2;
    const b = [corner(-hw, 0, -hd), corner(hw, 0, -hd), corner(hw, 0, hd), corner(-hw, 0, hd)];
    const t = [corner(-hw, tall, -hd), corner(hw, tall, -hd), corner(hw, tall, hd), corner(-hw, tall, hd)];
    if ([...b, ...t].some((p) => p.behind)) return;
    const dist = Math.hypot(cx - this.cam.x, cz - this.cam.z);
    const faces = [
      { pts: [b[0], b[1], t[1], t[0]], shade: 0.78 },
      { pts: [b[1], b[2], t[2], t[1]], shade: 0.95 },
      { pts: [b[2], b[3], t[3], t[2]], shade: 0.86 },
      { pts: [b[3], b[0], t[0], t[3]], shade: 0.68 },
    ];
    faces.sort((a, c) => avgZ(c.pts) - avgZ(a.pts));
    for (const f of faces) {
      this.poly(f.pts, this.fogColour(wallRgb.map((v) => v * f.shade), dist));
    }
    // Pitched roof: ridge along the longer axis.
    const ridgeY = tall + Math.min(w, d) * 0.34;
    const r0 = corner(-hw, ridgeY, 0), r1 = corner(hw, ridgeY, 0);
    this.poly([t[0], t[1], r1, r0], this.fogColour(roofRgb.map((v) => v * 1.05), dist));
    this.poly([t[2], t[3], r0, r1], this.fogColour(roofRgb.map((v) => v * 0.8), dist));
    this.poly([t[1], t[2], r1], this.fogColour(wallRgb.map((v) => v * 0.9), dist));
    this.poly([t[3], t[0], r0], this.fogColour(wallRgb.map((v) => v * 0.72), dist));
    // Lit windows on the two long walls.
    if (dist < 2600) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(255,220,150,0.85)';
      for (let i = 0; i < 6; i++) {
        const fx = -hw + (i + 0.5) * (w / 6);
        for (const side of [-hd - 0.6, hd + 0.6]) {
          const p = corner(fx, tall * 0.55, side);
          const s = Math.max(1, 900 / dist);
          ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 1.3);
        }
      }
    }
  }

  drawTownAndTrees() {
    const items = [];
    for (const h of this.houses) {
      const dist = Math.hypot(h.x - this.cam.x, h.z - this.cam.z);
      if (dist < 5200) items.push({ kind: 'house', dist, h });
    }
    for (const t of this.trees) {
      const dist = Math.hypot(t.x - this.cam.x, t.z - this.cam.z);
      if (dist < 4600) items.push({ kind: 'tree', dist, t });
    }
    for (const b of this.boats) {
      const dist = Math.hypot(b.x - this.cam.x, b.z - this.cam.z);
      if (dist < 5200) items.push({ kind: 'boat', dist, b });
    }
    items.sort((a, b) => b.dist - a.dist);
    const wallPalette = [[232, 214, 188], [216, 178, 150], [196, 205, 214], [226, 196, 170], [204, 186, 158]];
    const roofPalette = [[154, 74, 56], [110, 84, 72], [84, 96, 110], [168, 96, 60]];
    for (const item of items) {
      if (item.kind === 'house') {
        const h = item.h;
        this.drawBox(
          h.x, h.h - 2, h.z, h.w, h.d, h.tall, h.rot,
          wallPalette[Math.floor(h.wall * wallPalette.length) % wallPalette.length],
          roofPalette[Math.floor(h.roof * roofPalette.length) % roofPalette.length],
        );
      } else if (item.kind === 'tree') {
        this.drawTree(item.t, item.dist);
      } else {
        this.drawBoat(item.b, item.dist);
      }
    }
    // Church spire in the middle of town, a landmark to steer by.
    this.drawBox(TOWN.x, 24, TOWN.z, 44, 66, 58, 0.3, [236, 228, 210], [90, 100, 118]);
    const spireBase = this.project(TOWN.x, 96, TOWN.z);
    const spireTip = this.project(TOWN.x, 168, TOWN.z);
    if (!spireBase.behind && !spireTip.behind) {
      const ctx = this.ctx;
      const w = Math.max(2, 2600 / spireBase.dist);
      ctx.fillStyle = '#5a6a80';
      ctx.beginPath();
      ctx.moveTo(spireBase.x - w, spireBase.y);
      ctx.lineTo(spireTip.x, spireTip.y);
      ctx.lineTo(spireBase.x + w, spireBase.y);
      ctx.closePath(); ctx.fill();
    }
  }

  drawTree(t, dist) {
    const base = this.project(t.x, t.h, t.z);
    const top = this.project(t.x, t.h + 34 * t.s, t.z);
    if (base.behind || top.behind) return;
    const ctx = this.ctx;
    if (base.z < 55) return; // too close: would fill the frame
    const w = Math.min(42, Math.max(1.2, (15 * t.s * this.focal) / Math.max(base.z, 1)));
    const green = t.hue < 0.5 ? [46, 96, 52] : [64, 116, 56];
    ctx.fillStyle = this.fogColour(green, dist);
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + w, base.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = this.fogColour(green.map((v) => v * 1.18), dist);
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y - (base.y - top.y) * 0.42);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + w * 0.62, base.y - (base.y - top.y) * 0.42);
    ctx.closePath(); ctx.fill();
  }

  drawBoat(b, dist) {
    const ctx = this.ctx;
    const dx = Math.sin(b.rot), dz = Math.cos(b.rot);
    const bow = this.project(b.x + dx * 26, 3, b.z + dz * 26);
    const stern = this.project(b.x - dx * 26, 3, b.z - dz * 26);
    const mast = this.project(b.x, 52, b.z);
    const mid = this.project(b.x, 3, b.z);
    if ([bow, stern, mast].some((p) => p.behind)) return;
    ctx.strokeStyle = this.fogColour([70, 52, 40], dist);
    ctx.lineWidth = Math.max(1, 260 / dist);
    ctx.beginPath(); ctx.moveTo(stern.x, stern.y); ctx.lineTo(bow.x, bow.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mid.x, mid.y); ctx.lineTo(mast.x, mast.y); ctx.stroke();
    ctx.fillStyle = 'rgba(248,244,232,0.92)';
    ctx.beginPath();
    ctx.moveTo(mast.x, mast.y); ctx.lineTo(bow.x, bow.y); ctx.lineTo(mid.x, mid.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(232,120,70,0.9)';
    ctx.beginPath();
    ctx.moveTo(mast.x, mast.y); ctx.lineTo(stern.x, stern.y); ctx.lineTo(mid.x, mid.y);
    ctx.closePath(); ctx.fill();
  }

  drawLighthouse(time) {
    const { x, z } = LIGHTHOUSE;
    const baseY = 96, topY = baseY + 150;
    const ctx = this.ctx;
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const y0 = baseY + (topY - baseY) * (i / bands);
      const y1 = baseY + (topY - baseY) * ((i + 1) / bands);
      const w0 = 30 - i * 2.4, w1 = 30 - (i + 1) * 2.4;
      // Billboard the tower toward the camera around its axis.
      const toCam = norm([this.cam.x - x, 0, this.cam.z - z]);
      const side = [-toCam[2], 0, toCam[0]];
      const pts = [
        this.project(x - side[0] * w0, y0, z - side[2] * w0),
        this.project(x + side[0] * w0, y0, z + side[2] * w0),
        this.project(x + side[0] * w1, y1, z + side[2] * w1),
        this.project(x - side[0] * w1, y1, z - side[2] * w1),
      ];
      if (pts.some((p) => p.behind)) return;
      const dist = pts[0].dist;
      this.poly(pts, this.fogColour(i % 2 ? [238, 232, 220] : [196, 62, 48], dist));
    }
    const lamp = this.project(x, topY + 16, z);
    if (lamp.behind) return;
    ctx.fillStyle = '#2c2f36';
    const lw = Math.max(3, 5200 / lamp.dist);
    ctx.fillRect(lamp.x - lw / 2, lamp.y - lw * 0.7, lw, lw * 0.9);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y - lw * 0.25, Math.max(2, lw * 0.3), 0, Math.PI * 2); ctx.fill();
    // Rotating beam, two opposed wedges fading with distance.
    const ang = time * 0.55;
    for (const s of [0, Math.PI]) {
      const ex = x + Math.sin(ang + s) * 1900;
      const ez = z + Math.cos(ang + s) * 1900;
      const end = this.project(ex, topY - 30, ez);
      const end2 = this.project(ex, topY + 90, ez);
      if (end.behind || end2.behind) continue;
      const g = ctx.createLinearGradient(lamp.x, lamp.y, end.x, end.y);
      g.addColorStop(0, 'rgba(255,238,180,0.34)');
      g.addColorStop(1, 'rgba(255,238,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(lamp.x, lamp.y - lw * 0.25);
      ctx.lineTo(end.x, end.y);
      ctx.lineTo(end2.x, end2.y);
      ctx.closePath(); ctx.fill();
    }
  }

  drawRings(rings, activeIndex, time) {
    const ctx = this.ctx;
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      const done = i < activeIndex;
      const active = i === activeIndex;
      const dir = norm([Math.sin(ring.heading), 0, Math.cos(ring.heading)]);
      const side = [dir[2], 0, -dir[0]];
      const pts = [];
      const seg = 40;
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const px = ring.x + side[0] * Math.cos(a) * ring.r;
        const py = ring.y + Math.sin(a) * ring.r;
        const pz = ring.z + side[2] * Math.cos(a) * ring.r;
        pts.push(this.project(px, py, pz));
      }
      if (pts.every((p) => p.behind)) continue;
      const dist = pts[0].dist;
      const pulse = active ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
      ctx.beginPath();
      let started = false;
      for (const p of pts) {
        if (p.behind) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      const width = Math.max(2, (active ? 5600 : 3600) / Math.max(dist, 1));
      ctx.strokeStyle = done
        ? 'rgba(110,220,150,0.35)'
        : active
          ? `rgba(255,196,64,${0.95 * pulse})`
          : 'rgba(90,200,220,0.55)';
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.strokeStyle = done ? 'rgba(220,255,230,0.25)' : 'rgba(255,255,255,0.75)';
      ctx.lineWidth = Math.max(1, width * 0.32);
      ctx.stroke();
      // Corner flags on the active ring so it reads at a glance.
      if (active) {
        for (const a of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) {
          const p = this.project(
            ring.x + side[0] * Math.cos(a) * ring.r,
            ring.y + Math.sin(a) * ring.r,
            ring.z + side[2] * Math.cos(a) * ring.r,
          );
          if (p.behind) continue;
          ctx.fillStyle = '#e8483a';
          const s = Math.max(3, 2600 / dist);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + s * 1.7, p.y + s * 0.5); ctx.lineTo(p.x, p.y + s);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }

  drawDropTarget(target, time) {
    if (!target) return;
    const ctx = this.ctx;
    const gy = groundHeight(target.x, target.z);
    const pts = [];
    for (let s = 0; s <= 36; s++) {
      const a = (s / 36) * Math.PI * 2;
      const x = target.x + Math.cos(a) * target.r;
      const z = target.z + Math.sin(a) * target.r;
      pts.push(this.project(x, groundHeight(x, z) + 3, z));
    }
    if (!pts.every((p) => p.behind)) {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(232,72,58,0.20)';
      ctx.fill();
      ctx.strokeStyle = `rgba(255,120,90,${0.7 + 0.3 * Math.sin(time * 4)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // Beacon column so the drop zone is findable from altitude.
    const base = this.project(target.x, gy, target.z);
    const top = this.project(target.x, gy + 520, target.z);
    if (!base.behind && !top.behind) {
      const g = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
      g.addColorStop(0, 'rgba(255,150,90,0.5)');
      g.addColorStop(1, 'rgba(255,150,90,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(3, 9000 / base.dist);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    }
  }

  drawClouds(time) {
    const ctx = this.ctx;
    const list = this.clouds
      .map((c) => ({ c, dist: Math.hypot(c.x - this.cam.x, c.z - this.cam.z) }))
      .filter((e) => e.dist < 15000 && e.dist > 850)
      .sort((a, b) => b.dist - a.dist);
    for (const { c, dist } of list) {
      const drift = (time * 14 + c.seed * 40) % 4000;
      const p = this.project(c.x + drift - 2000, c.y, c.z);
      if (p.behind) continue;
      const scale = this.focal / Math.max(p.z, 1);
      const w = c.s * scale;
      if (w < 8) continue;
      const alpha = Math.min(0.62, 0.16 + 1800 / dist);
      for (let i = 0; i < c.puffs; i++) {
        const t = i / (c.puffs - 1) - 0.5;
        const px = p.x + t * w * 1.5;
        const py = p.y + Math.sin(c.seed + i * 2.1) * w * 0.09;
        const r = w * (0.34 - Math.abs(t) * 0.22);
        const g = ctx.createRadialGradient(px, py - r * 0.3, r * 0.1, px, py, r);
        g.addColorStop(0, `rgba(255,252,246,${alpha})`);
        g.addColorStop(0.75, `rgba(244,246,250,${alpha * 0.75})`);
        g.addColorStop(1, 'rgba(240,244,248,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(px, py, r * 1.35, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // One full world frame. The aircraft and HUD are drawn by their own modules
  // on top of this.
  drawWorld(state) {
    this.placeCamera(state.plane, state.shake || 0);
    this.drawSky(state.time);
    this.drawSea(state.time);
    this.drawTerrain();
    this.drawRunway(state.time);
    this.drawTownAndTrees();
    this.drawLighthouse(state.time);
    if (state.dropTarget) this.drawDropTarget(state.dropTarget, state.time);
    if (state.rings) this.drawRings(state.rings, state.ringIndex, state.time);
    this.drawClouds(state.time);
  }
}

function avgZ(pts) {
  return pts.reduce((s, p) => s + p.z, 0) / pts.length;
}
