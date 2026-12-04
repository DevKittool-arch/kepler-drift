// The renderer: immediate-mode Canvas2D. It paints the starfield (three parallax layers generated
// from hashes, so nothing is stored), sector-tinted space with nebulae, radiation zones, rocks,
// sites, anomalies, particles, floating texts, scan rings and the ship; then the HUD (bars,
// radio ticker, radar, prompts) and hands full-screen states to ui.js. Camera is world.state.cam,
// eased in the simulation, clamped to the world here.

import {
  BASE_R, COLS, DOCK_R, INTERACT_R, ROWS, SCAN_BASE, SECTOR, SECTOR_NAMES,
  SECTOR_TINT, SHIP_R, SHARDS_NEEDED, WORLD_H, WORLD_W,
} from './config.js';
import { dist2, hash2 } from './random.js';
import { sectorAt } from './world.js';
import { drawEnd, drawLog, drawPause, drawTitle, panel, text, FONT } from './ui.js';

const C = {
  bg: '#05070f',
  text: '#d7ecff',
  dim: '#6d84a3',
  cyan: '#7fe7ff',
  teal: '#7fe7c4',
  amber: '#ffd98a',
  red: '#ff7a6a',
  violet: '#c9a8ff',
};

const NEBULA_COLORS = {
  ice: '90,170,255',
  ember: '255,110,70',
  gloam: '170,120,255',
  verdant: '90,220,170',
  deep: '120,140,220',
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  function draw(state, screen, ui = {}) {
    VIEW_W = w;
    VIEW_H = h;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    if (!state) {
      drawTitle(ctx, w, h, { t: 0, seed: 0, upgrades: {}, deepBest: 0 });
      return;
    }

    // Camera origin, clamped so the view never shows past the world edge.
    const shakeX = state.shake > 0 ? Math.sin(state.t * 61) * state.shake * 0.5 : 0;
    const shakeY = state.shake > 0 ? Math.cos(state.t * 53) * state.shake * 0.5 : 0;
    const ox = clampCam(state.camX - w / 2 + shakeX, w, WORLD_W);
    const oy = clampCam(state.camY - h / 2 + shakeY, h, WORLD_H);

    drawStars(ctx, state, ox, oy);
    drawSectors(ctx, state, ox, oy);
    drawNebulae(ctx, state, ox, oy);

    ctx.save();
    ctx.translate(-ox, -oy);
    drawRadZones(ctx, state, ox, oy, w, h);
    drawRocks(ctx, state, ox, oy, w, h);
    drawSites(ctx, state, ox, oy, w, h);
    drawAnomalies(ctx, state, ox, oy, w, h);
    drawParticles(ctx, state);
    drawTexts(ctx, state);
    drawRings(ctx, state);
    drawShip(ctx, state);
    ctx.restore();

    if (state.flash > 0) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, 'rgba(255,60,60,0)');
      g.addColorStop(1, `rgba(255,50,50,${Math.min(0.5, state.flash * 0.55)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle vignette: keeps the frame cinematic without touching HUD legibility.
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, 'rgba(2,4,10,0)');
    vg.addColorStop(1, 'rgba(2,4,10,0.34)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    if (screen === 'play' || screen === 'pause' || screen === 'end') drawHUD(ctx, state, w, h, screen);
    if (screen === 'play' || screen === 'pause') drawRadar(ctx, state, w, h);

    if (screen === 'title') {
      drawTitle(ctx, w, h, {
        t: state.t,
        seed: state.seed,
        upgrades: state.upgrades,
        deepBest: ui.deepBest || 0,
        deepUnlocked: ui.deepUnlocked,
      });
    } else if (screen === 'pause') {
      drawPause(ctx, w, h);
    } else if (screen === 'end') {
      drawEnd(ctx, w, h, ui.end || {});
    }
    if (ui.logOpen && screen === 'play') drawLog(ctx, w, h, state.log);
  }

  return { draw, get size() { return { w, h }; } };
}

function clampCam(v, view, world) {
  if (view >= world) return (world - view) / 2;
  return Math.max(0, Math.min(world - view, v));
}

function inView(x, y, r, ox, oy, w, h) {
  return x + r > ox && x - r < ox + w && y + r > oy && y - r < oy + h;
}

// ---------------------------------------------------------------- starfield

function drawStars(ctx, state, ox, oy) {
  // Three parallax layers. Each star lives on a hashed grid; the camera factor makes nearer
  // layers drift faster. Nothing is allocated per frame beyond the loop itself.
  const layers = [
    { f: 0.12, s: 110, n: 2, size: 1, alpha: 0.5 },
    { f: 0.32, s: 170, n: 2, size: 1.4, alpha: 0.7 },
    { f: 0.55, s: 260, n: 1, size: 1.9, alpha: 0.95 },
  ];
  for (const L of layers) {
    const camX = state.camX * L.f;
    const camY = state.camY * L.f;
    const x0 = Math.floor((camX - VIEW_W / 2 - L.s) / L.s);
    const y0 = Math.floor((camY - VIEW_H / 2 - L.s) / L.s);
    const x1 = Math.floor((camX + VIEW_W / 2 + L.s) / L.s);
    const y1 = Math.floor((camY + VIEW_H / 2 + L.s) / L.s);
    ctx.fillStyle = `rgba(215,236,255,${L.alpha})`;
    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        for (let k = 0; k < L.n; k++) {
          const h = hash2(gx * 7 + k * 131, gy * 7 - k * 57, state.seed & 0xffff);
          if (h < 0.35) continue;
          const sx = gx * L.s + hash2(gx, gy + k * 31, 3) * L.s - camX + VIEW_W / 2;
          const sy = gy * L.s + hash2(gx + k * 17, gy, 5) * L.s - camY + VIEW_H / 2;
          const tw = 0.6 + 0.4 * Math.sin(state.t * (0.6 + h) + h * 40);
          ctx.globalAlpha = L.alpha * tw;
          const sz = L.size * (0.5 + h * 0.9);
          ctx.fillRect(sx, sy, sz, sz);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  void ox; void oy;
}

// View size is mirrored into module scope each draw() so the starfield can size its cell walk.
let VIEW_W = 0;
let VIEW_H = 0;

// ---------------------------------------------------------------- sectors & nebulae

function visibleSectors(ox, oy, w, h) {
  const out = [];
  const c0 = Math.max(0, Math.floor(ox / SECTOR));
  const c1 = Math.min(COLS - 1, Math.floor((ox + w) / SECTOR));
  const r0 = Math.max(0, Math.floor(oy / SECTOR));
  const r1 = Math.min(ROWS - 1, Math.floor((oy + h) / SECTOR));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push(r * COLS + c);
  return out;
}

function drawSectors(ctx, state, ox, oy) {
  const w = VIEW_W;
  const h = VIEW_H;
  for (const idx of visibleSectors(ox, oy, w, h)) {
    const c = idx % COLS;
    const r = Math.floor(idx / COLS);
    const sx = c * SECTOR - ox;
    const sy = r * SECTOR - oy;
    ctx.fillStyle = SECTOR_TINT[state.sectorTypes ? state.sectorTypes[idx] : 'deep'];
    ctx.fillRect(sx, sy, SECTOR + 1, SECTOR + 1);
    // Faint sector boundary.
    ctx.strokeStyle = 'rgba(127,231,255,0.07)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx + 0.5, sy + 0.5, SECTOR, SECTOR);
  }
}

function drawNebulae(ctx, state, ox, oy) {
  const w = VIEW_W;
  const h = VIEW_H;
  for (const idx of visibleSectors(ox, oy, w, h)) {
    const type = state.sectorTypes ? state.sectorTypes[idx] : 'deep';
    const rgb = NEBULA_COLORS[type] || NEBULA_COLORS.deep;
    const c = idx % COLS;
    const r = Math.floor(idx / COLS);
    for (let b = 0; b < 3; b++) {
      const h1 = hash2(idx * 13 + b * 71, b * 37, state.seed & 0xffff);
      const h2 = hash2(idx * 29 + b * 11, b * 91, (state.seed >> 8) & 0xffff);
      const nx = c * SECTOR + h1 * SECTOR - ox;
      const ny = r * SECTOR + h2 * SECTOR - oy;
      if (nx < -800 || ny < -800 || nx > w + 800 || ny > h + 800) continue;
      const rad = 380 + h1 * 500;
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, rad);
      g.addColorStop(0, `rgba(${rgb},0.13)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(nx - rad, ny - rad, rad * 2, rad * 2);
    }
  }
}

// ---------------------------------------------------------------- world objects

function drawRadZones(ctx, state, ox, oy, w, h) {
  for (const z of state.radZones) {
    if (!inView(z.x, z.y, z.r, ox, oy, w, h)) continue;
    ctx.fillStyle = 'rgba(255,70,90,0.05)';
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,110,0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -state.t * 18;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Rotating warning arcs.
    ctx.strokeStyle = 'rgba(255,120,120,0.35)';
    for (let i = 0; i < 3; i++) {
      const a0 = state.t * 0.7 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r * 0.72, a0, a0 + 0.9);
      ctx.stroke();
    }
  }
}

function drawRocks(ctx, state, ox, oy, w, h) {
  for (const rk of state.rocks) {
    if (!inView(rk.x, rk.y, rk.r + 20, ox, oy, w, h)) continue;
    ctx.save();
    ctx.translate(rk.x, rk.y);
    ctx.rotate(rk.rot);
    ctx.beginPath();
    rk.verts.forEach((v, i) => {
      const px = Math.cos(v.a) * rk.r * v.k;
      const py = Math.sin(v.a) * rk.r * v.k;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = '#262b38';
    ctx.fill();
    ctx.strokeStyle = rk.seen ? '#4a5468' : '#333a4a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // A couple of crater dots for texture.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    const c1 = hash2(rk.x | 0, rk.y | 0, 3);
    ctx.beginPath();
    ctx.arc(Math.cos(c1 * 6) * rk.r * 0.3, Math.sin(c1 * 6) * rk.r * 0.3, rk.r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function siteLabel(ctx, site, sx, sy) {
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = 'center';
  const label = site.isBase ? '◈ MERIDIAN ANCHORAGE' : site.name.toUpperCase();
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(5,7,15,0.65)';
  ctx.fillRect(sx - tw / 2 - 8, sy - 34, tw + 16, 17);
  const color = site.isBase ? C.teal : site.kind === 'planet' ? C.violet : site.kind === 'derelict' ? C.amber : C.cyan;
  ctx.fillStyle = color;
  ctx.fillText(label, sx, sy - 22);
}

function drawSites(ctx, state, ox, oy, w, h) {
  const ship = state.ship;
  for (const s of state.sites) {
    if (!inView(s.x, s.y, s.radius + 260, ox, oy, w, h)) continue;
    if (s.kind === 'planet') drawPlanet(ctx, s, state);
    else if (s.kind === 'station' || s.kind === 'base') drawStation(ctx, s, state);
    else drawDerelict(ctx, s, state);
    const near = dist2(ship.x, ship.y, s.x, s.y) < 1400 * 1400;
    if (s.discovered || near) siteLabel(ctx, s, s.x, s.y - s.radius);
  }
}

function drawPlanet(ctx, s, state) {
  const look = s.look || { body: '#8f86e8', shade: '#3c3a72', ring: null, kind: 'ruins' };
  const r = s.radius;
  ctx.save();
  ctx.translate(s.x, s.y);

  // Atmosphere glow.
  const glow = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.5);
  glow.addColorStop(0, 'rgba(160,200,255,0.10)');
  glow.addColorStop(1, 'rgba(160,200,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
  ctx.fill();

  if (look.kind === 'gas') {
    // Bands, clipped to the disc, slowly drifting.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    const g = ctx.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, look.shade);
    g.addColorStop(0.45, look.body);
    g.addColorStop(1, look.shade);
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    const drift = (state.t * 6) % 40;
    for (let i = -3; i < 4; i++) {
      const y = -r + ((i * 37 + drift) % (r * 2));
      ctx.fillRect(-r, y, r * 2, 5 + (i % 3) * 3);
    }
    ctx.restore();
    if (look.ring) {
      ctx.strokeStyle = look.ring;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.7, r * 0.45, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  } else {
    const g = ctx.createRadialGradient(-r * 0.4, -r * 0.4, r * 0.2, 0, 0, r);
    g.addColorStop(0, lighten(look.body, 0.35));
    g.addColorStop(0.6, look.body);
    g.addColorStop(1, look.shade);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    if (look.kind === 'lava') {
      // Glowing seams.
      ctx.strokeStyle = 'rgba(255,180,80,0.5)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) {
        const a = hash2(s.seed, i * 7, 2) * Math.PI * 2;
        const rr = r * (0.3 + hash2(i, s.seed, 4) * 0.6);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rr * 0.3, Math.sin(a) * rr * 0.3);
        ctx.quadraticCurveTo(Math.cos(a + 1) * rr, Math.sin(a + 1) * rr, Math.cos(a + 2) * rr * 0.9, Math.sin(a + 2) * rr * 0.9);
        ctx.stroke();
      }
    } else if (look.kind === 'ruins') {
      // Broken standing stones on the face.
      ctx.strokeStyle = 'rgba(230,225,255,0.5)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const a = hash2(s.seed, i, 8) * Math.PI * 2;
        const rr = r * (0.35 + hash2(i, s.seed, 9) * 0.5);
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        const hh = 8 + hash2(i * 3, s.seed, 6) * 14;
        ctx.beginPath();
        ctx.moveTo(px - 4, py);
        ctx.lineTo(px, py - hh);
        ctx.lineTo(px + 4, py);
        ctx.stroke();
      }
    } else if (look.kind === 'verdant') {
      ctx.fillStyle = 'rgba(20,60,40,0.5)';
      for (let i = 0; i < 6; i++) {
        const a = hash2(s.seed, i, 12) * Math.PI * 2;
        const rr = r * (0.3 + hash2(i, s.seed, 13) * 0.55);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Ice: bright rilles.
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        const a = hash2(s.seed, i, 14) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
        ctx.lineTo(Math.cos(a + 0.8) * r * 0.8, Math.sin(a + 0.8) * r * 0.8);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawStation(ctx, s, state) {
  const big = s.isBase;
  const r = s.radius;
  ctx.save();
  ctx.translate(s.x, s.y);

  // Docking ring.
  ctx.strokeStyle = s.isBase ? 'rgba(127,231,196,0.5)' : 'rgba(159,216,255,0.4)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.15, state.t * 0.3, state.t * 0.3 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Hull: hexagonal station.
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const px = Math.cos(a) * r * 0.62;
    const py = Math.sin(a) * r * 0.62;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 2, 0, 0, r * 0.7);
  g.addColorStop(0, '#3a4a66');
  g.addColorStop(1, '#1a2334');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = s.isBase ? C.teal : C.cyan;
  ctx.lineWidth = big ? 2.4 : 1.6;
  ctx.stroke();

  // Spine and blinking beacon.
  ctx.strokeStyle = 'rgba(215,236,255,0.6)';
  ctx.lineWidth = big ? 4 : 2.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, 0);
  ctx.lineTo(r * 0.9, 0);
  ctx.stroke();
  const blink = Math.sin(state.t * 4 + s.phase) > 0.4;
  ctx.fillStyle = blink ? (s.isBase ? C.teal : C.cyan) : 'rgba(127,231,255,0.25)';
  ctx.beginPath();
  ctx.arc(0, -r * 0.75, big ? 6 : 4, 0, Math.PI * 2);
  ctx.fill();

  // Dock arms for stations.
  if (!big) {
    ctx.strokeStyle = 'rgba(159,216,255,0.5)';
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, side * r * 0.3);
      ctx.lineTo(0, side * r * 1.05);
      ctx.stroke();
    }
  } else {
 // Base gets a slow radar sweep.
    ctx.strokeStyle = 'rgba(127,231,196,0.35)';
    ctx.lineWidth = 2;
    const sa = state.t * 0.9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(sa) * r * 1.5, Math.sin(sa) * r * 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDerelict(ctx, s, state) {
  const r = s.radius;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.phase);
  // Broken hull: jagged polygon.
  ctx.beginPath();
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (i === n ? 0.2 : 0.55 + hash2(s.seed, i, 21) * 0.5);
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr * 0.8;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#241d1a';
  ctx.fill();
  ctx.strokeStyle = '#5c4a38';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Dim wreck lights, some blinking.
  for (let i = 0; i < 3; i++) {
    const a = hash2(s.seed, i, 22) * Math.PI * 2;
    const px = Math.cos(a) * r * 0.4;
    const py = Math.sin(a) * r * 0.4;
    const on = Math.sin(state.t * (1 + i) + s.phase + i * 2) > -0.2;
    ctx.fillStyle = on ? (i === 0 ? '#ffb46a' : '#ff7a6a') : 'rgba(255,140,90,0.2)';
    ctx.beginPath();
    ctx.arc(px, py, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function lighten(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 255 * amt);
  const g = Math.min(255, ((n >> 8) & 255) + 255 * amt);
  const b = Math.min(255, (n & 255) + 255 * amt);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// ---------------------------------------------------------------- anomalies

function drawAnomalies(ctx, state, ox, oy, w, h) {
  const pulse = 0.5 + 0.5 * Math.sin(state.t * 3);
  for (const s of state.sites) {
    for (const a of s.anomalies) {
      if (a.taken || !a.seen) continue;
      if (!inView(a.x, a.y, 60, ox, oy, w, h)) continue;
      ctx.save();
      ctx.translate(a.x, a.y);
      if (a.kind === 'shard') {
        ctx.rotate(Math.PI / 4 + Math.sin(state.t * 2 + a.pulse) * 0.2);
        const sz = 9 + pulse * 3;
        ctx.fillStyle = 'rgba(143,242,255,0.25)';
        ctx.fillRect(-sz - 5, -sz - 5, (sz + 5) * 2, (sz + 5) * 2);
        ctx.fillStyle = '#8ff2ff';
        ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
        ctx.fillStyle = '#e8fdff';
        ctx.fillRect(-3, -3, 6, 6);
      } else if (a.kind === 'cache') {
        ctx.fillStyle = 'rgba(255,217,138,0.2)';
        ctx.fillRect(-13, -13, 26, 26);
        ctx.strokeStyle = '#ffd98a';
        ctx.lineWidth = 2;
        ctx.strokeRect(-10, -10, 20, 20);
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 10);
        ctx.stroke();
      } else {
        // Beacon: violet dot with expanding ping rings.
        ctx.strokeStyle = `rgba(201,168,255,${0.5 - pulse * 0.3})`;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 2; i++) {
          const rr = 10 + ((state.t * 40 + i * 22 + a.pulse * 10) % 44);
          ctx.beginPath();
          ctx.arc(0, 0, rr, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#c9a8ff';
        ctx.beginPath();
        ctx.arc(0, 0, 6 + pulse * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- fx & ship

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    const k = 1 - p.t / p.life;
    ctx.globalAlpha = Math.max(0, k);
    ctx.fillStyle = p.color;
    const sz = p.size * (0.5 + k * 0.8);
    ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
  }
  ctx.globalAlpha = 1;
}

function drawTexts(ctx, state) {
  ctx.font = `700 14px ${FONT}`;
  ctx.textAlign = 'center';
  for (const t of state.texts) {
    const k = 1 - t.t / 2.4;
    ctx.globalAlpha = Math.min(1, k * 1.6);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

function drawRings(ctx, state) {
  for (const r of state.rings) {
    const k = Math.min(1, r.t / r.dur);
    const alpha = r.warp ? (1 - k) * 0.8 : (1 - k) * 0.55;
    ctx.strokeStyle = r.color || C.cyan;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = r.warp ? 4 : 2.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, Math.max(1, r.r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.4;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(r.x, r.y, Math.max(1, r.r * 0.92), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawShip(ctx, state) {
  const s = state.ship;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);

  // Engine flame while thrusting.
  if (state.thrusting && !state.over) {
    const flick = 0.75 + 0.25 * Math.sin(state.t * 40);
    const len = (14 + Math.sin(state.t * 31) * 4) * flick;
    const g = ctx.createLinearGradient(-SHIP_R, 0, -SHIP_R - len, 0);
    g.addColorStop(0, 'rgba(140,230,255,0.9)');
    g.addColorStop(1, 'rgba(140,230,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-SHIP_R + 2, -5);
    ctx.lineTo(-SHIP_R - len, 0);
    ctx.lineTo(-SHIP_R + 2, 5);
    ctx.closePath();
    ctx.fill();
  }

  // Hull.
  ctx.globalAlpha = state.iframes > 0 && Math.sin(state.t * 40) > 0 ? 0.35 : 1;
  ctx.beginPath();
  ctx.moveTo(SHIP_R + 4, 0);
  ctx.lineTo(-SHIP_R + 2, SHIP_R - 2);
  ctx.lineTo(-SHIP_R * 0.55, 0);
  ctx.lineTo(-SHIP_R + 2, -(SHIP_R - 2));
  ctx.closePath();
  const g = ctx.createLinearGradient(-SHIP_R, 0, SHIP_R, 0);
  g.addColorStop(0, '#5a7396');
  g.addColorStop(1, '#dfeaff');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = C.teal;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Cockpit.
  ctx.fillStyle = '#0d2030';
  ctx.beginPath();
  ctx.arc(3, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8ff2ff';
  ctx.beginPath();
  ctx.arc(4, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---------------------------------------------------------------- HUD & radar

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(10,16,30,0.75)';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = 'rgba(127,231,255,0.18)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  text(ctx, label, x - 8, y + h / 2 + 4, 11, C.dim, 'right');
}

function fmtClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawHUD(ctx, state, w, h, screen) {
  const pad = 18;
  // Vitals.
  bar(ctx, pad + 52, pad, 170, 12, state.fuel / state.maxFuel, state.fuel < state.maxFuel * 0.25 ? C.red : C.cyan, 'FUEL');
  bar(ctx, pad + 52, pad + 22, 170, 12, state.hull / state.maxHull, state.hull < state.maxHull * 0.3 ? C.red : C.teal, 'HULL');
  text(ctx, `SHARDS  ◆ ${state.shards}/${state.shardsNeeded}`, pad + 52, pad + 56, 14, state.shards >= state.shardsNeeded ? C.teal : C.text, 'left', 'bold');
  if (state.mode === 'deep') {
    text(ctx, `TIME ${fmtClock(state.t)}   SCORE ${state.score}`, pad + 52, pad + 76, 13, C.violet);
  } else {
    const left = Math.max(0, state.missionTime - state.t);
    text(ctx, `T-${fmtClock(left)}`, pad + 52, pad + 76, 13, left < 60 ? C.red : C.dim);
  }

  // Sector name, top centre.
  const sec = state.sector || sectorAt(state.ship.x, state.ship.y);
  text(ctx, `— ${sec.name.toUpperCase()} —`, w / 2, pad + 18, 13, C.dim, 'center');
  text(ctx, sec.type.toUpperCase(), w / 2, pad + 36, 10, 'rgba(109,132,163,0.7)', 'center');

  // Radio ticker, bottom left.
  const radio = state.radio[state.radio.length - 1];
  if (radio && screen === 'play') {
    const fade = Math.min(1, radio.ttl / 0.8);
    ctx.globalAlpha = fade;
    const msg = `VENN ▸ ${radio.text}`;
    ctx.font = `13px ${FONT}`;
    const tw = ctx.measureText(msg).width;
    const bx = pad;
    const by = h - 86;
    ctx.fillStyle = 'rgba(8,14,26,0.72)';
    ctx.fillRect(bx - 10, by - 18, Math.min(tw + 20, w - 380), 34);
    ctx.fillStyle = C.teal;
    ctx.textAlign = 'left';
    // Wrap to two lines max.
    const words = msg.split(' ');
    let line = '';
    let ly = by;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > w - 420 && line) {
        text(ctx, line, bx, ly, 13, C.text);
        line = word;
        ly += 17;
        if (ly > by + 18) break;
      } else line = test;
    }
    if (ly <= by + 18 && line) text(ctx, line, bx, ly, 13, C.text);
    ctx.globalAlpha = 1;
  }

  // Context prompt, bottom centre.
  if (screen === 'play') {
    const p = promptFor(state);
    if (p) {
      const blink = state.fuel < state.maxFuel * 0.22 && Math.sin(state.t * 8) > 0;
      text(ctx, p.text, w / 2, h - 46, 14, blink ? C.red : p.color || C.text, 'center', 'bold');
    }
    text(ctx, 'W/S thrust·damp   A/D turn   SPACE scan   E interact   TAB log   ESC pause', w - pad, h - 20, 10, 'rgba(109,132,163,0.55)', 'right');
  }
}

function promptFor(state) {
  const s = state.ship;
  // Nearest seen, untaken anomaly in interact range.
  let bestA = null;
  let bd = INTERACT_R * INTERACT_R;
  for (const site of state.sites) {
    for (const a of site.anomalies) {
      if (a.taken || !a.seen) continue;
      const d = dist2(s.x, s.y, a.x, a.y);
      if (d < bd) {
        bd = d;
        bestA = a;
      }
    }
  }
  if (bestA) {
    const site = state.sites.find((x) => x.id === bestA.siteId);
    const label = { shard: 'DATA SHARD', cache: 'WRECK CACHE', beacon: 'SIGNAL BEACON' }[bestA.kind];
    return { text: `[E] RECOVER — ${label}${site ? ` · ${site.name}` : ''}`, color: '#8ff2ff' };
  }
  for (const site of state.sites) {
    if (site.kind !== 'station' && site.kind !== 'base') continue;
    if (site.dockCharges <= 0) continue;
    if (dist2(s.x, s.y, site.x, site.y) < DOCK_R * DOCK_R) {
      return { text: `[E] DOCK — ${site.name}`, color: C.teal };
    }
  }
  if (state.shards >= state.shardsNeeded && state.mode === 'campaign') {
    const base = state.sites.find((x) => x.isBase);
    if (dist2(s.x, s.y, base.x, base.y) < BASE_R * BASE_R) {
      return { text: 'RETURN TO MERIDIAN ANCHORAGE — mission complete', color: C.teal };
    }
    if (state.shards >= state.shardsNeeded) {
      return { text: `ALL SHARDS RECOVERED — return to base (${Math.round(Math.sqrt(dist2(s.x, s.y, base.x, base.y)) / 100) / 10}k u)`, color: C.teal };
    }
  }
  return null;
}

function drawRadar(ctx, state, w, h) {
  const R = 86;
  const cx = w - R - 22;
  const cy = R + 22;
  const scale = (R * 2 - 16) / Math.max(WORLD_W, WORLD_H);
  const toX = (x) => cx + (x - WORLD_W / 2) * scale;
  const toY = (y) => cy + (y - WORLD_H / 2) * scale;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,14,26,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,231,255,0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.clip();

  // Sector grid.
  ctx.strokeStyle = 'rgba(127,231,255,0.06)';
  ctx.lineWidth = 1;
  for (let i = 1; i < COLS; i++) {
    const x = toX(i * SECTOR);
    ctx.beginPath();
    ctx.moveTo(x, cy - R);
    ctx.lineTo(x, cy + R);
    ctx.stroke();
  }
  for (let i = 1; i < ROWS; i++) {
    const y = cy + (i * SECTOR - WORLD_H / 2) * scale;
    ctx.beginPath();
    ctx.moveTo(cx - R, y);
    ctx.lineTo(cx + R, y);
    ctx.stroke();
  }

  // Radiation zones.
  ctx.fillStyle = 'rgba(255,80,100,0.16)';
  for (const z of state.radZones) {
    ctx.beginPath();
    ctx.arc(toX(z.x), toY(z.y), z.r * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Base marker.
  const base = state.sites.find((s) => s.isBase);
  if (base) {
    ctx.fillStyle = C.teal;
    ctx.save();
    ctx.translate(toX(base.x), toY(base.y));
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }

  // Discovered sites and seen anomalies.
  for (const s of state.sites) {
    if (!s.discovered) continue;
    ctx.fillStyle = s.isBase ? C.teal : s.kind === 'planet' ? C.violet : s.kind === 'derelict' ? C.amber : C.cyan;
    ctx.beginPath();
    ctx.arc(toX(s.x), toY(s.y), s.isBase ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of state.sites) {
    for (const a of s.anomalies) {
      if (a.taken || !a.seen) continue;
      ctx.fillStyle = a.kind === 'shard' ? '#8ff2ff' : a.kind === 'cache' ? '#ffd98a' : '#c9a8ff';
      ctx.save();
      ctx.translate(toX(a.x), toY(a.y));
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
      ctx.restore();
    }
  }

  // Ship.
  const sx = toX(state.ship.x);
  const sy = toY(state.ship.y);
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(state.ship.angle);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
  text(ctx, 'RADAR', cx, cy - R - 8, 10, C.dim, 'center');
}
