// Boot and the one loop for Kepler Drift. The world is a seeded 5x4-sector system; the shell
// moves between title, play, pause and end, owns the session upgrade rack and the Deep Survey
// unlock, and maps simulation events to WebAudio bleeps. Fixed 1/60 s steps, same as the kit.
//
// ?seed=N fixes the system. ?shot=start|play|end (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { STEP, UPGRADE_KEYS, UPGRADES, DEEP_BEST_KEY } from './config.js';
import { createWorld, step, EVENT_DAMAGE, EVENT_DOCK, EVENT_OVER, EVENT_PICKUP, EVENT_RAD, EVENT_SCAN, EVENT_SHARD, EVENT_BEACON, EVENT_WARP } from './world.js';
import {
  ACTION_CONFIRM, ACTION_DEEP, ACTION_INTERACT, ACTION_LOG, ACTION_PAUSE,
  ACTION_QUIT, ACTION_RESTART, ACTION_SCAN, createInput,
} from './input.js';
import { createRenderer } from './render.js';
import { endInfo, stageShot } from './shots.js';
import { sfx, unlockAudio } from './audio.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const baseSeed = Number.isInteger(seedParam) ? seedParam >>> 0 : (Math.random() * 4294967296) >>> 0;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);

// ---- session state (upgrades and the Deep Survey unlock live for the visit; the deep best
// score persists in localStorage) ----
const upgrades = { tank: 0, scan: 0, hull: 0, ion: 0, nav: 0 };
let missions = 0;
let deepBest = readBest();
let deepUnlocked = false;
try {
  deepUnlocked = window.localStorage.getItem('kepler-drift-deep-unlocked') === '1';
} catch { /* storage off */ }

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(DEEP_BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}
function saveBest(v) {
  try { window.localStorage.setItem(DEEP_BEST_KEY, String(v)); } catch { /* ignore */ }
}
function saveUnlocked() {
  try { window.localStorage.setItem('kepler-drift-deep-unlocked', '1'); } catch { /* ignore */ }
}

// ---- the run ----
let world = null;
let screen = 'title';
let logOpen = false;
let endData = null; // info for drawEnd
let choices = null; // upgrade keys offered on the end screen
let mode = 'campaign'; // 'campaign' | 'deep'
let pendingScan = false;
let pendingInteract = false;
let beepTimer = 0;

function missionSeed() {
  return (baseSeed + missions * 7919) >>> 0;
}

function newWorld(m) {
  mode = m;
  world = createWorld(missionSeed(), { mode: m, upgrades });
  missions++;
}

function startMission(m = 'campaign') {
  newWorld(m);
  screen = 'play';
  logOpen = false;
  endData = null;
  choices = null;
  announce(m === 'deep'
    ? 'Deep Survey. Recover shards until the fuel or the hull gives out.'
    : 'Playing. Recover five data shards and return to Meridian Anchorage.');
}

function backToTitle() {
  mode = 'campaign';
  world = createWorld(missionSeed(), { mode: 'campaign', upgrades });
  screen = 'title';
  logOpen = false;
  endData = null;
  choices = null;
}

function finishRun() {
  const s = world.state;
  screen = 'end';
  logOpen = false;
  if (s.mode === 'deep') {
    if (s.score > deepBest) {
      deepBest = s.score;
      saveBest(deepBest);
    }
    endData = endInfo(s, { best: deepBest, upgrades, deepUnlocked });
    choices = null;
  } else {
    if (s.over === 'win' && !deepUnlocked) {
      deepUnlocked = true;
      saveUnlocked();
    }
    // Three distinct upgrade offers, rolled fresh each mission end.
    const pool = [...UPGRADE_KEYS];
    choices = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const j = Math.floor(Math.random() * pool.length);
      choices.push(pool.splice(j, 1)[0]);
    }
    endData = endInfo(s, { choices, upgrades, deepUnlocked });
  }
  announce(screen === 'end' ? `Run over: ${s.over}.` : '');
}

function announce(message) {
  if (message) status.textContent = message;
}

// Upgrade digits are handled here (the input module only queues named actions).
window.addEventListener('keydown', (event) => {
  unlockAudio();
  if (screen !== 'end' || !choices || !endData || endData.mode === 'deep') return;
  const n = Number.parseInt(event.key, 10);
  if (n >= 1 && n <= 3) {
    const key = choices[n - 1];
    upgrades[key] = (upgrades[key] || 0) + 1;
    announce(`${UPGRADES[key].name} installed.`);
    startMission('campaign');
  } else if (event.key === '0' || event.code === 'Enter') {
    startMission('campaign');
  }
});

function handleEvents(events) {
  const s = world.state;
  if (events & EVENT_SCAN) sfx.scan();
  if (events & EVENT_WARP) sfx.warp();
  if (events & EVENT_SHARD) sfx.shard();
  else if (events & EVENT_PICKUP) sfx.pickup();
  else if (events & EVENT_BEACON) sfx.pickup();
  if (events & EVENT_DOCK) sfx.dock();
  if (events & EVENT_DAMAGE) sfx.damage();
  if (events & EVENT_RAD) sfx.beep();
  if (events & EVENT_OVER) {
    if (s.over === 'win') sfx.win();
    else sfx.lose();
    finishRun();
  }
}

function stepOnce(input) {
  const s = world.state;
  const merged = { ...input.read() };
  if (pendingScan) { merged.scan = true; pendingScan = false; }
  if (pendingInteract) { merged.interact = true; pendingInteract = false; }
  const events = step(s, STEP, merged);
  handleEvents(events);
  // Low-fuel warning beep, roughly once a second under a quarter tank.
  beepTimer -= STEP;
  if (beepTimer <= 0) {
    if (s.fuel < s.maxFuel * 0.22 && !s.over) {
      sfx.beep();
      beepTimer = 1.1;
    } else {
      beepTimer = 0.25;
    }
  }
}

function runShot(name) {
  const staged = stageShot(name, baseSeed);
  world = staged.world;
  screen = staged.screen;
  endData = staged.end || null;
  logOpen = false;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, screen, {
      deepBest,
      deepUnlocked,
      end: endData,
      logOpen,
      upgrades,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  newWorld('campaign');
  screen = 'title';
  let accumulator = 0;
  let last = performance.now();

  function handleActions(actions) {
    if (screen === 'title') {
      if (actions & ACTION_CONFIRM) startMission('campaign');
      return;
    }
    if (screen === 'play') {
      if (actions & ACTION_PAUSE) {
        screen = 'pause';
        announce('Paused.');
      } else if (actions & ACTION_SCAN) pendingScan = true;
      else if (actions & ACTION_INTERACT) pendingInteract = true;
      else if (actions & ACTION_LOG) logOpen = !logOpen;
      return;
    }
    if (screen === 'pause') {
      if (actions & ACTION_PAUSE || actions & ACTION_CONFIRM) {
        screen = 'play';
        announce('Playing.');
      } else if (actions & ACTION_RESTART) {
        startMission(mode);
      } else if (actions & ACTION_QUIT) {
        backToTitle();
      }
      return;
    }
    if (screen === 'end') {
      if (endData && endData.mode === 'deep') {
        if (actions & ACTION_CONFIRM || actions & ACTION_RESTART) startMission('deep');
        else if (actions & ACTION_QUIT) backToTitle();
      } else {
        if (actions & ACTION_DEEP && deepUnlocked) startMission('deep');
        else if (actions & ACTION_QUIT) backToTitle();
        // Digit picks are handled by the dedicated keydown listener above.
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    handleActions(actions);

    if (screen === 'play') {
      while (accumulator >= STEP) {
        stepOnce(input);
        accumulator -= STEP;
        if (world.state.over) break;
      }
      if (world.state.over && screen === 'play') finishRun();
    } else if (screen === 'title') {
      // Idle the world on the title so the system breathes behind the menu.
      while (accumulator >= STEP) {
        step(world.state, STEP, { thrust: false, damp: false, rotate: 0, scan: false, interact: false });
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }

    renderer.draw(world.state, screen, {
      deepBest,
      deepUnlocked,
      end: endData,
      logOpen,
      upgrades,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') {
      screen = 'pause';
      announce('Paused.');
    }
  });

  announce('Kepler Drift. Press Enter to launch.');
  requestAnimationFrame(frame);
}

// Debug/testing handle.
window.__game = {
  get state() { return world ? world.state : null; },
  get screen() { return screen; },
  get upgrades() { return upgrades; },
  startMission,
  backToTitle,
};

if (shot) runShot(shot);
else runGame();
