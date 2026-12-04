// Kepler Drift tuning: world shape, ship physics, objectives and the upgrade pool. Everything
// the simulation needs lives here so the feel can be tuned in one place.

export const STEP = 1 / 60;

// The system is a 5 x 4 grid of sectors; each is one screen-and-a-half across.
export const SECTOR = 2600;
export const COLS = 5;
export const ROWS = 4;
export const WORLD_W = COLS * SECTOR;
export const WORLD_H = ROWS * SECTOR;

// Campaign mission rules.
export const SHARDS_NEEDED = 5;
export const MISSION_TIME = 480; // seconds before the window closes
export const START_FUEL = 100;
export const START_HULL = 100;

// Ship.
export const SHIP_R = 14;
export const THRUST = 150; // acceleration while thrusting
export const TURN_RATE = 3.4; // radians per second
export const DRAG = 0.22; // passive velocity damping per second
export const DAMP_ACCEL = 260; // retro-burn deceleration while damping
export const MAX_SPEED = 460;
export const FUEL_THRUST = 3.4; // fuel per second of thrust
export const FUEL_DAMP = 1.2; // fuel per second of damping
export const FUEL_SCAN = 3; // fuel per scan pulse
export const SCAN_BASE = 720; // scan reveal radius in world units
export const SCAN_TIME = 0.85; // seconds for the pulse to reach full radius
export const SCAN_COOLDOWN = 1.4;
export const INTERACT_R = 170; // how close E must be to collect
export const DOCK_R = 240; // how close E must be to dock at a station
export const BASE_R = 260; // returning to base this close ends a won run

// Hazards.
export const ROCK_DAMAGE = [6, 16]; // hull damage range on asteroid hit
export const RAD_DPS = 7; // hull per second inside a radiation zone
export const IFRAME_TIME = 0.9; // invulnerability window after a hit

// Sector flavour: background tint and star density per sector type.
export const SECTOR_TYPES = ['deep', 'ice', 'ember', 'gloam', 'verdant'];
export const SECTOR_TINT = {
  deep: '#0a0e1c',
  ice: '#0a1420',
  ember: '#1a0d12',
  gloam: '#120e22',
  verdant: '#0a1614',
};

// The 20 sector names, row-major. Fixed so every seed reads the same map shell; the contents
// inside each sector are seeded.
export const SECTOR_NAMES = [
  'Umbra Shoals', 'The Long Dark', 'Cinder Verge', 'Pale Expanse', 'Meridian Approach',
  'Glass Shoals', 'Choir Deep', 'Emberward', 'Stillwater', 'Kestrel Drift',
  'The Ninth Bell', 'Vesper Reach', 'Ashen Choir', 'Threnody Fields', 'Anchor\u2019s Rest',
  'Hollow Crown', 'Gloaming', 'Red Lattice', 'Quiet March', 'The Cartographer',
];

// Upgrade pool for the end screen. Each pick is one of these; the same one can stack.
export const UPGRADES = {
  tank: { name: 'Aux Fuel Tank', desc: '+25% max fuel, refuelled on launch' },
  scan: { name: 'Scan Array', desc: '+20% scan radius' },
  hull: { name: 'Hull Plating', desc: '+25 max hull, patched on launch' },
  ion: { name: 'Ion Thrusters', desc: '-20% thrust fuel cost' },
  nav: { name: 'Nav Computer', desc: '+90s mission window' },
};
export const UPGRADE_KEYS = Object.keys(UPGRADES);

// Deep Survey (endless post-win mode).
export const DEEP_BEST_KEY = 'kepler-drift-deep-best';
export const DEEP_SPAWN_EVERY = 40; // seconds between new shard anomalies
