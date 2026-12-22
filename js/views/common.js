// Pieces shared by several screens.
import { h, icon, num, signed } from '../util.js';
import { S, save, exColor, exById, groupById, familyOf, familyColor } from '../store.js';
import { FAMILIES } from '../library.js';
import { shade, NEUTRAL } from '../colors.js';
import { calc, setText, PR_LABEL, RANGES, progress } from '../stats.js';
import { segmented } from '../ui.js';
import { mount, legend } from '../charts.js';

/** Dot for a gym. A gym has no colour of its own: it is a shade of `colorKey` (grey when no colour applies). */
export const gymDot = (g, colorKey) => h('i', { class: 'gym-dot', style: { background: g ? shade(colorKey, g.shade) : 'var(--tx3)' } });
/** Dot in the colour of an exercise's muscle group. */
export const exDot = ex => h('i', { class: 'ex-dot', style: { background: exColor(ex) } });

/**
 * Sets per category (push, pull, legs, other, cardio) of a list of logged exercises, with the category's colour,
 * so a workout can be drawn as a strip or ring of what was trained.
 */
export function colorParts(exercises, count = we => we.sets.filter(s => s.t !== 'w').length) {
  const by = {};
  for (const we of exercises) {
    const ex = exById(we.exId), n = ex ? count(we) : 0;
    if (n) { const f = familyOf(ex); by[f] = (by[f] || 0) + n; }
  }
  return FAMILIES.filter(f => by[f.id]).map(f => ({ key: f.id, v: by[f.id], color: shade(familyColor(f.id)), name: f.name }));
}
/**
 * What a day was about, for the calendar: push, pull and legs with at least three sets. Grey and cardio only show
 * when none of the three was trained, and a few stray sets do not colour the day.
 */
export function mainParts(parts) {
  const main = parts.filter(p => p.key === 'push' || p.key === 'pull' || p.key === 'legs');
  if (!main.length) return parts;
  const real = main.filter(p => p.v >= 3);
  return real.length ? real : [main.reduce((a, p) => (p.v > a.v ? p : a))];
}
/** Thin strip split into the category colours of a workout or routine, each as wide as its share of the sets. */
export const mixBar = parts => (parts.length ? h('div', { class: 'mix', 'aria-hidden': 'true' }, parts.map(p => h('i', { style: { flex: String(p.v), background: p.color } }))) : null);

/**
 * How far a running workout is: "12 / 20 sets" and a bar with one piece per exercise, as wide as its sets,
 * that fills in the exercise's colour. update() repaints both.
 */
export function progressBar(draft) {
  const el = h('div', { class: 'prog', role: 'progressbar', 'aria-label': 'Sets done', 'aria-valuemin': 0 }), count = h('span', { class: 'prog-count' });
  let shape = '', fills = [];
  const update = () => {
    const p = progress(draft), key = p.parts.map(x => x.we.exId + x.n).join();
    if (key !== shape) {
      shape = key;
      el.replaceChildren(...p.parts.map(x => h('i', { style: { flex: String(x.n), '--exc': exById(x.we.exId) ? exColor(exById(x.we.exId)) : null } }, h('b'))));
      fills = [...el.querySelectorAll('b')];
    }
    p.parts.forEach((x, i) => { fills[i].style.width = x.done / x.n * 100 + '%'; });
    count.replaceChildren(h('b', null, `${p.done} / ${p.n}`), ' sets');
    el.setAttribute('aria-valuemax', p.n); el.setAttribute('aria-valuenow', p.done);
  };
  update();
  return { el, count, update };
}

export const prChips = cats => (cats || []).map(c => h('span', { class: 'pr' }, icon('trophy', 13), PR_LABEL[c]));

/** Read-only list of the sets of one exercise in one workout. prFor(i) returns the PR categories of set i. */
export function setTable(ex, rawSets, bw, prFor = () => null) {
  let n = 0;
  return h('div', { class: 'set-list' }, rawSets.map((raw, i) => {
    const c = calc(ex, raw, bw), warm = c.t === 'w';
    if (!warm) n++;
    return h('div', { class: 'set-line' + (warm ? ' warm' : '') },
      h('span', { class: 'set-tag t-' + c.t }, c.t === 'n' ? n : c.t.toUpperCase()),
      h('span', { class: 'set-val' }, setText(ex, c)),
      h('span', { class: 'set-rm' }, !warm && c.rm ? `1RM ≈ ${num(c.rm.mid, 1)}` : ''),
      h('span', { class: 'set-prs' }, prChips(prFor(i))));
  }));
}

/** The shared time-range control. Remembers the choice between screens. */
export function rangeControl(onChange) {
  return segmented(RANGES, S.settings.range, v => { S.settings.range = v; save('settings'); onChange(v); });
}

/** "▲ +1.8 kg / month". Direction is carried by the arrow and the sign, not by colour alone. */
export function deltaChip(v, text) {
  if (v == null || !isFinite(v)) return null;
  const flat = Math.abs(v) < 1e-9;
  return h('span', { class: 'delta ' + (flat ? 'flat' : v > 0 ? 'up' : 'down') }, flat ? '● ' : v > 0 ? '▲ ' : '▼ ', text);
}
export const perMonth = (tr, unit, dp = 1) => (tr ? deltaChip(+tr.perMonth.toFixed(dp + 1), `${signed(tr.perMonth, dp)} ${unit} / month`) : null);

/** Card with a title, a headline value and a chart. */
export function chartCard({ title, value, sub, chip, legendItems, draw, note, height = 190 }) {
  return h('section', { class: 'card chart-card' },
    h('div', { class: 'chart-head' }, h('h3', null, title), value != null ? h('div', { class: 'chart-value' }, value) : null),
    sub || chip ? h('div', { class: 'chart-sub' }, chip, sub ? h('span', null, sub) : null) : null,
    legendItems ? legend(legendItems) : null,
    mount(draw, height),
    note ? h('p', { class: 'chart-note' }, note) : null);
}
