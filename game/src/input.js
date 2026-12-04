// Keyboard and pointer input. Held keys steer the ship; one-shot presses (scan, interact,
// pause, confirm, log) are queued as bit flags and taken once by the loop, so a press between
// two frames is never lost and never counted twice. Mouse click acts as confirm only.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;
export const ACTION_INTERACT = 8;
export const ACTION_LOG = 16;
export const ACTION_RESTART = 32;
export const ACTION_QUIT = 64;
export const ACTION_DEEP = 128;

const THRUST = new Set(['KeyW', 'ArrowUp']);
const DAMP = new Set(['KeyS', 'ArrowDown']);
const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const SCAN = new Set(['Space']);
const INTERACT = new Set(['KeyE']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['Escape', 'KeyP']);
const LOG = new Set(['Tab', 'KeyL']);
const RESTART = new Set(['KeyR']);
const QUIT = new Set(['KeyQ']);
const DEEP = new Set(['KeyD']);

export function createInput(target) {
  let thrust = false;
  let damp = false;
  let left = false;
  let right = false;
  let actions = 0;

  const set = (code, down) => {
    if (THRUST.has(code)) thrust = down;
    else if (DAMP.has(code)) damp = down;
    else if (LEFT.has(code)) left = down;
    else if (RIGHT.has(code)) right = down;
  };

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Tab') event.preventDefault();
    set(event.code, true);
    if (SCAN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (INTERACT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_INTERACT;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (LOG.has(event.code)) {
      if (!event.repeat) actions |= ACTION_LOG;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (QUIT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_QUIT;
    } else if (DEEP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_DEEP;
    }
    if (THRUST.has(event.code) || DAMP.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code) || SCAN.has(event.code) || INTERACT.has(event.code) || CONFIRM.has(event.code) || PAUSE.has(event.code) || LOG.has(event.code) || RESTART.has(event.code) || QUIT.has(event.code) || DEEP.has(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => set(event.code, false));
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    thrust = damp = left = right = false;
  });
  if (target) {
    target.addEventListener('pointerdown', () => {
      actions |= ACTION_CONFIRM;
    });
  }

  return {
    /** Steering for one step. */
    read() {
      return {
        thrust,
        damp,
        rotate: (right ? 1 : 0) - (left ? 1 : 0),
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
