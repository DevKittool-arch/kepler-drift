// The screenshot scenes behind ?shot=start|play|end (&seed=N). Each stages the real simulation —
// the same world generation, physics and renderer — so a capture is a real frame of the game,
// and the same seed always produces the same frame.

import { createWorld, step } from './world.js';
import { RADIO } from './lore.js';
import { dist2 } from './random.js';

const IDLE = { thrust: false, damp: false, rotate: 0, scan: false, interact: false };

function run(world, seconds, input = IDLE) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) step(world.state, 1 / 60, input);
}

/** Build the info object drawEnd expects, from a finished state. */
export function endInfo(state, extra = {}) {
  return {
    t: state.t,
    mode: state.mode,
    over: state.over || 'win',
    shardsNeeded: state.shardsNeeded,
    stats: {
      shards: state.shards,
      shardsNeeded: state.shardsNeeded,
      sites: state.discovered.size,
      pickups: state.stats.pickups,
      beacons: state.stats.beacons,
      docks: state.stats.docks,
      scans: state.stats.scans,
      distance: state.stats.distance,
      damageTaken: state.stats.damageTaken,
      time: state.t,
    },
    score: state.score,
    best: extra.best || 0,
    choices: extra.choices || null,
    upgrades: extra.upgrades || {},
    deepUnlocked: !!extra.deepUnlocked,
  };
}

/**
 * Stage the named scene and return { world, screen, end } — world is the live {state, step}
 * pair, screen the shell state to draw, end the end-screen info when screen is 'end'.
 */
export function stageShot(name, seed) {
  const world = createWorld(seed >>> 0, { mode: 'campaign' });
  const s = world.state;

  if (name === 'play') {
    stagePlay(s);
    run(world, 1.6);
    return { world, screen: 'play' };
  }
  if (name === 'end') {
    stageEnd(s);
    run(world, 0.8);
    return { world, screen: 'end', end: endInfo(s, { deepUnlocked: true }) };
  }
  // 'start' and anything else: the title over a live system.
  run(world, 2.2);
  return { world, screen: 'title' };
}

function stagePlay(s) {
  // Park the ship beside a shard anomaly with a scan ring already expanding, some sites logged,
  // and the resource bars mid-mission.
  let target = null;
  for (const site of s.sites) {
    for (const a of site.anomalies) {
      if (a.kind === 'shard' && !target) target = { a, site };
    }
  }
  if (!target) {
    // Fall back to any anomaly.
    outer: for (const site of s.sites) {
      for (const a of site.anomalies) {
        if (!a.taken) { target = { a, site }; break outer; }
      }
    }
  }
  let logSite = null;
  if (target) {
    const { a, site } = target;
    logSite = site;
    site.discovered = true;
    s.discovered.add(site.id);
    // A second nearby site for the radar and the background.
    let second = null;
    let bd = Infinity;
    for (const o of s.sites) {
      if (o === site || o.isBase) continue;
      const d = dist2(o.x, o.y, site.x, site.y);
      if (d < bd) { bd = d; second = o; }
    }
    if (second) {
      second.discovered = true;
      s.discovered.add(second.id);
      for (const b of second.anomalies) b.seen = true;
    }
    // Ship hovers 480u from the anomaly, aimed at it.
    const dx = site.x - a.x;
    const dy = site.y - a.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    s.ship.x = a.x + (dx / d) * 520;
    s.ship.y = a.y + (dy / d) * 520;
    s.ship.angle = Math.atan2(a.y - s.ship.y, a.x - s.ship.x);
    s.ship.vx = -Math.cos(s.ship.angle) * 60;
    s.ship.vy = -Math.sin(s.ship.angle) * 60;
    a.seen = true;
    // A scan ring part-way out, plus a couple of particles for life.
    s.rings.push({ x: s.ship.x, y: s.ship.y, r: 260, max: s.scanRadius, t: 0.35, dur: 0.85, color: '#7fe7ff' });
    s.particles.push(
      { x: s.ship.x - 20, y: s.ship.y, vx: -80, vy: 10, t: 0, life: 0.6, color: '#6fd3ff', size: 3 },
      { x: s.ship.x - 26, y: s.ship.y + 6, vx: -90, vy: -8, t: 0, life: 0.5, color: '#ffb46a', size: 2.5 },
    );
    s.stats.scans = 3;
    s.stats.distance = 4200;
  }
  s.fuel = Math.round(s.maxFuel * 0.68);
  s.hull = Math.round(s.maxHull * 0.84);
  s.shards = 1;
  s.camX = s.ship.x;
  s.camY = s.ship.y;
  s.radio = [{ text: RADIO.shard(1, s.shardsNeeded), ttl: 8 }];
  if (logSite) s.log.unshift({ name: logSite.name, kind: logSite.kind, text: logSite.lore || '', t: s.t });
}

function stageEnd(s) {
  // A won mission, mid-celebration near the anchorage.
  const base = s.sites.find((x) => x.isBase);
  s.ship.x = base.x - 320;
  s.ship.y = base.y + 140;
  s.ship.angle = Math.atan2(base.y - s.ship.y, base.x - s.ship.x);
  s.ship.vx = 40;
  s.ship.vy = -20;
  s.over = 'win';
  s.shards = s.shardsNeeded;
  s.score = s.shards * 1000 + Math.round(s.fuel * 4) + 900;
  s.t = 342;
  s.missionTime = 480;
  s.fuel = 61;
  s.hull = 88;
  s.stats = { scans: 22, pickups: 9, docks: 3, distance: 38400, damageTaken: 41, beacons: 2 };
  s.camX = s.ship.x;
  s.camY = s.ship.y;
  // Mark a handful of sites discovered and anomalies seen so the radar reads busy.
  let n = 0;
  for (const site of s.sites) {
    if (site.isBase || n >= 6) continue;
    site.discovered = true;
    s.discovered.add(site.id);
    n++;
    for (const a of site.anomalies) if (n % 2 === 0) a.seen = true;
  }
  s.log.unshift({ name: base.name, kind: 'base', text: base.lore || '', t: s.t });
  s.radio = [{ text: RADIO.win, ttl: 9 }];
  // Celebration particles.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    s.particles.push({
      x: s.ship.x, y: s.ship.y,
      vx: Math.cos(a) * (90 + (i % 5) * 30), vy: Math.sin(a) * (90 + (i % 5) * 30),
      t: 0, life: 1.2, color: i % 3 === 0 ? '#ffe9a8' : '#8ff2ff', size: 3,
    });
  }
}
