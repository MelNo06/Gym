// Everything derived from the raw log: loads, estimated 1RM, records, PRs, trends, bins.
import { S, rev, exById, bwAt, gymById, groupById, isCardio } from './store.js';
import { DAY, num, fmtClock, weekStart, monthStart } from './util.js';

// ---- estimated one-rep max ----
export const epley = (w, r) => (r === 1 ? w : w * (1 + r / 30));
export const brzycki = (w, r) => (r === 1 ? w : w * 36 / (37 - r));
/** Both formulas for one set. Only defined for 1–10 reps; above that the formulas are not trustworthy. */
export function e1rm(w, r) {
  if (!(w > 0) || !(r >= 1) || r > 10) return null;
  const a = epley(w, r), b = brzycki(w, r);
  return { lo: Math.min(a, b), hi: Math.max(a, b), mid: (a + b) / 2 };
}

/** Left and right of a set that was logged per side: [left, right], else null. `r` holds the right side, the set itself the left. */
export const sidesOf = s => (s?.l && s.r ? [s.l, s.r] : s?.r ? [s, s.r] : null);
/** The side that managed less: lower load × (1 + reps / 30), or fewer reps / less time. A side with 0 reps was not trained. */
function weaker(a, b) {
  const n = c => c.reps ?? c.sec ?? 0, v = c => (c.load ?? c.ext ?? 0) * (1 + (c.reps || 0) / 30);
  if (!(n(a) > 0)) return b;
  if (!(n(b) > 0)) return a;
  const d = v(b) - v(a);
  return (Math.abs(d) > 1e-9 ? d : n(b) - n(a)) < 0 ? b : a;
}

/**
 * One set with its derived numbers.
 * Logged per side, the set stands for its weaker side (graphs, 1RM, records); `vol`, `allReps` and `allSec` add up both.
 * `one` is the volume of the weaker side alone.
 * ext  = weight on the bar / added weight (negative for assistance)
 * load = what is actually moved: ext, or body weight + ext for bodyweight exercises
 */
export function calc(ex, set, bw) {
  if (set.r) {
    const l = calc(ex, { ...set, r: null }, bw), r = calc(ex, { t: set.t, ...set.r }, bw), w = weaker(l, r);
    return { ...w, l, r, vol: l.vol == null && r.vol == null ? null : (l.vol || 0) + (r.vol || 0), allReps: (l.reps || 0) + (r.reps || 0), allSec: (l.sec || 0) + (r.sec || 0) };
  }
  const o = { t: set.t || 'n', kg: set.kg ?? null, reps: set.reps ?? null, sec: set.sec ?? null, km: set.km ?? null, ext: null, load: null, vol: null, rm: null };
  switch (ex.type) {
    case 'weight': o.ext = o.kg ?? 0; o.load = o.ext; break;
    case 'wbw': o.ext = o.kg ?? 0; o.load = bw == null ? null : bw + o.ext; break;
    case 'abw': o.ext = -(o.kg ?? 0); o.load = bw == null ? null : Math.max(0, bw + o.ext); break;
    case 'bw': o.ext = 0; o.load = bw; break;
  }
  if (o.reps != null && o.ext != null) {
    o.vol = (o.load ?? Math.max(0, o.ext)) * o.reps;
    if (ex.type !== 'bw' && o.load != null) o.rm = e1rm(o.load, o.reps);
  }
  o.one = o.vol; o.allReps = o.reps; o.allSec = o.sec;
  return o;
}

/** Aggregates for one exercise within one workout. Warm-up sets are left out of every statistic. */
export function summarize(ex, rawSets, bw, onlyDone = false) {
  const sets = [];
  rawSets.forEach((r, i) => {
    if ((onlyDone && !r.done) || r.t === 'w') return;
    const c = calc(ex, r, bw); c.i = i; sets.push(c);
  });
  if (!sets.length) return null;
  const o = { sets, bw, rm: null, top: null, vol: 0, setVol: 0, reps: 0, maxReps: 0, bwReps: 0, sec: 0, maxSec: 0, km: 0, pace: null };
  for (const c of sets) {
    if (c.rm && (!o.rm || c.rm.mid > o.rm.mid)) o.rm = { ...c.rm, set: c };
    if (c.reps) {
      if (ex.type !== 'bw' && (!o.top || c.ext > o.top.ext || (c.ext === o.top.ext && c.reps > o.top.reps))) o.top = c;
      o.vol += c.vol || 0; o.setVol = Math.max(o.setVol, c.one || 0);
      o.reps += c.allReps; o.maxReps = Math.max(o.maxReps, c.reps);
      if (c.ext === 0) o.bwReps = Math.max(o.bwReps, c.reps);
    }
    if (c.sec) { o.sec += c.allSec; o.maxSec = Math.max(o.maxSec, c.sec); }
    if (c.km) o.km += c.km;
  }
  if (o.km > 0 && o.sec > 0) o.pace = o.sec / o.km;
  return o;
}

// ---- personal records ----
const CATS = { weight: ['rm', 'wt', 'vol'], wbw: ['rm', 'wt', 'vol'], abw: ['rm', 'wt'], bw: ['reps'], time: ['sec'], dist: ['km'] };
export const PR_LABEL = { rm: '1RM', wt: 'Weight', vol: 'Volume', reps: 'Reps', sec: 'Time', km: 'Distance' };
const catVal = (cat, c) =>
  cat === 'rm' ? c.rm?.mid
    : cat === 'wt' ? (c.reps > 0 ? c.ext : null)
      : cat === 'vol' ? c.one : cat === 'reps' ? c.reps : cat === 'sec' ? c.sec : c.km;

function sessionBest(ex, sets) {
  const out = {};
  for (const cat of CATS[ex.type] || []) for (const c of sets) {
    const v = catVal(cat, c);
    if (v != null && (cat === 'wt' || v > 0) && (!out[cat] || v > out[cat].v)) out[cat] = { v, i: c.i };
  }
  return out;
}
/** Which sets of a session beat everything before it. Map: set index -> ['rm', 'wt', ...] */
export function sessionPRs(ex, best, sets) {
  const out = new Map(), sb = sessionBest(ex, sets);
  for (const cat in sb) if (best[cat] != null && sb[cat].v > best[cat] + 1e-9) {
    const a = out.get(sb[cat].i) || []; a.push(cat); out.set(sb[cat].i, a);
  }
  return out;
}

// ---- index over the whole log (rebuilt only when data changed) ----
let cache = { n: -1 };
export function idx() {
  if (cache.n === rev.n) return cache;
  const byEx = new Map(), prs = new Map(), bests = new Map(), wstats = new Map();
  for (const w of S.workouts) {
    const bw = bwAt(w.start), st = { vol: 0, sets: 0, reps: 0, dur: Math.max(0, (w.end - w.start) / 1000), prs: 0 };
    w.exercises.forEach((we, ei) => {
      const ex = exById(we.exId);
      const sess = ex && summarize(ex, we.sets, bw);
      if (!sess) return;
      sess.w = w; sess.t = w.start; sess.ei = ei; sess.gym = w.gymId || null;
      st.vol += sess.vol; st.sets += sess.sets.length; st.reps += sess.reps;
      if (!byEx.has(ex.id)) byEx.set(ex.id, []);
      byEx.get(ex.id).push(sess);
    });
    wstats.set(w.id, st);
  }
  for (const [id, arr] of byEx) {
    // Records are kept per gym: the same machine can be heavier or lighter somewhere else.
    const ex = exById(id), byGym = new Map();
    arr.forEach(sess => {
      const first = !byGym.has(sess.gym);
      if (first) byGym.set(sess.gym, {});
      const best = byGym.get(sess.gym);
      sess.prs = first ? new Map() : sessionPRs(ex, best, sess.sets);
      if (sess.prs.size) {
        if (!prs.has(sess.w.id)) prs.set(sess.w.id, new Map());
        for (const [i, cats] of sess.prs) { prs.get(sess.w.id).set(sess.ei + ':' + i, cats); wstats.get(sess.w.id).prs += cats.length; }
      }
      const sb = sessionBest(ex, sess.sets);
      for (const c in sb) if (best[c] == null || sb[c].v > best[c]) best[c] = sb[c].v;
    });
    bests.set(id, byGym);
  }
  cache = { n: rev.n, byEx, prs, bests, wstats };
  return cache;
}
export const sessionsOf = exId => idx().byEx.get(exId) || [];
export const workoutStats = w => idx().wstats.get(w.id) || { vol: 0, sets: 0, reps: 0, dur: 0, prs: 0 };

/** PRs for a workout that is still being logged, measured against the saved history at the same gym. */
export function livePRs(ex, rawSets, bw, gym = null) {
  const best = idx().bests.get(ex.id)?.get(gym || null);
  const sm = best && summarize(ex, rawSets, bw, true);
  return sm ? sessionPRs(ex, best, sm.sets) : new Map();
}
export function liveStats(draft, bw) {
  const st = { vol: 0, sets: 0 };
  for (const we of draft.exercises) {
    const ex = exById(we.exId);
    const sm = ex && summarize(ex, we.sets, bw, true);
    if (sm) { st.vol += sm.vol; st.sets += sm.sets.length; }
  }
  return st;
}
/** How far a running workout is: ticked and planned sets, in total and per exercise. */
export function progress(draft) {
  const parts = draft.exercises.map(we => ({ we, n: we.sets.length, done: we.sets.filter(s => s.done).length })).filter(p => p.n);
  return { parts, n: parts.reduce((a, p) => a + p.n, 0), done: parts.reduce((a, p) => a + p.done, 0) };
}

// ---- supersets ----
// Exercises of one superset carry the same `ss` id and stand directly after one another.
/** Consecutive exercises as blocks: [{ ss, items: [we, ...] }]. A block without `ss` is a single exercise. */
export function blocks(exercises) {
  const out = [];
  for (const we of exercises) {
    const last = out.at(-1);
    if (we.ss && last?.ss === we.ss) last.items.push(we); else out.push({ ss: we.ss || null, items: [we] });
  }
  return out;
}
/** Remove superset ids that no longer connect anything. Works on the list in place. */
export function tidySupersets(exercises) {
  const seen = new Set();
  for (const b of blocks(exercises)) {
    if (!b.ss) continue;
    if (b.items.length < 2 || seen.has(b.ss)) b.items.forEach(we => { delete we.ss; });
    seen.add(b.ss);
  }
  return exercises;
}
/** Put `others` directly behind the superset (or single exercise) that `we` belongs to, and join them. */
export function joinSuperset(exercises, we, others, id) {
  const ss = we.ss || id;
  for (const o of others) { const i = exercises.indexOf(o); if (i >= 0) exercises.splice(i, 1); }
  we.ss = ss;
  let at = exercises.indexOf(we);
  while (exercises[at + 1]?.ss === ss) at++;
  others.forEach(o => { o.ss = ss; });
  exercises.splice(at + 1, 0, ...others);
  return tidySupersets(exercises);
}

/**
 * Raw sets of the most recent earlier session of an exercise (warm-ups included).
 * Prefers a session at the same gym; `other` is true when it had to fall back to another gym.
 */
export function prevSets(exId, beforeT, excludeWid, gym = null) {
  const arr = sessionsOf(exId);
  let any = null;
  for (let i = arr.length - 1; i >= 0; i--) {
    const s = arr[i];
    if (s.t >= beforeT || s.w.id === excludeWid) continue;
    const sets = s.w.exercises[s.ei].sets;
    if (s.gym === (gym || null)) return { sets, other: false };
    if (!any) any = sets;
  }
  return any ? { sets: any, other: true } : null;
}
/** The side an exercise was started with the last time it was logged per side ('L' or 'R'), at any gym. */
export function lastFirst(exId, beforeT, excludeWid) {
  const arr = sessionsOf(exId);
  for (let i = arr.length - 1; i >= 0; i--) {
    const s = arr[i], f = s.w.exercises[s.ei].first;
    if (f && s.t < beforeT && s.w.id !== excludeWid) return f;
  }
  return null;
}
/** Best estimated 1RM (or weight, reps, time where there is none) of each side in one session: { l, r } or null. */
export function sideBest(ex, sess, key) {
  const get = c => (key === 'rm' ? c.rm?.mid : key === 'ext' ? (c.reps > 0 ? c.ext : null) : c[key]);
  const best = side => sess.sets.reduce((m, c) => { const v = c.l && c.r ? get(c[side]) : null; return v != null && (key === 'ext' || v > 0) && (m == null || v > m) ? v : m; }, null);
  const l = best('l'), r = best('r');
  return l == null || r == null ? null : { l, r };
}
/** Gyms an exercise was logged at: ids in the order of the gym list, then null for "no gym". */
export function gymsOf(exId) {
  const seen = new Set(sessionsOf(exId).map(s => s.gym));
  const out = S.gyms.map(g => g.id).filter(id => seen.has(id));
  if ([...seen].some(k => k === null || !S.gyms.some(g => g.id === k))) out.push(null);
  return out;
}
/** Sessions of one gym. `undefined` means every gym; ids of deleted gyms count as "no gym". */
export function sessionsAt(exId, gym) {
  const arr = sessionsOf(exId);
  if (gym === undefined) return arr;
  const known = new Set(S.gyms.map(g => g.id));
  return arr.filter(s => (known.has(s.gym) ? s.gym : null) === gym);
}

/** All-time records and totals for one exercise, optionally for one gym only. */
export function records(exId, gym) {
  const arr = sessionsAt(exId, gym);
  const r = { n: arr.length, sets: 0, reps: 0, vol: 0, sec: 0, km: 0, first: arr[0]?.t, last: arr.at(-1)?.t };
  const up = (key, v, t, extra) => { if (v != null && (!r[key] || v > r[key].v)) r[key] = { v, t, ...extra }; };
  for (const s of arr) {
    r.sets += s.sets.length; r.reps += s.reps; r.vol += s.vol; r.sec += s.sec; r.km += s.km;
    if (s.rm) up('rm', s.rm.mid, s.t, { rm: s.rm, set: s.rm.set, bw: s.bw });
    if (s.top && (!r.top || s.top.ext > r.top.v || (s.top.ext === r.top.v && s.top.reps > r.top.set.reps))) r.top = { v: s.top.ext, t: s.t, set: s.top };
    up('sessVol', s.vol || null, s.t);
    for (const c of s.sets) up('setVol', c.one || null, s.t, { set: c });
    up('maxReps', s.maxReps || null, s.t); up('sessReps', s.reps || null, s.t); up('bwReps', s.bwReps || null, s.t);
    up('maxSec', s.maxSec || null, s.t); up('sessSec', s.sec || null, s.t); up('sessKm', s.km || null, s.t);
    if (s.pace && (!r.pace || s.pace < r.pace.v)) r.pace = { v: s.pace, t: s.t };
  }
  return r;
}

export const MAX_REPS = 20;
/**
 * Heaviest weight done for exactly r reps (r = 1..20), optionally for one gym. Index 0 is unused.
 * A set only counts at its own rep count: 100 kg × 5 says nothing about 1-4 reps. 7.5 reps count as 7.
 */
export function repBest(exId, gym, from = -Infinity, to = Infinity) {
  const best = new Array(MAX_REPS + 1).fill(null);
  for (const s of sessionsAt(exId, gym)) {
    if (s.t < from || s.t >= to) continue;
    for (const c of s.sets) {
      if (!c.reps || c.ext == null) continue;
      const r = Math.floor(c.reps);
      if (r < 1 || r > MAX_REPS) continue;
      if (!best[r] || c.ext > best[r].ext) best[r] = { ext: c.ext, reps: c.reps, t: s.t };
    }
  }
  return best;
}

// ---- trends and time ranges ----
/** Least-squares line through {x: ms, y}. Needs 3 points spread over at least a week. */
export function trend(pts) {
  const n = pts.length;
  if (n < 3) return null;
  const x0 = pts[0].x, xs = pts.map(p => (p.x - x0) / DAY);
  if (xs[n - 1] < 7) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (pts[i].y - my); sxx += (xs[i] - mx) ** 2; }
  if (!sxx) return null;
  const slope = sxy / sxx, icpt = my - slope * mx, y0 = icpt, y1 = icpt + slope * xs[n - 1];
  return { perMonth: slope * 30.4375, x0, x1: pts[n - 1].x, y0, y1, pct: y0 > 0 ? (y1 - y0) / y0 * 100 : null };
}

export const RANGES = ['1M', '3M', '6M', '1Y', 'All'];
const RANGE_DAYS = { '1M': 30.4375, '3M': 91.3125, '6M': 182.625, '1Y': 365.25 };
export const RANGE_TEXT = { '1M': 'last month', '3M': 'last 3 months', '6M': 'last 6 months', '1Y': 'last year', All: 'all time' };
/** Start of the selected range in ms, or -Infinity for "All". */
export const rangeFrom = (range, now = Date.now()) => (RANGE_DAYS[range] ? now - RANGE_DAYS[range] * DAY : -Infinity);
export const rangeSpan = range => (RANGE_DAYS[range] ? RANGE_DAYS[range] * DAY : null);

/** The one number that best tracks progress for an exercise, as a time series. */
export function primarySeries(ex, from = -Infinity) {
  const arr = sessionsOf(ex.id).filter(s => s.t >= from);
  const mk = (f, label, fmt) => ({ pts: arr.map(s => ({ x: s.t, y: f(s) })).filter(p => p.y != null && p.y > -Infinity), label, fmt });
  if (ex.type === 'bw') return mk(s => s.maxReps || null, 'best set', v => `${num(v, 0)} reps`);
  if (ex.type === 'time') return mk(s => s.maxSec || null, 'longest set', v => fmtClock(v));
  if (ex.type === 'dist') return mk(s => s.km || null, 'distance', v => `${num(v, 1)} km`);
  const rm = mk(s => s.rm?.mid ?? null, 'est. 1RM', v => `${num(v, 1)} kg`);
  if (rm.pts.length || ex.type === 'weight') return rm;
  return mk(s => (s.top ? s.top.ext : null), 'heaviest', v => `${v > 0 ? '+' : ''}${num(v, 1)} kg`);
}

/** Workouts grouped into weeks (Monday start) or months between two instants. */
export function bins(from, to, unit) {
  const start = unit === 'week' ? weekStart : monthStart;
  const next = x => { const d = new Date(x); unit === 'week' ? d.setDate(d.getDate() + 7) : d.setMonth(d.getMonth() + 1); return d.getTime(); };
  const out = [], at = new Map();
  for (let x = start(from); x <= to; x = next(x)) { const b = { x, n: 0, vol: 0, sec: 0 }; at.set(x, b); out.push(b); }
  for (const w of S.workouts) {
    const b = at.get(start(w.start));
    if (!b) continue;
    const st = workoutStats(w);
    b.n++; b.vol += st.vol; b.sec += st.dur;
  }
  return out;
}

/**
 * Working sets per muscle in weekly or monthly bins. `by` maps muscle id ('' = no muscle) to a set count,
 * `weeks` is how many weeks of the bin have passed, so count / weeks is the weekly average of a month.
 */
export function groupSets(from, to, unit) {
  const start = unit === 'week' ? weekStart : monthStart;
  const next = x => { const d = new Date(x); unit === 'week' ? d.setDate(d.getDate() + 7) : d.setMonth(d.getMonth() + 1); return d.getTime(); };
  const out = [], at = new Map();
  for (let x = start(from); x <= to; x = next(x)) {
    const b = { x, weeks: Math.max(1, (Math.min(next(x), to) - x) / (7 * DAY)), by: {}, total: 0 };
    at.set(x, b); out.push(b);
  }
  for (const w of S.workouts) {
    const b = at.get(start(w.start));
    if (!b) continue;
    for (const we of w.exercises) {
      const ex = exById(we.exId), n = ex ? we.sets.filter(s => s.t !== 'w').length : 0;
      if (!n) continue;
      const k = groupById(ex.group) ? ex.group : '';
      b.by[k] = (b.by[k] || 0) + n; b.total += n;
    }
  }
  return out;
}

/**
 * Cardio in the same bins as groupSets: `by` maps exercise id to { sec, km, n } (n = sessions).
 * `from` = -Infinity is not allowed; pass the first workout's start instead.
 */
export function cardioBins(from, to, unit) {
  const start = unit === 'week' ? weekStart : monthStart, out = groupSets(from, to, unit).map(b => ({ x: b.x, weeks: b.weeks, by: {} }));
  const at = new Map(out.map(b => [b.x, b]));
  for (const w of S.workouts) {
    const b = at.get(start(w.start));
    if (b) for (const we of w.exercises) addCardio(b.by, we);
  }
  return out;
}
/** Add one logged cardio exercise to a { exId: { sec, km, n } } table. Other exercises are ignored. */
export function addCardio(by, we, sets = we.sets) {
  const ex = exById(we.exId);
  if (!isCardio(ex) || !sets.length) return;
  const o = by[ex.id] ||= { sec: 0, km: 0, n: 0 };
  o.n++;
  for (const s of sets) { o.sec += s.sec || 0; o.km += s.km || 0; }
}

/** Consecutive weeks with at least one workout, counting back from this week (or last week if this one is still empty). */
export function streakWeeks(now = Date.now(), list = S.workouts) {
  const weeks = new Set(list.map(w => weekStart(w.start)));
  let cur = weekStart(now), n = 0;
  if (!weeks.has(cur)) cur = weekStart(cur - DAY);
  while (weeks.has(cur)) { n++; cur = weekStart(cur - DAY); }
  return n;
}

// ---- text ----
const kgSigned = (ex, c) => ex.type === 'wbw' ? (c.kg ? `+${num(c.kg)}` : 'BW') : ex.type === 'abw' ? `−${num(c.kg || 0)}` : num(c.kg || 0);
/** "100 kg × 5" */
export function setText(ex, c) {
  switch (ex.type) {
    case 'weight': return `${num(c.kg || 0)} kg × ${c.reps}`;
    case 'wbw': return c.kg ? `+${num(c.kg)} kg × ${c.reps}` : `BW × ${c.reps}`;
    case 'abw': return `−${num(c.kg || 0)} kg × ${c.reps}`;
    case 'bw': return `${c.reps} reps`;
    case 'time': return fmtClock(c.sec || 0);
    default: return `${num(c.km || 0)} km${c.sec ? ' in ' + fmtClock(c.sec) : ''}`;
  }
}
/** Like setText, but with both sides where they were logged: "L 24 × 10, R 24 × 9". */
export function setBoth(ex, c) {
  const s = sidesOf(c);
  if (!s) return setText(ex, c);
  const [l, r] = s.map(x => setShort(ex, x));
  return l === r ? `${setText(ex, s[0])} each side` : `L ${l}, R ${r}`;
}
/** Compact form for the "Previous" column: "100 × 5" */
export function setShort(ex, c) {
  switch (ex.type) {
    case 'bw': return `× ${c.reps}`;
    case 'time': return fmtClock(c.sec || 0);
    case 'dist': return `${num(c.km || 0)} km`;
    default: return `${kgSigned(ex, c)} × ${c.reps}`;
  }
}
/** Added-weight label for bodyweight lifts: 10 -> "+10 kg", 0 -> "BW", -20 -> "−20 kg" */
export const extText = (ex, v) => (ex.type === 'weight' ? `${num(v)} kg` : v === 0 ? 'BW' : `${v > 0 ? '+' : '−'}${num(Math.abs(v))} kg`);

/** The CSV rows of one set: one, or one for each side. */
export function csvRow(w, ex, set, i, we) {
  const s = sidesOf(set);
  return s ? s.map((x, k) => [...csvLine(w, ex, { ...x, t: set.t }, i), 'LR'[k], we?.first ?? null]) : [[...csvLine(w, ex, set, i), null, null]];
}
function csvLine(w, ex, set, i) {
  const bw = bwAt(w.start), c = calc(ex, { ...set, r: null }, bw), d = new Date(w.start);
  const p = n => String(n).padStart(2, '0');
  const ok = c.load > 0 && c.reps >= 1 && c.reps <= 10 && ex.type !== 'bw';
  return [`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, `${p(d.getHours())}:${p(d.getMinutes())}`, w.name, gymById(w.gymId)?.name ?? null, ex.name, ex.type,
    i + 1, c.t, c.kg, c.reps, c.sec, c.km, bw, c.load == null ? null : +c.load.toFixed(2),
    ok ? +epley(c.load, c.reps).toFixed(2) : null, ok ? +brzycki(c.load, c.reps).toFixed(2) : null];
}
