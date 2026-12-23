// History tab (calendar + list of workouts) and the read-only workout page.
import { h, icon, uid, big, fmtDate, fmtTime, fmtDur, fmtClock, num, dayKey, weekStart, monthStart, MONTHS, MON, DAY } from '../util.js';
import { S, save, exById, bwAt, gymById, groupById, exColor, isCardio } from '../store.js';
import { idx, workoutStats, summarize, setText, streakWeeks, blocks } from '../stats.js';
import { FAMILIES } from '../library.js';
import { swipeable } from '../swipe.js';
import { pushPage, back, actionSheet, confirmBox, toast, segmented, empty } from '../ui.js';
import { setTable, gymDot, exDot, colorParts, mainParts, mixBar } from './common.js';
import { tile, editWorkout, startWorkout } from './editor.js';
import { openExercise } from './exercise.js';

let view = 'month', cursor = monthStart(Date.now()), shown = 20;

const byDay = () => {
  const m = new Map();
  for (const w of S.workouts) { const k = dayKey(w.start); m.has(k) ? m.get(k).push(w) : m.set(k, [w]); }
  return m;
};
function bestText(ex, sm) {
  if (ex.type === 'bw') return `${sm.maxReps} reps`;
  if (ex.type === 'time') return fmtClock(sm.maxSec);
  if (ex.type === 'dist') return `${num(sm.km, 2)} km`;
  return sm.top ? setText(ex, sm.top) : '';
}
const statLine = w => {
  const st = workoutStats(w);
  const g = gymById(w.gymId);
  return h('div', { class: 'stat-line' },
    g ? h('span', { class: 'gym-tag' }, gymDot(g), g.name) : null,
    h('span', null, fmtDur(st.dur)), h('span', null, `${big(st.vol)} kg`), h('span', null, `${st.sets} set${st.sets === 1 ? '' : 's'}`),
    st.prs ? h('span', { class: 'pr' }, icon('trophy', 13), `${st.prs} record${st.prs > 1 ? 's' : ''}`) : null);
};

/** Ask, then delete a workout. Resolves to false when the user keeps it. */
async function deleteWorkout(w) {
  if (!await confirmBox({ title: `Delete “${w.name}”?`, text: `${fmtDate(w.start, { weekday: true, year: true })}. Its sets are removed from your statistics and records.`, ok: 'Delete workout', danger: true })) return false;
  S.workouts.splice(S.workouts.indexOf(w), 1); save('workouts');
  return true;
}

export function workoutCard(w) {
  const bw = bwAt(w.start);
  const lines = w.exercises.map(we => { const ex = exById(we.exId), sm = ex && summarize(ex, we.sets, bw); return sm ? [ex, sm] : null; }).filter(Boolean);
  return h('section', { class: 'card tap', onclick: () => openWorkout(w.id) },
    mixBar(colorParts(w.exercises)),
    h('div', { class: 'card-head' }, h('b', null, w.name), h('span', { class: 'muted' }, `${fmtDate(w.start, { weekday: true })}, ${fmtTime(w.start)}`)),
    statLine(w),
    h('div', { class: 'ex-lines' }, lines.slice(0, 6).map(([ex, sm]) =>
      h('div', null, h('span', null, exDot(ex), `${sm.sets.length} × ${ex.name}`), h('span', { class: 'muted' }, bestText(ex, sm)))),
      lines.length > 6 ? h('div', { class: 'muted' }, `and ${lines.length - 6} more`) : null));
}

function dayTap(dayMs, list) {
  if (list?.length === 1) return openWorkout(list[0].id);
  if (list?.length) return actionSheet(fmtDate(dayMs, { weekday: true, year: true }), list.map(w => ({ label: w.name, hint: fmtTime(w.start), onClick: () => openWorkout(w.id) })));
  if (dayMs > Date.now()) return;
  actionSheet(fmtDate(dayMs, { weekday: true, year: true }), [{ label: 'Log a workout on this day', onClick: () => editWorkout(null, dayMs) }]);
}

/** A ring split into the category colours trained that day, each arc as long as its share of the sets. */
function ringOf(parts) {
  if (!parts.length) return 'var(--tx3)';
  if (parts.length === 1) return parts[0].color;
  const total = parts.reduce((a, p) => a + p.v, 0), gap = 1.6, stops = [];
  let at = 0;
  for (const p of parts) {
    const end = at + p.v / total * 100;
    stops.push(`${p.color} ${(at + gap).toFixed(1)}% ${(end - gap).toFixed(1)}%`, `transparent ${(end - gap).toFixed(1)}% ${(end + gap).toFixed(1)}%`);
    at = end;
  }
  return `conic-gradient(transparent 0 ${gap}%, ${stops.join(', ')})`;
}
const dayParts = list => mainParts(colorParts(list.flatMap(w => w.exercises)));
/** Year view: a small square in the day's colour, cut diagonally when there are two or three. */
const squareOf = parts => (parts.length < 2 ? parts[0]?.color || 'var(--tx3)'
  : `linear-gradient(135deg, ${parts.map((p, i) => `${p.color} ${i / parts.length * 100}% ${(i + 1) / parts.length * 100}%`).join(', ')})`);

function monthGrid(first, days, mini) {
  const d0 = new Date(first), y = d0.getFullYear(), m = d0.getMonth();
  const n = new Date(y, m + 1, 0).getDate(), lead = (d0.getDay() + 6) % 7, today = dayKey(Date.now());
  const cells = Array.from({ length: lead }, () => h('span'));
  for (let d = 1; d <= n; d++) {
    const ms = new Date(y, m, d).getTime(), k = dayKey(ms), list = days.get(k);
    const cls = 'day' + (list ? ' has' : '') + (k === today ? ' today' : '') + (ms > Date.now() ? ' future' : '');
    const parts = list ? dayParts(list) : [];
    cells.push(mini ? h('span', { class: cls, style: list ? { background: squareOf(parts) } : null })
      : h('button', { class: cls, style: list ? { '--ring': ringOf(parts) } : null, 'aria-label': `${d} ${MONTHS[m]}${list ? `, ${list.length} workout${list.length > 1 ? 's' : ''}: ${parts.map(p => p.name).join(', ')}` : ''}`, onclick: () => dayTap(ms, list) },
        h('span', null, d), list?.length > 1 ? h('i', null, list.length) : null));
  }
  return h('div', { class: mini ? 'cal mini' : 'cal' }, cells);
}

/** A workout is a gym session if it has any strength exercise, and a cardio session if it has any cardio exercise. */
function kinds(w) {
  const k = { gym: false, cardio: false };
  for (const we of w.exercises) { const ex = exById(we.exId); if (ex) k[isCardio(ex) ? 'cardio' : 'gym'] = true; }
  return k;
}
/** Averages per week over three periods, plus the run of consecutive weeks, for one kind of session. */
function avgCard(title, list, now, yearStart) {
  const n = from => list.filter(w => w.start >= from).length;
  return h('section', { class: 'card' }, h('h3', null, title),
    h('div', { class: 'totals' },
      [['4 weeks', n(now - 28 * DAY) / 4], ['12 weeks', n(now - 84 * DAY) / 12], ['This year', n(yearStart) / Math.max(1, (now - yearStart) / (7 * DAY))]]
        .map(([k, v]) => h('div', null, h('b', null, num(v, 1)), h('span', null, k))),
      h('div', null, h('b', null, streakWeeks(now, list)), h('span', null, 'Week streak'))));
}

/** Seconds of gym time and of cardio time in one workout. Cardio inside a gym session is taken off its gym time. */
function split(w) {
  let cardio = 0, gym = false, any = false;
  for (const we of w.exercises) {
    const ex = exById(we.exId);
    if (!ex) continue;
    if (isCardio(ex)) { any = true; for (const s of we.sets) cardio += s.sec || 0; } else gym = true;
  }
  const dur = Math.max(0, (w.end - w.start) / 1000);
  return gym ? { gym: Math.max(0, dur - cardio), cardio } : { gym: 0, cardio: any ? cardio || dur : 0 };
}
/** 7500 s -> "2h 05m", 1500 s -> "25m", 0 -> "0m" */
const hm = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };

export function historyTab(rerender) {
  const now = Date.now(), ws = S.workouts, days = byDay();
  const week = ws.filter(w => w.start >= weekStart(now)).reduce((a, w) => { const t = split(w); a.gym += t.gym; a.cardio += t.cardio; return a; }, { gym: 0, cardio: 0 });
  const count = (a, b) => ws.filter(w => w.start >= a && w.start < b).length;
  const cur = new Date(cursor), year = cur.getFullYear(), yearStart = new Date(new Date(now).getFullYear(), 0, 1).getTime();
  const shift = n => { const d = new Date(cursor); view === 'month' ? d.setMonth(d.getMonth() + n) : d.setFullYear(d.getFullYear() + n); cursor = d.getTime(); rerender(); };
  const atEnd = view === 'month' ? cursor >= monthStart(now) : year >= new Date(now).getFullYear();

  // "12 workouts, 2.8 per week": the period only counts up to today.
  const tally = (n, a, b) => `${n} workout${n === 1 ? '' : 's'}${n ? `, ${num(n / Math.max(1, (Math.min(b, now) - a) / (7 * DAY)), 1)} per week` : ''}`;
  /** Names of the colours that appear on the days between a and b. */
  const calLegend = (a, b) => {
    const seen = new Map();
    for (const list of days.values()) if (list[0].start >= a && list[0].start < b) for (const p of dayParts(list)) seen.set(p.key, p);
    const parts = FAMILIES.map(f => seen.get(f.id)).filter(Boolean);
    return parts.length ? h('div', { class: 'cal-legend' }, parts.map(p => h('span', null, h('i', { class: 'ex-dot', style: { background: p.color } }), p.name))) : null;
  };
  let cal;
  if (view === 'month') {
    const next = new Date(year, cur.getMonth() + 1, 1).getTime(), n = count(cursor, next);
    cal = [
      h('div', { class: 'cal-sub' }, tally(n, cursor, next)),
      h('div', { class: 'cal-wd' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => h('span', null, d))),
      monthGrid(cursor, days),
      calLegend(cursor, next),
    ];
  } else {
    const n = count(new Date(year, 0, 1).getTime(), new Date(year + 1, 0, 1).getTime());
    cal = [
      h('div', { class: 'cal-sub' }, tally(n, new Date(year, 0, 1).getTime(), new Date(year + 1, 0, 1).getTime())),
      h('div', { class: 'year-grid' }, MON.map((name, m) => {
        const first = new Date(year, m, 1).getTime(), c = count(first, new Date(year, m + 1, 1).getTime());
        return h('button', { class: 'mini-month', 'aria-label': `${MONTHS[m]}, ${c} workouts`, onclick: () => { view = 'month'; cursor = first; rerender(); } },
          h('div', { class: 'mini-head' }, h('span', null, name), h('b', null, c || '')), monthGrid(first, days, true));
      })),
      calLegend(new Date(year, 0, 1).getTime(), new Date(year + 1, 0, 1).getTime()),
    ];
  }

  // list, newest first, grouped by month
  const list = ws.slice().reverse(), items = [];
  let lastMonth = null;
  for (const w of list.slice(0, shown)) {
    const ms = monthStart(w.start);
    if (ms !== lastMonth) {
      lastMonth = ms;
      const d = new Date(ms), c = count(ms, new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime());
      items.push(h('div', { class: 'list-label' }, `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, h('span', null, `${c} workout${c === 1 ? '' : 's'}`)));
    }
    items.push(swipeable(workoutCard(w), async () => { if (!await deleteWorkout(w)) return false; rerender(); toast('Workout deleted'); }, { cls: 'swipe-card' }));
  }

  return [
    h('div', { class: 'tab-head' }, h('h1', null, 'History'),
      h('button', { class: 'btn-pill ghost', onclick: () => editWorkout(null) }, icon('plus', 16), 'Log past workout')),
    h('div', { class: 'tiles tiles-wide' },
      tile('Gym this week', hm(week.gym)), tile('Cardio this week', hm(week.cardio)), tile('Lifetime sessions', ws.length)),
    ws.length ? avgCard('Gym sessions per week', ws.filter(w => kinds(w).gym), now, yearStart) : null,
    ws.length ? avgCard('Cardio sessions per week', ws.filter(w => kinds(w).cardio), now, yearStart) : null,
    h('section', { class: 'card' },
      h('div', { class: 'cal-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous', onclick: () => shift(-1) }, icon('left', 20)),
        h('h3', null, view === 'month' ? `${MONTHS[cur.getMonth()]} ${year}` : String(year)),
        h('button', { class: 'icon-btn', 'aria-label': 'Next', disabled: atEnd, onclick: () => shift(1) }, icon('right', 20)),
        segmented([['month', 'Month'], ['year', 'Year']], view, v => { view = v; if (cursor > now) cursor = monthStart(now); rerender(); })),
      cal),
    ws.length ? items : empty('No workouts yet', 'Finished workouts appear here and on the calendar.'),
    list.length > shown ? h('button', { class: 'btn btn-soft', onclick: () => { shown += 30; rerender(); } }, `Show older workouts (${list.length - shown})`) : null,
  ];
}

export function openWorkout(id) {
  pushPage(() => {
    const w = S.workouts.find(x => x.id === id);
    if (!w) return { title: 'Workout', body: empty('This workout was deleted.') };
    const st = workoutStats(w), prs = idx().prs.get(w.id), bw = bwAt(w.start);
    const menu = () => actionSheet(w.name, [
      { label: 'Edit workout', onClick: () => editWorkout(w) },
      { label: 'Do this workout again', onClick: () => startWorkout({ name: w.name, exercises: w.exercises, routineId: w.routineId }) },
      {
        label: 'Save as routine', onClick: () => {
          S.routines.push({ id: uid(), name: w.name, notes: '', exercises: w.exercises.map(we => ({ exId: we.exId, ...(we.ss ? { ss: we.ss } : {}), notes: '', sets: we.sets.map(s => ({ ...s, ...(s.r ? { r: { ...s.r } } : {}) })) })) });
          save('routines'); toast('Routine saved');
        },
      },
      {
        label: 'Delete workout', danger: true, onClick: async () => {
          if (!await deleteWorkout(w)) return;
          await back(); toast('Workout deleted');
        },
      },
    ]);
    return {
      title: fmtDate(w.start, { weekday: true, year: true }),
      actions: h('button', { class: 'icon-btn', 'aria-label': 'Workout options', onclick: menu }, icon('more')),
      body: [
        h('h1', { class: 'page-h1' }, w.name),
        h('div', { class: 'muted' }, gymById(w.gymId) ? [gymDot(gymById(w.gymId)), gymById(w.gymId).name + ' · '] : null, `${fmtTime(w.start)}–${fmtTime(w.end)}${bw ? ` · body weight ${num(bw, 1)} kg` : ''}`),
        mixBar(colorParts(w.exercises)),
        h('div', { class: 'tiles tiles-4' }, tile('Duration', fmtDur(st.dur)), tile('Volume', big(st.vol) + ' kg'), tile('Sets', st.sets), tile('Records', st.prs, st.prs ? 'gold' : '')),
        w.notes ? h('p', { class: 'note' }, w.notes) : null,
        blocks(w.exercises).map(b => (b.ss ? h('div', { class: 'superset' }, h('div', { class: 'ss-head' }, h('span', { class: 'ss-tag' }, icon('link', 15), 'Superset')), b.items.map(one)) : b.items.map(one))),
      ],
    };
    function one(we) {
      const ex = exById(we.exId), ei = w.exercises.indexOf(we);
      if (!ex) return null;
      return h('section', { class: 'card ex-tint', style: { '--exc': groupById(ex.group) ? exColor(ex) : null } },
        h('button', { class: 'ex-name', onclick: () => openExercise(ex.id) }, ex.name),
        we.notes ? h('p', { class: 'note' }, we.notes) : null,
        setTable(ex, we.sets, bw, i => prs?.get(ei + ':' + i)));
    }
  });
}
