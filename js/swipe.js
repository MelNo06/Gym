// Swipe from right to left to delete. A short swipe leaves a red Delete button standing at the right edge,
// a long one deletes at once. Works on any row or card.
import { h } from './util.js';

const OPEN = 92;                  // width of the resting Delete button
let current = null;               // the one row that is open right now

export const closeSwipe = () => current?.();
// Touching anything else puts an open row back.
document.addEventListener('pointerdown', e => { if (current && !current.el.contains(e.target)) current(); }, true);

/**
 * Wrap `front` so it can be swiped away.
 * onDelete() may return a promise; when it resolves to false (the user said no), the row slides back.
 * skip: selector of inner parts that must not start a swipe.
 */
export function swipeable(front, onDelete, { cls = '', skip = '' } = {}) {
  const btn = h('button', { class: 'swipe-del', tabindex: '-1', 'aria-hidden': 'true', onclick: e => { e.stopPropagation(); go(); } }, h('span', null, 'Delete'));
  const el = h('div', { class: 'swipe ' + cls }, front, btn);
  let x = 0, start = null, dragging = false, quiet = 0;

  const paint = (v, smooth) => {
    x = v;
    el.classList.toggle('smooth', !!smooth);
    el.classList.toggle('moved', v < 0 || !!smooth);
    front.style.transform = v ? `translateX(${v}px)` : '';
    btn.style.width = Math.max(0, -v) + 'px';
  };
  const rest = () => {
    if (current === close) current = null;
    paint(0, true);
    setTimeout(() => { if (!x) el.classList.remove('moved', 'smooth', 'far'); }, 220);
  };
  const close = Object.assign(() => rest(), { el });
  const open = () => { if (current && current !== close) current(); current = close; paint(-OPEN, true); };
  async function go() {
    if (current === close) current = null;
    paint(-el.offsetWidth, true);
    await new Promise(r => setTimeout(r, 170));
    if (await onDelete() === false) { rest(); return; }
  }

  el.addEventListener('pointerdown', e => {
    if (e.button || start || (skip && e.target.closest(skip)) || e.target.closest('.swipe-del')) return;
    if (e.target.closest('.swipe') !== el) return;            // a swipeable row inside this card handles itself
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, from: x, t: e.timeStamp };
    dragging = false;
  });
  el.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (dx > 0 && !start.from) { start = null; return; }
      dragging = true;
      document.activeElement?.blur?.();
      try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      if (current && current !== close) current();
    }
    paint(Math.min(0, start.from + dx), false);
    el.classList.toggle('far', -x > el.offsetWidth * .55);
  });
  const end = e => {
    if (!start || e.pointerId !== start.id) return;
    const s0 = start; start = null;
    if (!dragging) return;
    dragging = false; quiet = Date.now() + 350;               // the click that follows a swipe is not a tap
    if (e.type === 'pointercancel') return s0.from ? open() : rest();
    const v = (e.clientX - s0.x) / Math.max(1, e.timeStamp - s0.t);          // px per ms, negative = leftwards
    if (-x > el.offsetWidth * .55) go();
    else if (-x > OPEN * .5 && !(v > .3) || (v < -.5 && -x > 24)) open();
    else rest();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('click', e => {
    if (e.target.closest('.swipe-del')) return;
    if (Date.now() < quiet) { e.stopPropagation(); e.preventDefault(); return; }
    if (x < 0) { e.stopPropagation(); e.preventDefault(); rest(); }
  }, true);
  return el;
}
