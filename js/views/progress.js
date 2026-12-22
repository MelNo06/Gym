// Progress tab: "Exercises" (every logged lift, tap for its graphs) and "Muscles" (sets per week: push, pull, legs, other, and time for cardio; tap one for its single muscles or exercises).
// The Exercises bottom tab (the full exercise list) lives here too.
import { h, icon, num, fmtDate, fmtDur, signed, weekStart, MON, DAY } from '../util.js';
import { S, exColor, exById, groupById, familyColor } from '../store.js';
import { FAMILIES, MUSCLES } from '../library.js';
import { shade } from '../colors.js';
import { sessionsOf, primarySeries, trend, rangeFrom, RANGE_TEXT, groupSets, cardioBins, addCardio } from '../stats.js';
import { empty, segmented, toast, pushPage } from '../ui.js';
import { barChart, catBars, spark } from '../charts.js';
import { rangeControl, chartCard, deltaChip, exDot } from './common.js';
import { openExercise } from './exercise.js';
import { swipeable } from '../swipe.js';
import { openExerciseForm, deleteExercise, visibleExercises, matches, muscleChips, exSub, inGroup } from './picker.js';

let pview = 'exercises', pq = '';

export function progressTab(rerender) {
  const head = [
    h('div', { class: 'tab-head' }, h('h1', null, 'Progress')),
    segmented([['exercises', 'Exercises'], ['muscles', 'Muscles']], pview, v => { pview = v; rerender(); }),
  ];
  if (!S.workouts.length) return [...head, empty('Nothing to chart yet', 'Finish your first workout and your graphs start here. To see what they look like with data, load the demo data under Me.')];
  return [...head, ...(pview === 'exercises' ? exercisesView(rerender) : musclesView(rerender))];
}

// ---------------------------------------------------------------- Progress > Exercises
function exercisesView(rerender) {
  const range = S.settings.range, from = rangeFrom(range);
  const lifts = S.exercises.filter(ex => sessionsOf(ex.id).length).map(ex => {
    const ss = sessionsOf(ex.id), ps = primarySeries(ex, from), tr = trend(ps.pts);
    const first = ps.pts[0]?.y, last = ps.pts.at(-1)?.y;
    return {
      ex, n: ss.length, lastT: ss.at(-1).t, ps,
      last: last ?? primarySeries(ex).pts.at(-1)?.y,
      pct: tr?.pct ?? (ps.pts.length > 1 && first > 0 ? (last - first) / first * 100 : null),
    };
  }).sort((a, b) => b.lastT - a.lastT);
  const row = l => h('button', { class: 'list-row lift', onclick: () => openExercise(l.ex.id) },
    exDot(l.ex),
    h('span', { class: 'row-main' }, h('b', null, l.ex.name),
      h('small', null, l.last != null ? `${l.ps.fmt(l.last)} ${l.ps.label}` : `${l.n} session${l.n > 1 ? 's' : ''}`)),
    spark(l.ps.pts, 66, 26, exColor(l.ex)),
    h('span', { class: 'lift-pct' }, l.pct == null ? h('span', { class: 'muted' }, '–') : deltaChip(+l.pct.toFixed(1), `${signed(l.pct, Math.abs(l.pct) < 10 ? 1 : 0)} %`)));
  const listEl = h('div', { class: 'list flush' });
  const paint = () => {
    const shown = lifts.filter(l => matches(l.ex, pq));
    listEl.replaceChildren(...(shown.length ? shown.map(row) : [h('p', { class: 'hint center' }, `No logged exercise matches “${pq.trim()}”.`)]));
  };
  paint();
  return [
    h('label', { class: 'search' }, icon('search', 18),
      h('input', { type: 'search', placeholder: 'Search your exercises', value: pq, autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Search your exercises', oninput: e => { pq = e.target.value; paint(); } })),
    rangeControl(rerender),
    h('section', { class: 'card' },
      h('p', { class: 'chart-note' }, `Tap an exercise to open its graphs. The small line and the percentage show its trend over the ${RANGE_TEXT[range]}.`),
      listEl),
  ];
}

// ---------------------------------------------------------------- Progress > Muscles
/** Sets done since Monday, one bar per muscle group. Starts again at zero every Monday. */
// Sets are the measure of volume for lifting, time for cardio, so cardio never shares an axis with the others.
// All gyms count together.
const CARDIO = FAMILIES.find(f => f.id === 'cardio');
const FAMS = FAMILIES.filter(f => f.id !== 'cardio');
const musclesOf = id => [...MUSCLES.filter(m => m.family === id), ...(id === 'other' ? [{ id: '', name: 'No muscle chosen' }] : [])];
const famSum = (by, id) => musclesOf(id).reduce((a, m) => a + (by[m.id] || 0), 0);
const sets = n => `${num(n, 1)} set${n === 1 ? '' : 's'}`;

/** Sets per muscle since Monday and in the week before. Ticked sets of the running workout count too. */
function weekSets() {
  const now = Date.now(), mon = weekStart(now), [last, cur] = groupSets(weekStart(mon - DAY), now, 'week');
  const by = { ...(cur ? cur.by : {}) };
  for (const we of S.active?.exercises || []) {
    const ex = exById(we.exId), n = ex ? we.sets.filter(s => s.done && s.t !== 'w').length : 0;
    if (n) { const k = groupById(ex.group) ? ex.group : ''; by[k] = (by[k] || 0) + n; }
  }
  return { mon, by, last: last?.by || {} };
}

/** Cardio since Monday per exercise, with ticked sets of the running workout. */
function weekCardio() {
  const now = Date.now(), by = { ...cardioBins(weekStart(now), now, 'week')[0].by };
  for (const k in by) by[k] = { ...by[k] };
  for (const we of S.active?.exercises || []) addCardio(by, we, we.sets.filter(s => s.done));
  return by;
}
const sumOf = (by, key) => Object.values(by).reduce((a, x) => a + x[key], 0);
const mins = sec => (sec ? fmtDur(sec) : '0m');
const times = n => `${n} session${n === 1 ? '' : 's'}`;

function thisWeekCard() {
  const c = weekCardio(), n = sumOf(c, 'n');
  const w = weekSets(), total = FAMS.reduce((a, f) => a + famSum(w.by, f.id), 0);
  const card = chartCard({
    title: 'This week', value: sets(total), height: 210,
    sub: `Since Monday ${fmtDate(w.mon)}. Tap a bar to see the single muscles.`,
    draw: (el, W, H) => catBars(el, W, H, {
      label: 'Sets this week', flat: true,
      bars: FAMS.map(f => ({ label: f.name, v: famSum(w.by, f.id), color: shade(familyColor(f.id)), onTap: () => openFamily(f) })),
    }),
  });
  card.append(h('button', { class: 'cardio-row', onclick: openCardio }, h('i', { class: 'ex-dot big', style: { background: shade(familyColor('cardio')) } }),
    h('b', null, 'Cardio'), h('span', null, n ? times(n) : 'none yet'), h('strong', null, mins(sumOf(c, 'sec'))), icon('right', 16)));
  return card;
}

/** Weekly or monthly bins for the chosen range, with everything a bar chart of them needs. */
function overTime() {
  const range = S.settings.range, now = Date.now();
  let from = rangeFrom(range, now);
  if (from === -Infinity) from = S.workouts[0].start;
  // Short ranges: one bar per week. Long ranges: one bar per month, shown as that month's average sets per week.
  const monthly = range === '6M' || range === '1Y' || range === 'All';
  const bs = groupSets(from, now, monthly ? 'month' : 'week'), weeks = Math.max(1, (now - bs[0].x) / (7 * DAY));
  const title = b => { const d = new Date(b.x); return monthly ? `${MON[d.getMonth()]} ${d.getFullYear()}, per week` : `Week of ${fmtDate(b.x, { year: true })}`; };
  const tick = b => {
    const d = new Date(b.x);
    if (monthly) return d.getMonth() === 0 ? String(d.getFullYear()) : bs.length <= 13 || d.getMonth() % 3 === 0 ? MON[d.getMonth()] : null;
    if (bs.length <= 6) return `${d.getDate()} ${MON[d.getMonth()]}`;
    return d.getDate() <= 7 ? (d.getMonth() === 0 ? String(d.getFullYear()) : MON[d.getMonth()]) : null;
  };
  const fSets = v => num(v, monthly ? 1 : 0);
  /** get(by) picks the number of sets (or, with `time`, the minutes) out of one bin. */
  const cardio = cardioBins(from, now, monthly ? 'month' : 'week');
  const card = ({ name, color, get, more, moreText = 'Single muscles', height = 130, time = false }) => {
    const src = time ? cardio : bs, unit = time ? 'min' : 'sets', f = time ? v => num(v, 0) : fSets;
    const sum = src.reduce((a, b) => a + get(b.by), 0), avg = sum / weeks;
    const val = b => get(b.by) / (monthly ? b.weeks : 1);
    return chartCard({
      title: [h('i', { class: 'ex-dot big', style: { background: color } }), name], value: time ? mins(avg * 60) : num(avg, 1), sub: `${time ? 'time' : 'sets'} per week on average`, height,
      chip: more ? h('button', { class: 'more-link', onclick: more }, moreText, icon('right', 14)) : null,
      draw: (el, w, H) => barChart(el, w, H, { label: `${name}: ${unit} per week`, color, avg, yFmt: f,
        bins: src.map(b => ({ v: val(b), tick: tick(b), title: title(b), rows: [{ label: name, value: `${f(val(b))} ${unit}`, color }] })) }),
    });
  };
  const total = get => bs.reduce((a, b) => a + get(b.by), 0);
  const cardioTotal = () => { const t = {}; for (const b of cardio) for (const k in b.by) { const o = t[k] ||= { sec: 0, km: 0, n: 0 }; for (const q in o) o[q] += b.by[k][q]; } return t; };
  const note = h('p', { class: 'hint' }, (monthly ? 'Each bar is one month, shown as its average number of sets per week. ' : 'Each bar is one week. ') + 'Warm-up sets are left out and all gyms are added together.');
  return { range, card, total, note, monthly, cardioTotal };
}

function musclesView(rerender) {
  const o = overTime(), cardio = o.cardioTotal();
  const shown = FAMS.filter(f => o.total(by => famSum(by, f.id)));
  return [
    thisWeekCard(), h('div', { class: 'section-head' }, h('h2', null, 'Over time')), rangeControl(rerender),
    ...(shown.length ? [o.note, ...shown.map(f => o.card({ name: f.name, color: shade(familyColor(f.id)), get: by => famSum(by, f.id), more: () => openFamily(f) }))] : []),
    ...(Object.keys(cardio).length ? [shown.length ? null : o.note, o.card({ name: CARDIO.name, color: shade(familyColor('cardio')), time: true, get: by => sumOf(by, 'sec') / 60, more: openCardio, moreText: 'Single exercises' })] : []),
    ...(shown.length || Object.keys(cardio).length ? [] : [empty(`No sets in the ${RANGE_TEXT[o.range]}`, 'Pick a longer range.')]),
  ];
}

/** One category up close: how its sets split over the single muscles, this week and over the chosen range. */
function openFamily(f) {
  const page = pushPage(() => {
    const color = shade(familyColor(f.id)), w = weekSets(), o = overTime();
    const share = (title, get, sub) => {
      const list = musclesOf(f.id).map(m => ({ m, n: get(m.id) })).filter(x => x.n || x.m.id).sort((a, b) => b.n - a.n), all = list.reduce((a, x) => a + x.n, 0);
      return h('section', { class: 'card' },
        h('div', { class: 'chart-head' }, h('h3', null, title), h('div', { class: 'chart-value' }, sets(all))),
        sub ? h('div', { class: 'chart-sub' }, sub) : null,
        all ? h('div', { class: 'shares' }, list.filter(x => x.n).map(x => h('div', { class: 'share' },
          h('span', null, x.m.name), h('small', null, sets(x.n)), h('b', null, `${Math.round(x.n / all * 100)} %`),
          h('i', null, h('u', { style: { width: x.n / all * 100 + '%', background: color } })))),
        list.some(x => !x.n) ? h('p', { class: 'chart-note' }, 'Not trained: ' + list.filter(x => !x.n).map(x => x.m.name.toLowerCase()).join(', ') + '.') : null)
          : h('p', { class: 'chart-note' }, `No ${f.name.toLowerCase()} sets yet.`));
    };
    const trained = musclesOf(f.id).map(m => ({ m, n: o.total(by => by[m.id] || 0) })).filter(x => x.n).sort((a, b) => b.n - a.n);
    return {
      title: f.name,
      body: [
        share('This week', id => w.by[id] || 0, `Since Monday ${fmtDate(w.mon)}`),
        h('div', { class: 'section-head' }, h('h2', null, 'Over time')), rangeControl(() => page.render()),
        ...(trained.length ? [share(o.range === 'All' ? 'All time' : RANGE_TEXT[o.range].replace(/^l/, 'L'), id => o.total(by => by[id] || 0), 'Share of the sets for each muscle'), o.note,
          ...trained.map(({ m }) => o.card({ name: m.name, color, get: by => by[m.id] || 0 }))]
          : [empty(`No sets in the ${RANGE_TEXT[o.range]}`, 'Pick a longer range.')]),
      ],
    };
  });
}

/** Cardio up close: time per exercise, this week and over the chosen range. Every exercise opens its graphs and sessions. */
function openCardio() {
  const page = pushPage(() => {
    const color = shade(familyColor('cardio')), o = overTime(), all = o.cardioTotal();
    const byTime = by => Object.entries(by).map(([id, x]) => ({ ex: exById(id), ...x })).sort((a, b) => b.sec - a.sec || b.n - a.n);
    const share = (title, by, sub) => {
      const list = byTime(by), sec = sumOf(by, 'sec');
      return h('section', { class: 'card' },
        h('div', { class: 'chart-head' }, h('h3', null, title), h('div', { class: 'chart-value' }, mins(sec))), h('div', { class: 'chart-sub' }, sub),
        list.length ? h('div', { class: 'shares' }, list.map(x => h('button', { class: 'share two', onclick: () => openExercise(x.ex.id) },
          h('span', null, x.ex.name, icon('right', 14)), h('small', null, [times(x.n), x.km ? `${num(x.km, 1)} km` : null, x.sec ? fmtDur(x.sec) : 'no time entered'].filter(Boolean).join(', ')), h('b', null, sec ? `${Math.round(x.sec / sec * 100)} %` : '–'),
          h('i', null, h('u', { style: { width: (sec ? x.sec / sec * 100 : 0) + '%', background: color } })))))
          : h('p', { class: 'chart-note' }, 'No cardio yet.'));
    };
    const list = byTime(all);
    return {
      title: CARDIO.name,
      body: [
        share('This week', weekCardio(), `Since Monday ${fmtDate(weekStart(Date.now()))}`),
        h('div', { class: 'section-head' }, h('h2', null, 'Over time')), rangeControl(() => page.render()),
        ...(list.length ? [
          share(o.range === 'All' ? 'All time' : RANGE_TEXT[o.range].replace(/^l/, 'L'), all, 'Tap an exercise for its graphs and every session'),
          h('p', { class: 'hint' }, (o.monthly ? 'Each bar is one month, shown as its average minutes per week. ' : 'Each bar is one week, in minutes. ') + 'Sessions logged without a time are missing here.'),
          ...list.filter(x => x.sec).map(x => o.card({ name: x.ex.name, color, time: true, get: by => (by[x.ex.id]?.sec || 0) / 60, more: () => openExercise(x.ex.id), moreText: 'All sessions' }))]
          : [empty(`No cardio in the ${RANGE_TEXT[o.range]}`, 'Pick a longer range.')]),
      ],
    };
  });
}

// ---------------------------------------------------------------- Exercises tab
let q = '', group = '';
export function exercisesTab(rerender) {
  const listEl = h('div', { class: 'list' });
  const paint = () => {
    const all = visibleExercises().filter(e => inGroup(e, group) && matches(e, q));
    const row = ex => {
      const ss = sessionsOf(ex.id);
      return swipeable(h('button', { class: 'list-row', onclick: () => openExercise(ex.id) },
        exDot(ex),
        h('span', { class: 'row-main' }, h('b', null, ex.name), h('small', null, exSub(ex) + (ex.builtin ? '' : ' · yours'))),
        ss.length ? h('span', { class: 'row-side' }, h('b', null, ss.length), h('small', null, fmtDate(ss.at(-1).t))) : null,
        icon('right', 16)), async () => { if (!await deleteExercise(ex)) return false; paint(); toast('Exercise deleted'); });
    };
    const kids = [];
    if (!q.trim() && !group) {
      const used = all.filter(e => sessionsOf(e.id).length).sort((a, b) => sessionsOf(b.id).length - sessionsOf(a.id).length).slice(0, 8);
      if (used.length) kids.push(h('div', { class: 'list-label' }, 'Most trained'), ...used.map(row), h('div', { class: 'list-label' }, 'All exercises', h('span', null, String(all.length))));
    }
    kids.push(...all.map(row));
    if (!all.length) kids.push(empty('No exercise found', q.trim() ? `Nothing matches “${q.trim()}”.` : 'No exercises here.',
      h('button', { class: 'btn btn-soft', onclick: () => openExerciseForm(null, { name: q.trim() }) }, 'Create exercise')));
    listEl.replaceChildren(...kids);
  };
  const open = visibleExercises().filter(e => !groupById(e.group)).length;
  if (group === '-' && !open) group = '';
  paint();
  return [
    h('div', { class: 'tab-head' }, h('h1', null, 'Exercises'),
      h('button', { class: 'btn-pill ghost', onclick: () => openExerciseForm(null, { name: q.trim() }) }, icon('plus', 16), 'New exercise')),
    h('label', { class: 'search' }, icon('search', 18),
      h('input', { type: 'search', placeholder: 'Search exercises', value: q, autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Search exercises', oninput: e => { q = e.target.value; paint(); } })),
    muscleChips(group, g => { group = g; rerender(); }),
    open && group !== '-' ? h('section', { class: 'card callout' }, h('b', null, `${open} of your exercises ${open === 1 ? 'has' : 'have'} no muscle yet`),
      h('p', null, 'Choose one for each, so it gets the right colour and counts in your weekly sets.'),
      h('button', { class: 'btn btn-soft', onclick: () => { group = '-'; q = ''; rerender(); } }, 'Show them')) : null,
    listEl,
  ];
}
