// Canvas-drawn interface: title, pause and end screens, the discovery-log overlay and shared
// chrome (panels, headers, key hints). Everything is immediate-mode canvas text so the same
// code paints live play and the staged screenshot scenes.

import { UPGRADES, UPGRADE_KEYS } from './config.js';

export const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

const C = {
  bg: '#05070f',
  panel: 'rgba(8, 14, 26, 0.92)',
  edge: 'rgba(127, 231, 255, 0.25)',
  text: '#d7ecff',
  dim: '#6d84a3',
  cyan: '#7fe7ff',
  teal: '#7fe7c4',
  amber: '#ffd98a',
  red: '#ff7a6a',
  violet: '#c9a8ff',
};

export function text(ctx, str, x, y, size = 14, color = C.text, align = 'left', weight = '') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

export function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = C.panel;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  if (title) {
    text(ctx, title, x + 16, y + 26, 13, C.cyan);
    ctx.strokeStyle = 'rgba(127,231,255,0.15)';
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 36);
    ctx.lineTo(x + w - 12, y + 36);
    ctx.stroke();
  }
}

function dimScreen(ctx, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(3, 5, 12, ${alpha})`;
  ctx.fillRect(0, 0, w, h);
}

function blink(t, period = 1.1) {
  return (t % period) < period * 0.6;
}

/** Title screen. info: { t, seed, upgrades, deepBest, deepUnlocked } */
export function drawTitle(ctx, w, h, info) {
  dimScreen(ctx, w, h, 0.62);
  const cx = w / 2;

  // Big readable masthead.
  text(ctx, 'K E P L E R   D R I F T', cx, h * 0.2, Math.min(64, w * 0.068), C.cyan, 'center', 'bold');
  text(ctx, 'a deep-survey run · the signal is still out there', cx, h * 0.2 + 36, 15, C.dim, 'center');

  // Mission brief: the objective stated plainly, in a framed block.
  const bw = Math.min(620, w * 0.72);
  const bx = cx - bw / 2;
  const by = h * 0.31;
  panel(ctx, bx, by, bw, 92, 'MISSION BRIEF');
  text(ctx, '◆ RECOVER 5 DATA SHARDS at planets, stations & derelicts', cx, by + 56, 14, C.text, 'center');
  text(ctx, '◈ RETURN TO MERIDIAN ANCHORAGE — mind fuel, hull & the clock', cx, by + 78, 14, C.text, 'center');

  const py = h * 0.52;
  const lines = [
    ['W / \u2191', 'thrust'],
    ['A D / \u2190 \u2192', 'rotate'],
    ['S / \u2193', 'damp'],
    ['SPACE', 'scan pulse'],
    ['E', 'collect / dock'],
    ['TAB', 'discovery log'],
    ['ESC', 'pause'],
    ['MOUSE', 'confirm'],
  ];
  const colW = Math.min(150, w / 7);
  lines.forEach(([key, desc], i) => {
    const x = cx - (colW * 3.5) + (i % 4) * colW;
    const y = py + Math.floor(i / 4) * 46;
    text(ctx, key, x, y, 14, C.teal);
    text(ctx, desc, x, y + 19, 12, C.dim);
  });

  const owned = UPGRADE_KEYS.filter((k) => info.upgrades[k] > 0);
  if (owned.length) {
    text(ctx, 'installed upgrades:', cx, py + 128, 12, C.dim, 'center');
    owned.forEach((k, i) => {
      text(ctx, `${UPGRADES[k].name}${info.upgrades[k] > 1 ? ` x${info.upgrades[k]}` : ''}`, cx - 140 + i * 150, py + 148, 12, C.amber, 'center');
    });
  }

  if (info.deepBest > 0) {
    text(ctx, `deep survey best: ${info.deepBest}`, cx, py + (owned.length ? 176 : 152), 12, C.violet, 'center');
  }

  if (blink(info.t)) text(ctx, 'PRESS ENTER OR CLICK TO LAUNCH', cx, h * 0.8, 18, C.text, 'center', 'bold');
  text(ctx, `seed ${info.seed}`, cx, h * 0.88, 11, C.dim, 'center');
  text(ctx, '20 sectors · 5 sector flavours · every run is a new system', cx, h * 0.92, 12, C.dim, 'center');
}

/** Pause overlay. */
export function drawPause(ctx, w, h) {
  dimScreen(ctx, w, h, 0.6);
  const cx = w / 2;
  const cy = h / 2;
  panel(ctx, cx - 220, cy - 110, 440, 220, 'PAUSED');
  text(ctx, 'the Drift waits. it is patient; you should not be.', cx, cy - 40, 13, C.dim, 'center');
  text(ctx, 'ESC / P  resume', cx, cy + 6, 15, C.text, 'center');
  text(ctx, 'R  restart mission', cx, cy + 38, 15, C.text, 'center');
  text(ctx, 'Q  abandon to title', cx, cy + 70, 15, C.text, 'center');
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** End screen. info: { t, mode, over, stats, score, best, choices, chosen, deepUnlocked, upgrades } */
export function drawEnd(ctx, w, h, info) {
  dimScreen(ctx, w, h, 0.66);
  const cx = w / 2;

  if (info.mode === 'deep') {
    text(ctx, 'DEEP SURVEY COMPLETE', cx, h * 0.2, 30, C.violet, 'center', 'bold');
    text(ctx, `score ${info.score}   ·   best ${info.best}`, cx, h * 0.2 + 36, 16, C.text, 'center');
    text(ctx, `${info.stats.shards} shards recovered in ${fmtTime(info.stats.time)}`, cx, h * 0.2 + 62, 14, C.dim, 'center');
    if (blink(info.t)) text(ctx, 'ENTER — fly again      T — title', cx, h * 0.72, 15, C.text, 'center');
    return;
  }

  const title = info.over === 'win' ? 'MISSION COMPLETE' : 'MISSION FAILED';
  const color = info.over === 'win' ? C.teal : C.red;
  text(ctx, title, cx, h * 0.17, 34, color, 'center', 'bold');
  const reason = {
    fuel: 'out of fuel — the Drift keeps what it catches',
    hull: 'hull lost — the survey ends in debris',
    time: 'the window closed — the signal moved on',
    win: 'all five shards recovered; the signal is answered',
  }[info.over] || '';
  text(ctx, reason, cx, h * 0.17 + 32, 14, C.dim, 'center');

  // Stats block.
  const st = info.stats;
  const rows = [
    ['data shards', `${st.shards} / ${info.shardsNeeded}`],
    ['sites logged', `${st.sites}`],
    ['anomalies found', `${st.pickups}`],
    ['signal beacons', `${st.beacons}`],
    ['docks', `${st.docks}`],
    ['scans', `${st.scans}`],
    ['distance', `${Math.round(st.distance / 100) / 10}k u`],
    ['time', fmtTime(st.time)],
    ['score', `${info.score}`],
  ];
  const bx = cx - 190;
  const by = h * 0.3;
  panel(ctx, bx, by, 380, 40 + rows.length * 24, 'FLIGHT RECORD');
  rows.forEach(([k, v], i) => {
    text(ctx, k, bx + 24, by + 58 + i * 24, 13, C.dim);
    text(ctx, v, bx + 356, by + 58 + i * 24, 13, C.cyan, 'right');
  });

  // Upgrade choices: three cards.
  if (info.choices && info.choices.length === 3) {
    const cw = 200;
    const gap = 24;
    const total = cw * 3 + gap * 2;
    const x0 = cx - total / 2;
    const y0 = h * 0.62;
    text(ctx, 'CHOOSE AN UPGRADE — it installs for your next mission', cx, y0 - 18, 13, C.amber, 'center');
    info.choices.forEach((key, i) => {
      const x = x0 + i * (cw + gap);
      const up = UPGRADES[key];
      const owned = info.upgrades[key] || 0;
      panel(ctx, x, y0, cw, 108);
      text(ctx, `[${i + 1}]`, x + 14, y0 + 26, 15, C.teal, 'left', 'bold');
      text(ctx, up.name, x + 14, y0 + 52, 14, C.text, 'left', 'bold');
      wrapText(ctx, up.desc, x + 14, y0 + 72, cw - 28, 12, C.dim);
      if (owned > 0) text(ctx, `owned x${owned}`, x + cw - 14, y0 + 26, 11, C.violet, 'right');
    });
    text(ctx, '0 / ENTER — launch without an upgrade     D — deep survey (once unlocked)', cx, y0 + 140, 12, C.dim, 'center');
  }

  if (info.deepUnlocked && info.over === 'win' && !info.choices) {
    if (blink(info.t)) text(ctx, 'D — enter Deep Survey', cx, h * 0.88, 14, C.violet, 'center');
  }
}

function wrapText(ctx, str, x, y, maxW, size, color) {
  ctx.font = `${size}px ${FONT}`;
  const words = str.split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      text(ctx, line, x, yy, size, color);
      line = w;
      yy += size + 4;
    } else {
      line = test;
    }
  }
  if (line) text(ctx, line, x, yy, size, color);
}

/** Discovery-log overlay (Tab). */
export function drawLog(ctx, w, h, log) {
  dimScreen(ctx, w, h, 0.45);
  const pw = Math.min(560, w * 0.8);
  const ph = Math.min(560, h * 0.8);
  const px = (w - pw) / 2;
  const py = (h - ph) / 2;
  panel(ctx, px, py, pw, ph, 'DISCOVERY LOG — TAB TO CLOSE');
  const kindColor = { base: C.teal, station: C.cyan, planet: C.violet, derelict: C.amber, anomaly: '#8ff2ff' };
  let y = py + 52;
  const maxY = py + ph - 20;
  if (!log.length) text(ctx, 'nothing logged yet. fly closer, or sweep with SPACE.', px + 20, y + 10, 13, C.dim);
  for (const entry of log) {
    if (y > maxY) break;
    text(ctx, entry.name, px + 20, y, 13, kindColor[entry.kind] || C.text, 'left', 'bold');
    const kindLabel = { anomaly: 'ANOMALY' }[entry.kind] || entry.kind.toUpperCase();
    text(ctx, kindLabel, px + pw - 20, y, 10, C.dim, 'right');
    y += 18;
    // Wrap the lore to the panel width.
    ctx.font = `12px ${FONT}`;
    const words = entry.text.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > pw - 44 && line) {
        if (y > maxY) break;
        text(ctx, line, px + 24, y, 12, C.dim);
        y += 16;
        line = word;
      } else {
        line = test;
      }
    }
    if (line && y <= maxY) {
      text(ctx, line, px + 24, y, 12, C.dim);
      y += 16;
    }
    y += 10;
  }
}
