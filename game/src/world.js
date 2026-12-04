// The simulation: a seeded star system of 5 x 4 sectors holding named sites (planets, stations,
// derelicts), anomalies (data shards, wreck caches, signal beacons), asteroids and radiation
// zones. The ship has inertia: thrust, turn, damp, scan pulses and E-to-collect. The campaign
// wants SHARDS_NEEDED data shards recovered and a return to base before fuel, hull or the
// mission clock runs out; Deep Survey is the endless variant that keeps seeding shards.
//
// step() is pure simulation: it takes a fixed dt and the sampled input and returns an event
// bitmask the shell maps to sound and speech. All randomness at runtime comes from state.rand,
// a stream separate from generation, so a seed replays exactly.

import {
  BASE_R, COLS, DOCK_R, DAMP_ACCEL, DEEP_SPAWN_EVERY, DRAG, FUEL_DAMP,
  FUEL_SCAN, FUEL_THRUST, IFRAME_TIME, INTERACT_R, MAX_SPEED, MISSION_TIME, RAD_DPS,
  ROWS, SCAN_BASE, SCAN_COOLDOWN, SCAN_TIME, SECTOR, SECTOR_NAMES, SECTOR_TINT,
  SECTOR_TYPES, SHIP_R, SHARDS_NEEDED, START_FUEL, START_HULL, THRUST, TURN_RATE,
  UPGRADE_KEYS, WORLD_H, WORLD_W,
} from './config.js';
import { ANOMALY_LORE, RADIO, SITE_LORE } from './lore.js';
import { clamp, createRandom, dist2, hash2 } from './random.js';

// Events returned by step(), as bit flags.
export const EVENT_DAMAGE = 1;
export const EVENT_PICKUP = 2;
export const EVENT_SHARD = 4;
export const EVENT_DOCK = 8;
export const EVENT_SCAN = 16;
export const EVENT_OVER = 32;
export const EVENT_BEACON = 128;
export const EVENT_RAD = 256;
export const EVENT_WARP = 512;

// Site kinds and their render/anomaly rules.
export const SITE_TYPES = {
  base: { label: 'Anchorage', color: '#7fe7c4' },
  station: { label: 'Station', color: '#9fd8ff' },
  planet: { label: 'Planet', color: '#c9b8ff' },
  derelict: { label: 'Derelict', color: '#ffb37f' },
};

// Planet palettes by world type.
const PLANET_LOOK = {
  ice: { body: '#a8dcf5', shade: '#3d7ea6', ring: null, kind: 'ice' },
  lava: { body: '#ff8a4d', shade: '#8a2f16', ring: null, kind: 'lava' },
  gas: { body: '#e6b8ff', shade: '#7a4d9e', ring: '#d8c8ff', kind: 'gas' },
  ruins: { body: '#8f86e8', shade: '#3c3a72', ring: null, kind: 'ruins' },
  verdant: { body: '#7fd8a4', shade: '#2e6b4a', ring: null, kind: 'verdant' },
};

// The authored cast: name, kind, planet flavour. Positions are seeded.
const CAST = [
  { name: 'Vesper Ice', kind: 'planet', look: 'ice' },
  { name: 'Kestrel Relay', kind: 'station' },
  { name: 'Cindral', kind: 'planet', look: 'lava' },
  { name: 'Wreck of the ISV Candlewick', kind: 'derelict' },
  { name: 'Goliath Prime', kind: 'planet', look: 'gas' },
  { name: 'Far Haven Dock', kind: 'station' },
  { name: 'The Long Quiet', kind: 'derelict' },
  { name: 'Choir of Stones', kind: 'planet', look: 'ruins' },
  { name: 'Emberfall', kind: 'planet', look: 'lava' },
  { name: 'Pale King', kind: 'planet', look: 'gas' },
  { name: 'Derelict Mercy', kind: 'derelict' },
  { name: 'Threnody', kind: 'planet', look: 'ice' },
  { name: 'The Cartographer', kind: 'derelict' },
  { name: 'Anchor\u2019s Psalm', kind: 'planet', look: 'verdant' },
  { name: 'Hollow Saint', kind: 'derelict' },
];

const BASE_SITE = {
  name: 'Meridian Anchorage', kind: 'base',
  lore: 'Home. Meridian Anchorage was raised around the first relay Earth ever heard from the Drift. Venn runs survey control from its crowded ops deck, and the drydock still smells of ozone and old coffee.',
};

export function sectorIndex(x, y) {
  const c = clamp(Math.floor(x / SECTOR), 0, COLS - 1);
  const r = clamp(Math.floor(y / SECTOR), 0, ROWS - 1);
  return r * COLS + c;
}

export function sectorAt(x, y) {
  const idx = sectorIndex(x, y);
  return { idx, name: SECTOR_NAMES[idx], type: SECTOR_TYPES[idx % SECTOR_TYPES.length] };
}

export function sectorTint(x, y) {
  return SECTOR_TINT[sectorAt(x, y).type];
}

function applyUpgrades(state) {
  const up = state.upgrades;
  state.maxFuel = Math.round(START_FUEL * (1 + 0.25 * (up.tank || 0)));
  state.maxHull = START_HULL + 25 * (up.hull || 0);
  state.scanRadius = SCAN_BASE * (1 + 0.2 * (up.scan || 0));
  state.thrustFuel = FUEL_THRUST * Math.max(0.6, 1 - 0.2 * (up.ion || 0));
  state.missionTime = MISSION_TIME + 90 * (up.nav || 0);
}

/** Create a fresh run. opts: { mode: 'campaign'|'deep', upgrades: {tank,scan,hull,ion,nav} }. */
export function createWorld(seed, opts = {}) {
  const mode = opts.mode === 'deep' ? 'deep' : 'campaign';
  const upgrades = { tank: 0, scan: 0, hull: 0, ion: 0, nav: 0 };
  for (const k of UPGRADE_KEYS) if (opts.upgrades && opts.upgrades[k]) upgrades[k] = opts.upgrades[k];

  const rand = createRandom(seed >>> 0);
  const state = {
    seed: seed >>> 0,
    mode,
    upgrades,
    rand: createRandom((seed ^ 0x9e3779b9) >>> 0),
    t: 0,
    fuel: 0,
    maxFuel: START_FUEL,
    hull: 0,
    maxHull: START_HULL,
    shards: 0,
    shardsNeeded: SHARDS_NEEDED,
    score: 0,
    missionTime: MISSION_TIME,
    over: null, // 'win' | 'fuel' | 'hull' | 'time'
    ship: { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2 },
    camX: 0,
    camY: 0,
    sites: [],
    rocks: [],
    radZones: [],
    anomalies: [],
    particles: [],
    texts: [],
    rings: [],
    radio: [],
    log: [],
    discovered: new Set(),
    scanCooldown: 0,
    iframes: 0,
    shake: 0,
    flash: 0,
    radWarned: false,
    lowFuelBeep: 0,
    dockCooldown: 0,
    thrusting: false,
    deepTimer: 0,
    stats: { scans: 0, pickups: 0, docks: 0, distance: 0, damageTaken: 0, beacons: 0 },
    sector: null,
    beaconPulse: 0,
  };

  generate(state, rand);
  applyUpgrades(state);
  // Launch topped off; plating patches the hull.
  state.fuel = state.maxFuel;
  state.hull = state.maxHull;
  state.camX = state.ship.x;
  state.camY = state.ship.y;
  state.sector = sectorAt(state.ship.x, state.ship.y);
  return { state, step };
}

// ---------------------------------------------------------------- generation

function generate(state, rand) {
  const w = state;

  // Sector types: a shuffled fixed multiset so every map has all five flavours.
  const types = [];
  const counts = { deep: 7, ice: 4, ember: 4, gloam: 3, verdant: 2 };
  for (const k of Object.keys(counts)) for (let i = 0; i < counts[k]; i++) types.push(k);
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  state.sectorTypes = types;

  const cx = WORLD_W / 2;
  const cy = WORLD_H / 2;
  const baseSector = sectorIndex(cx, cy);

  // Base first, at the exact centre of the map.
  w.sites.push(makeSite(BASE_SITE.name, 'base', cx, cy, { isBase: true, radius: 120 }));

  // Shuffle free sector indices, then seat the cast one per sector.
  const free = [];
  for (let i = 0; i < COLS * ROWS; i++) if (i !== baseSector) free.push(i);
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }

  const used = [makeXY(cx, cy)];
  CAST.forEach((entry, i) => {
    const idx = free[i % free.length];
    const sx = (idx % COLS) * SECTOR;
    const sy = Math.floor(idx / COLS) * SECTOR;
    let x = 0;
    let y = 0;
    let tries = 0;
    do {
      x = sx + rand.range(360, SECTOR - 360);
      y = sy + rand.range(360, SECTOR - 360);
      tries++;
    } while (tries < 60 && used.some(([ux, uy]) => dist2(x, y, ux, uy) < 620 * 620));
    used.push([x, y]);
    const site = makeSite(entry.name, entry.kind, x, y, {
      look: entry.look || null,
      radius: entry.kind === 'planet' ? rand.range(90, 150) : entry.kind === 'derelict' ? rand.range(60, 90) : 46,
    });
    w.sites.push(site);
  });

  // Which sites hold the shards: five spaced picks among the non-base sites.
  const eligible = w.sites.filter((s) => !s.isBase);
  const shardPick = new Set();
  for (let i = 0; i < SHARDS_NEEDED; i++) {
    const idx = Math.floor(((i + 0.5) / SHARDS_NEEDED) * eligible.length);
    shardPick.add(eligible[idx].id);
  }

  // Anomalies: a shard on each picked site, a cache on every derelict plus one station,
  // beacons on a spread of the rest.
  let cacheStationDone = false;
  eligible.forEach((site, i) => {
    if (shardPick.has(site.id)) {
      site.anomalies.push(makeAnomaly(site, 'shard'));
    } else if (site.kind === 'derelict' || (site.kind === 'station' && !cacheStationDone && i % 2 === 0)) {
      if (site.kind === 'station') cacheStationDone = true;
      site.anomalies.push(makeAnomaly(site, 'cache'));
    }
    if (i % 4 === 1 && !site.anomalies.some((a) => a.kind === 'beacon')) {
      site.anomalies.push(makeAnomaly(site, 'beacon'));
    }
  });

  // Asteroid fields: a seeded handful per sector, kept clear of sites.
  for (let idx = 0; idx < COLS * ROWS; idx++) {
    const sx = (idx % COLS) * SECTOR;
    const sy = Math.floor(idx / COLS) * SECTOR;
    const n = rand.int(5, 10);
    for (let i = 0; i < n; i++) {
      const x = sx + rand.range(120, SECTOR - 120);
      const y = sy + rand.range(120, SECTOR - 120);
      if (w.sites.some((s) => dist2(x, y, s.x, s.y) < (s.radius + 320) ** 2)) continue;
      const r = rand.range(18, 85);
      w.rocks.push({
        x, y,
        vx: rand.range(-9, 9), vy: rand.range(-9, 9),
        r, rot: rand.range(0, Math.PI * 2), vr: rand.range(-0.4, 0.4),
        verts: makeRockVerts(rand, 9 + rand.int(0, 5)),
        seen: false, dead: false,
      });
    }
  }

  // Radiation zones: ember and gloam sectors are the hot ones, plus a scatter elsewhere.
  const zoneCount = 8;
  for (let i = 0; i < zoneCount; i++) {
    let idx;
    if (i < 5) {
      const hot = [];
      for (let s = 0; s < COLS * ROWS; s++) if (s !== baseSector && ['ember', 'gloam', 'verdant'].includes(state.sectorTypes[s])) hot.push(s);
      idx = hot.length ? hot[rand.int(0, hot.length - 1)] : rand.int(0, COLS * ROWS - 1);
    } else {
      idx = rand.int(0, COLS * ROWS - 1);
    }
    if (idx === baseSector) idx = (idx + 1) % (COLS * ROWS);
    const sx = (idx % COLS) * SECTOR + SECTOR / 2;
    const sy = Math.floor(idx / COLS) * SECTOR + SECTOR / 2;
    const jx = rand.range(-SECTOR / 3, SECTOR / 3);
    const jy = rand.range(-SECTOR / 3, SECTOR / 3);
    const x = clamp(sx + jx, 200, WORLD_W - 200);
    const y = clamp(sy + jy, 200, WORLD_H - 200);
    if (dist2(x, y, cx, cy) < 1400 * 1400) continue;
    w.radZones.push({ x, y, r: rand.range(300, 540) });
  }

  // The ship starts just off the anchorage.
  w.ship.x = cx + 420;
  w.ship.y = cy - 260;
  pushRadio(state, RADIO.launch, 6);
}

function makeXY(x, y) {
  return [x, y];
}

function makeSite(name, kind, x, y, opts = {}) {
  const look = kind === 'planet' && opts.look ? PLANET_LOOK[opts.look] : null;
  return {
    id: `site-${name}`,
    name,
    kind,
    x, y,
    radius: opts.radius || (kind === 'planet' ? 110 : 60),
    isBase: !!opts.isBase,
    look,
    seed: Math.floor(hash2(x | 0, y | 0, 7) * 1e9),
    anomalies: [],
    discovered: false,
    dockCharges: kind === 'station' || kind === 'base' ? 2 : 0,
    dockCooldown: 0,
    lore: SITE_LORE[name] || null,
    phase: randPhase(x, y),
  };
}

function randPhase(x, y) {
  return hash2(x | 0, y | 0, 99) * Math.PI * 2;
}

function makeAnomaly(site, kind) {
  const ang = hash2(site.x | 0, site.y | 0, kind.length * 31) * Math.PI * 2;
  const d = site.radius + 130 + hash2(site.y | 0, site.x | 0, 5) * 160;
  return {
    id: `${site.id}:${kind}`,
    siteId: site.id,
    kind, // 'shard' | 'cache' | 'beacon'
    x: site.x + Math.cos(ang) * d,
    y: site.y + Math.sin(ang) * d,
    seen: false,
    taken: false,
    pulse: hash2(site.x | 0, site.y | 0, 11) * Math.PI * 2,
  };
}

function makeRockVerts(rand, n) {
  const verts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    verts.push({ a, k: rand.range(0.72, 1.28) });
  }
  return verts;
}

// ---------------------------------------------------------------- helpers

function pushRadio(state, text, ttl = 5) {
  state.radio.push({ text, ttl });
  if (state.radio.length > 4) state.radio.shift();
}

function spawnParticles(state, x, y, n, color, speed = 120, life = 0.7, size = 3) {
  for (let i = 0; i < n; i++) {
    const a = state.rand() * Math.PI * 2;
    const s = speed * (0.3 + state.rand() * 0.9);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      t: 0, life: life * (0.5 + state.rand() * 0.8),
      color, size: size * (0.6 + state.rand() * 0.8),
    });
  }
  if (state.particles.length > 700) state.particles.splice(0, state.particles.length - 700);
}

function addText(state, x, y, text, color = '#ffe9a8') {
  state.texts.push({ x, y, text, color, t: 0 });
}

function allAnomalies(state) {
  const out = [];
  for (const s of state.sites) for (const a of s.anomalies) if (!a.taken) out.push(a);
  return out;
}

function nearestAnomaly(state, x, y, r) {
  let best = null;
  let bd = r * r;
  for (const s of state.sites) {
    for (const a of s.anomalies) {
      if (a.taken || !a.seen) continue;
      const d = dist2(x, y, a.x, a.y);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
  }
  return best;
}

function nearestSite(state, x, y, kinds, r) {
  let best = null;
  let bd = r * r;
  for (const s of state.sites) {
    if (!kinds.includes(s.kind)) continue;
    const d = dist2(x, y, s.x, s.y);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

// ---------------------------------------------------------------- simulation step

export function step(state, dt, input) {
  let events = 0;
  const ship = state.ship;

  // Ambient updates always run, even after the run ends, so the end screen stays alive.
  state.t += dt;
  for (const p of state.particles) {
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.6 * dt;
    p.vy *= 1 - 1.6 * dt;
  }
  state.particles = state.particles.filter((p) => p.t < p.life);
  for (const t of state.texts) {
    t.t += dt;
    t.y -= 34 * dt;
  }
  state.texts = state.texts.filter((t) => t.t < 2.4);
  for (const r of state.rings) {
    r.t += dt;
    const k = Math.min(1, r.t / r.dur);
    r.r = r.max * (1 - Math.pow(1 - k, 3));
  }
  state.rings = state.rings.filter((r) => r.t < r.dur);
  for (const m of state.radio) m.ttl -= dt;
  state.radio = state.radio.filter((m) => m.ttl > 0);
  state.shake = Math.max(0, state.shake - dt * 26);
  state.flash = Math.max(0, state.flash - dt * 2.2);
  state.beaconPulse += dt;
  state.scanCooldown = Math.max(0, state.scanCooldown - dt);
  state.iframes = Math.max(0, state.iframes - dt);
  state.dockCooldown = Math.max(0, state.dockCooldown - dt);

  // Camera eases toward the ship.
  const k = 1 - Math.exp(-3.2 * dt);
  state.camX += (ship.x - state.camX) * k;
  state.camY += (ship.y - state.camY) * k;

  if (state.over) return events;

  const sec = sectorAt(ship.x, ship.y);
  if (!state.sector || state.sector.idx !== sec.idx) {
    state.sector = sec;
    if (state.stats.scans > 0 || state.stats.distance > 400) {
      // Crossing into a new sector is a small warp beat.
      state.rings.push({ x: ship.x, y: ship.y, r: 10, max: 900, t: 0, dur: 0.7, color: '#8fd0ff', warp: true });
      events |= EVENT_WARP;
    }
  }

  // ---- ship control ----
  ship.angle += input.rotate * TURN_RATE * dt;
  const fx = Math.cos(ship.angle);
  const fy = Math.sin(ship.angle);
  let fuelCost = 0;

  state.thrusting = !!(input.thrust && state.fuel > 0) && !state.over;
  if (input.thrust && state.fuel > 0) {
    ship.vx += fx * THRUST * dt;
    ship.vy += fy * THRUST * dt;
    fuelCost += state.thrustFuel;
    // Engine trail.
    const bx = ship.x - fx * SHIP_R;
    const by = ship.y - fy * SHIP_R;
    state.particles.push({
      x: bx + state.rand.range(-4, 4), y: by + state.rand.range(-4, 4),
      vx: -fx * 90 + state.rand.range(-25, 25), vy: -fy * 90 + state.rand.range(-25, 25),
      t: 0, life: 0.45 + state.rand() * 0.3, color: state.rand() < 0.5 ? '#6fd3ff' : '#ffb46a',
      size: 2.4 + state.rand() * 2,
    });
  }
  if (input.damp && state.fuel > 0) {
    const sp = Math.hypot(ship.vx, ship.vy);
    if (sp > 4) {
      const dec = Math.min(sp, DAMP_ACCEL * dt);
      ship.vx -= (ship.vx / sp) * dec;
      ship.vy -= (ship.vy / sp) * dec;
      fuelCost += FUEL_DAMP;
      state.particles.push({
        x: ship.x - fx * SHIP_R, y: ship.y - fy * SHIP_R,
        vx: -fx * 60 + state.rand.range(-15, 15), vy: -fy * 60 + state.rand.range(-15, 15),
        t: 0, life: 0.3, color: '#9fd8ff', size: 2,
      });
    }
  }
  state.fuel = Math.max(0, state.fuel - fuelCost * dt);

  // Passive drag and speed cap.
  const dragK = Math.max(0, 1 - DRAG * dt);
  ship.vx *= dragK;
  ship.vy *= dragK;
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > MAX_SPEED) {
    ship.vx = (ship.vx / sp) * MAX_SPEED;
    ship.vy = (ship.vy / sp) * MAX_SPEED;
  }
  ship.x = clamp(ship.x + ship.vx * dt, SHIP_R, WORLD_W - SHIP_R);
  ship.y = clamp(ship.y + ship.vy * dt, SHIP_R, WORLD_H - SHIP_R);
  state.stats.distance += Math.hypot(ship.vx, ship.vy) * dt;

  // ---- scan pulse ----
  if (input.scan && state.scanCooldown <= 0 && state.fuel >= FUEL_SCAN) {
    state.fuel -= FUEL_SCAN;
    state.scanCooldown = SCAN_COOLDOWN;
    state.stats.scans++;
    state.rings.push({
      x: ship.x, y: ship.y, r: 8, max: state.scanRadius, t: 0, dur: SCAN_TIME,
      color: '#7fe7ff',
    });
    if (state.stats.scans === 1) pushRadio(state, RADIO.firstScan, 5);
    else if (state.rand() < 0.3) pushRadio(state, RADIO.scanIdle, 3.5);
    events |= EVENT_SCAN;
  }
  // The expanding ring reveals what it touches.
  for (const ring of state.rings) {
    if (ring.warp) continue;
    const rr = ring.r;
    const rr2 = rr * rr;
    for (const s of state.sites) {
      if (!s.discovered && dist2(ring.x, ring.y, s.x, s.y) < rr2 + s.radius * s.radius) {
        discoverSite(state, s);
      }
    }
    for (const a of allAnomalies(state)) {
      if (!a.seen && dist2(ring.x, ring.y, a.x, a.y) < rr2) a.seen = true;
    }
    for (const rk of state.rocks) {
      if (!rk.seen && dist2(ring.x, ring.y, rk.x, rk.y) < (rr + rk.r) * (rr + rk.r)) rk.seen = true;
    }
  }

  // ---- interact: collect anomalies, dock at stations ----
  if (input.interact) {
    const anom = nearestAnomaly(state, ship.x, ship.y, INTERACT_R);
    if (anom) {
      collectAnomaly(state, anom);
      if (anom.kind === 'shard') events |= EVENT_SHARD;
      else if (anom.kind === 'cache') events |= EVENT_PICKUP;
      else events |= EVENT_BEACON;
    } else {
      const station = nearestSite(state, ship.x, ship.y, ['station'], DOCK_R);
      const base = nearestSite(state, ship.x, ship.y, ['base'], DOCK_R);
      const dock = station || (base && base.dockCharges > 0 ? base : null);
      if (dock && dock.dockCharges > 0 && state.dockCooldown <= 0) {
        dockAt(state, dock);
        events |= EVENT_DOCK;
      }
    }
  }

  // ---- proximity discovery (sites announce themselves when close) ----
  for (const s of state.sites) {
    if (!s.discovered && dist2(ship.x, ship.y, s.x, s.y) < 560 * 560) discoverSite(state, s);
  }
  // Anomalies also reveal themselves up close.
  for (const a of allAnomalies(state)) {
    if (!a.seen && dist2(ship.x, ship.y, a.x, a.y) < 240 * 240) a.seen = true;
  }

  // ---- hazards ----
  if (state.iframes <= 0) {
    for (const rk of state.rocks) {
      const rr = rk.r + SHIP_R;
      if (dist2(ship.x, ship.y, rk.x, rk.y) < rr * rr) {
        const dmg = Math.round(state.rand.range(6, 16));
        state.hull -= dmg;
        state.stats.damageTaken += dmg;
        state.iframes = IFRAME_TIME;
        state.shake = 14;
        state.flash = 0.8;
        const nx = (ship.x - rk.x) / Math.max(1, Math.hypot(ship.x - rk.x, ship.y - rk.y));
        const ny = (ship.y - rk.y) / Math.max(1, Math.hypot(ship.x - rk.x, ship.y - rk.y));
        ship.vx += nx * 190;
        ship.vy += ny * 190;
        spawnParticles(state, ship.x, ship.y, 26, '#ff9a5c', 220, 0.8, 3.5);
        rk.vx -= nx * 30;
        rk.vy -= ny * 30;
        rk.x += nx * 14;
        rk.y += ny * 14;
        pushRadio(state, RADIO.damage, 4);
        events |= EVENT_DAMAGE;
        break;
      }
    }
  }

  let inRad = false;
  for (const z of state.radZones) {
    if (dist2(ship.x, ship.y, z.x, z.y) < z.r * z.r) {
      inRad = true;
      break;
    }
  }
  if (inRad) {
    state.hull -= RAD_DPS * dt;
    state.flash = Math.max(state.flash, 0.35);
    if (!state.radWarned) {
      state.radWarned = true;
      pushRadio(state, RADIO.radiation, 5);
      events |= EVENT_RAD;
    }
  } else {
    state.radWarned = false;
  }

  // ---- end conditions ----
  if (state.hull <= 0) {
    state.hull = 0;
    state.over = 'hull';
    state.shake = 26;
    state.flash = 1;
    spawnParticles(state, ship.x, ship.y, 90, '#ffb46a', 320, 1.4, 4);
    spawnParticles(state, ship.x, ship.y, 50, '#7fe7ff', 200, 1.1, 3);
    pushRadio(state, RADIO.hullLost, 8);
    events |= EVENT_OVER;
  } else if (state.fuel <= 0) {
    state.over = 'fuel';
    pushRadio(state, RADIO.fuelOut, 8);
    events |= EVENT_OVER;
  } else if (state.mode === 'campaign' && state.t >= state.missionTime) {
    state.over = 'time';
    pushRadio(state, RADIO.timeUp, 8);
    events |= EVENT_OVER;
  } else if (state.mode === 'campaign' && state.shards >= state.shardsNeeded) {
    const base = state.sites.find((s) => s.isBase);
    if (dist2(ship.x, ship.y, base.x, base.y) < BASE_R * BASE_R) {
      state.over = 'win';
      state.score = state.shards * 1000 + Math.round(state.fuel * 4) + Math.round((state.missionTime - state.t) * 2);
      pushRadio(state, RADIO.win, 10);
      spawnParticles(state, ship.x, ship.y, 70, '#ffe9a8', 260, 1.3, 3.5);
      events |= EVENT_OVER;
    }
  }

  // Deep Survey: keep the shards coming until fuel or hull fails.
  if (state.mode === 'deep' && !state.over) {
    state.deepTimer += dt;
    if (state.deepTimer >= DEEP_SPAWN_EVERY) {
      state.deepTimer = 0;
      spawnDeepShard(state);
    }
    state.score = state.shards * 100 + Math.floor(state.t / 15);
  }

  return events;
}

function discoverSite(state, site) {
  if (site.discovered) return;
  site.discovered = true;
  state.discovered.add(site.id);
  state.log.unshift({
    name: site.name,
    kind: site.kind,
    text: site.lore || `${SITE_TYPES[site.kind].label} logged by the survey array.`,
    t: state.t,
  });
  if (state.log.length > 40) state.log.pop();
}

function collectAnomaly(state, a) {
  a.taken = true;
  const site = state.sites.find((s) => s.id === a.siteId);
  const label = { shard: 'Data Shard', cache: 'Wreck Cache', beacon: 'Signal Beacon' }[a.kind];
  state.log.unshift({
    name: label,
    kind: 'anomaly',
    text: `${site ? site.name : 'Deep space'}: ${ANOMALY_LORE[a.kind]}`,
    t: state.t,
  });
  if (state.log.length > 40) state.log.pop();
  if (a.kind === 'shard') {
    state.shards++;
    state.stats.pickups++;
    addText(state, a.x, a.y - 20, '+ DATA SHARD', '#8ff2ff');
    spawnParticles(state, a.x, a.y, 22, '#8ff2ff', 160, 0.8, 3);
    pushRadio(state, RADIO.shard(state.shards, state.shardsNeeded), 5);
    // Beacon sites point at the shards: collecting one pings the log.
    if (site) discoverSite(state, site);
  } else if (a.kind === 'cache') {
    state.fuel = Math.min(state.maxFuel, state.fuel + state.maxFuel * 0.35);
    state.hull = Math.min(state.maxHull, state.hull + 25);
    state.stats.pickups++;
    addText(state, a.x, a.y - 20, '+ SUPPLIES', '#ffd98a');
    spawnParticles(state, a.x, a.y, 18, '#ffd98a', 140, 0.7, 3);
    pushRadio(state, RADIO.cache, 5);
  } else {
    state.stats.beacons++;
    // A beacon reveals every anomaly in its sector and logs its lore.
    const sec = sectorIndex(a.x, a.y);
    for (const s of state.sites) {
      for (const b of s.anomalies) {
        if (!b.taken && sectorIndex(b.x, b.y) === sec) b.seen = true;
      }
    }
    addText(state, a.x, a.y - 20, 'SIGNAL TRACED', '#c9a8ff');
    spawnParticles(state, a.x, a.y, 26, '#c9a8ff', 180, 0.9, 3);
    pushRadio(state, RADIO.beacon, 6);
    if (site) discoverSite(state, site);
  }
}

function dockAt(state, site) {
  site.dockCharges--;
  site.dockCooldown = 45;
  state.dockCooldown = 45;
  state.stats.docks++;
  state.fuel = Math.min(state.maxFuel, state.fuel + state.maxFuel * 0.4);
  state.hull = Math.min(state.maxHull, state.hull + 30);
  addText(state, state.ship.x, state.ship.y - 30, 'DOCKED: RESUPPLIED', '#7fe7c4');
  spawnParticles(state, state.ship.x, state.ship.y, 30, '#7fe7c4', 150, 0.9, 3);
  pushRadio(state, RADIO.dock(site.name), 5);
}

function spawnDeepShard(state) {
  // Deep Survey: a fresh shard orbits a random site that does not already hold one.
  const candidates = state.sites.filter((s) => {
    if (s.isBase) return false;
    return !s.anomalies.some((a) => !a.taken && a.kind === 'shard');
  });
  if (!candidates.length) return;
  const site = candidates[Math.floor(state.rand() * candidates.length)];
  const a = makeAnomaly(site, 'shard');
  a.seen = true;
  a.deep = true;
  site.anomalies.push(a);
  addText(state, a.x, a.y - 20, 'NEW SIGNAL', '#8ff2ff');
  pushRadio(state, RADIO.deepPing, 5);
}

/** Restart helper used by the shell and by screenshot staging. */
export function resetRun(world, opts = {}) {
  const fresh = createWorld(world.state.seed, {
    mode: opts.mode || world.state.mode,
    upgrades: world.state.upgrades,
  });
  return fresh;
}
