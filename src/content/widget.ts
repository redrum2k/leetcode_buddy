import { blinkSvg, BLINK_CSS } from '@/companion/art';
import {
  INITIAL_STATE,
  IDLE_AFTER_MS,
  reduce,
  moodOf,
  lineOf,
  flashRemaining,
  type CompanionEvent,
  type CompanionState,
  type Mood,
} from '@/companion/mood';

// Blink on the LeetCode page. No framework: this runs on every leetcode.com
// page, so it is one host element, one shadow root and a handful of listeners.

const SIZE = 56;
const MARGIN = 10;
const POS_KEY = 'companionPosition';

/** Position as a fraction of the free space, so it survives window resizes. */
interface StoredPosition {
  x: number;
  y: number;
}

const DEFAULT_POSITION: StoredPosition = { x: 1, y: 0.82 };

const WIDGET_CSS = `
:host { all: initial; }
.wrap { position: fixed; left: 0; top: 0; width: ${SIZE}px; height: ${SIZE}px; z-index: 2147483000;
  font: 600 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; }
.blink { all: unset; box-sizing: border-box; display: block; width: ${SIZE}px; height: ${SIZE}px; cursor: grab;
  border-radius: 50%; touch-action: none; -webkit-tap-highlight-color: transparent;
  filter: drop-shadow(0 2px 5px rgba(0,0,0,.28)); transition: transform .16s ease; }
.blink:hover { transform: scale(1.07); }
.blink:active, .wrap.dragging .blink { cursor: grabbing; transform: scale(1.1); transition: none; }
.blink:focus-visible { outline: 3px solid #d6f45c; outline-offset: 2px; box-shadow: 0 0 0 6px #1c1e2e; }
.swap { animation: swap .18s ease-out; }
.bubble { position: absolute; top: 50%; width: max-content; max-width: 230px; padding: 8px 11px;
  background: #1c1e2e; color: #fff; border: 1px solid rgba(255,255,255,.28); border-radius: 12px;
  box-shadow: 0 6px 18px rgba(0,0,0,.3); cursor: pointer; opacity: 0; pointer-events: none;
  transform: translateY(-50%) scale(.94); transition: opacity .18s ease, transform .18s ease; }
.wrap[data-side="left"] .bubble { right: ${SIZE + 8}px; transform-origin: 100% 50%; }
.wrap[data-side="right"] .bubble { left: ${SIZE + 8}px; transform-origin: 0% 50%; }
.bubble.show { opacity: 1; pointer-events: auto; transform: translateY(-50%) scale(1); }
.wrap.dragging .bubble { opacity: 0; }
@keyframes swap { from { transform: scale(.86); } }
@media (prefers-reduced-motion: reduce) {
  .blink, .bubble { transition: none; }
  .swap { animation: none; }
}
`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface Companion {
  dispatch(event: CompanionEvent): void;
}

export function mountCompanion(opts: {
  onOpen: () => void;
  onIdleChange: (idle: boolean) => void;
}): Companion {
  const host = document.createElement('div');
  host.id = 'leetcode-buddy-companion';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = BLINK_CSS + WIDGET_CSS;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  const button = document.createElement('button');
  button.className = 'blink';
  button.type = 'button';
  button.title = 'Open LeetCode Buddy (drag or use arrow keys to move)';
  button.setAttribute('aria-label', 'Open LeetCode Buddy. Drag, or use the arrow keys, to move it.');
  wrap.append(bubble, button);
  shadow.append(style, wrap);
  document.body.appendChild(host);

  // ── Position ────────────────────────────────────────────────────────────────

  let pos: StoredPosition = DEFAULT_POSITION;

  function place(): void {
    const freeX = Math.max(0, window.innerWidth - SIZE - 2 * MARGIN);
    const freeY = Math.max(0, window.innerHeight - SIZE - 2 * MARGIN);
    const left = MARGIN + clamp(pos.x, 0, 1) * freeX;
    const top = MARGIN + clamp(pos.y, 0, 1) * freeY;
    wrap.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    // The bubble opens towards the middle of the window.
    wrap.dataset.side = left + SIZE / 2 > window.innerWidth / 2 ? 'left' : 'right';
  }

  function moveTo(left: number, top: number, save: boolean): void {
    const freeX = Math.max(1, window.innerWidth - SIZE - 2 * MARGIN);
    const freeY = Math.max(1, window.innerHeight - SIZE - 2 * MARGIN);
    pos = { x: clamp((left - MARGIN) / freeX, 0, 1), y: clamp((top - MARGIN) / freeY, 0, 1) };
    place();
    if (save) void chrome.storage.local.set({ [POS_KEY]: pos });
  }

  function currentLeftTop(): [number, number] {
    const r = wrap.getBoundingClientRect();
    return [r.left, r.top];
  }

  place();
  chrome.storage.local.get(POS_KEY).then((stored) => {
    const p = stored[POS_KEY] as StoredPosition | undefined;
    if (p && typeof p.x === 'number' && typeof p.y === 'number') {
      pos = p;
      place();
    }
  });

  let resizeQueued = false;
  window.addEventListener(
    'resize',
    () => {
      if (resizeQueued) return;
      resizeQueued = true;
      requestAnimationFrame(() => {
        resizeQueued = false;
        place();
      });
    },
    { passive: true },
  );

  // ── Drag, click, keyboard ───────────────────────────────────────────────────

  let drag: { id: number; dx: number; dy: number; sx: number; sy: number; moved: boolean } | null = null;
  let suppressClick = false;

  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const [left, top] = currentLeftTop();
    drag = { id: e.pointerId, dx: e.clientX - left, dy: e.clientY - top, sx: e.clientX, sy: e.clientY, moved: false };
    button.setPointerCapture(e.pointerId);
  });
  button.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
    drag.moved = true;
    wrap.classList.add('dragging');
    moveTo(e.clientX - drag.dx, e.clientY - drag.dy, false);
  });
  const endDrag = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      suppressClick = true;
      const [left, top] = currentLeftTop();
      moveTo(left, top, true);
    }
    wrap.classList.remove('dragging');
    drag = null;
  };
  button.addEventListener('pointerup', endDrag);
  button.addEventListener('pointercancel', endDrag);
  button.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    opts.onOpen();
  });
  button.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 64 : 16;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    const [left, top] = currentLeftTop();
    moveTo(left + d[0], top + d[1], true);
  });
  bubble.addEventListener('click', () => bubble.classList.remove('show'));

  // ── Mood ────────────────────────────────────────────────────────────────────

  let state: CompanionState = INITIAL_STATE;
  let shown: Mood | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  function render(): void {
    const now = Date.now();
    const mood = moodOf(state, now);
    if (mood !== shown) {
      shown = mood;
      button.innerHTML = blinkSvg(mood);
      button.classList.remove('swap');
      void button.offsetWidth; // restart the swap animation
      button.classList.add('swap');
    }
    // On the page Blink only speaks for moments, not for ongoing work.
    const remaining = flashRemaining(state, now);
    const line = remaining === null ? '' : lineOf(state, now);
    if (line) bubble.textContent = line;
    bubble.classList.toggle('show', line !== '');
    clearTimeout(flashTimer);
    if (remaining !== null) flashTimer = setTimeout(render, remaining + 20);
  }

  function dispatch(event: CompanionEvent): void {
    state = reduce(state, event, Date.now());
    render();
  }

  render();

  // ── Dozing ──────────────────────────────────────────────────────────────────
  // One timer, re-armed only when it fires; input handlers just store a number.

  let lastInput = Date.now();
  const onInput = () => {
    lastInput = Date.now();
    if (state.dozing) {
      dispatch({ type: 'activity' });
      opts.onIdleChange(false);
    }
  };
  window.addEventListener('pointerdown', onInput, { passive: true, capture: true });
  window.addEventListener('keydown', onInput, { passive: true, capture: true });

  const checkIdle = () => {
    const quietFor = Date.now() - lastInput;
    if (quietFor >= IDLE_AFTER_MS) {
      if (!state.dozing && !document.hidden) {
        dispatch({ type: 'idle' });
        opts.onIdleChange(true);
      }
      setTimeout(checkIdle, IDLE_AFTER_MS);
    } else {
      setTimeout(checkIdle, IDLE_AFTER_MS - quietFor);
    }
  };
  setTimeout(checkIdle, IDLE_AFTER_MS);

  return { dispatch };
}
