// fit.js reads a few browser globals when it loads
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener() {} };
import assert from 'node:assert/strict';
import { S, rev, bwAt, groupById, familyOf, exColor } from '../js/store.js';
import { LIBRARY, MUSCLES, FAMILIES } from '../js/library.js';
import { PALETTE, shade } from '../js/colors.js';
import * as st from '../js/stats.js';
import { makeDemo } from '../js/demo.js';
import { DAY } from '../js/util.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
// formulas
near(st.epley(100, 5), 116.6666667, 1e-6); near(st.brzycki(100, 5), 112.5);
near(st.epley(100, 10), st.brzycki(100, 10)); near(st.epley(100, 10), 133.3333333, 1e-6);
assert.deepEqual(st.e1rm(100, 1), { lo: 100, hi: 100, mid: 100 });
assert.equal(st.e1rm(100, 11), null); assert.equal(st.e1rm(0, 5), null);
assert.equal(new Set(LIBRARY.map(e => e.id)).size, LIBRARY.length, 'duplicate library ids');
console.log('library size', LIBRARY.length);

// hand-built log
const now = Date.UTC(2026, 10, 14, 12);
S.exercises = LIBRARY.map(e => ({ ...e }));
const B = 'lib-bench-press', P = 'lib-pull-up';
const day = n => now - n * DAY;
S.measurements = [{ id: 'a', date: '2026-01-01', kg: 80 }];
S.workouts = [
  { id: 'w1', name: 'A', start: day(30), end: day(30) + 36e5, exercises: [{ exId: B, sets: [{ t: 'w', kg: 60, reps: 5 }, { t: 'n', kg: 100, reps: 5 }, { t: 'n', kg: 100, reps: 4 }] }, { exId: P, sets: [{ t: 'n', reps: 8 }] }] },
  { id: 'w2', name: 'B', start: day(20), end: day(20) + 36e5, exercises: [{ exId: B, sets: [{ t: 'n', kg: 102.5, reps: 5 }, { t: 'n', kg: 90, reps: 12 }] }, { exId: P, sets: [{ t: 'n', kg: 10, reps: 5 }] }] },
  { id: 'w3', name: 'C', start: day(5), end: day(5) + 36e5, exercises: [{ exId: B, sets: [{ t: 'n', kg: 100, reps: 5 }] }] },
];
rev.n++;
const ix = st.idx();
const bs = st.sessionsOf(B);
assert.equal(bs.length, 3);
assert.equal(bs[0].sets.length, 2, 'warm-up excluded');
near(bs[0].vol, 900); near(bs[0].rm.mid, (116.6666667 + 112.5) / 2, 1e-6);
assert.equal(bs[0].prs.size, 0, 'no PRs in the first session');
// second session: 102.5x5 beats 1RM and weight; 90x12 = 1080 beats set volume 500
assert.deepEqual(bs[1].prs.get(0), ['rm', 'wt']); assert.deepEqual(bs[1].prs.get(1), ['vol']);
assert.equal(bs[2].prs.size, 0);
assert.equal(st.workoutStats(S.workouts[1]).prs, 3 + 2); // + pull-up: rm, wt
// pull-up uses body weight
const ps = st.sessionsOf(P);
assert.equal(bwAt(day(30)), 80);
near(ps[0].sets[0].load, 80); near(ps[1].sets[0].load, 90); near(ps[1].vol, 450);
near(ps[1].rm.mid, (st.epley(90, 5) + st.brzycki(90, 5)) / 2);
assert.deepEqual(ps[1].prs.get(0), ['rm', 'wt']);
// records and rep maxes
const r = st.records(B);
near(r.top.v, 102.5); assert.equal(r.top.set.reps, 5); near(r.setVol.v, 1080); near(r.sessVol.v, 102.5 * 5 + 1080);
const rb = st.repBest(B);
assert.equal(rb[1], null, 'a set counts only at its own reps'); near(rb[4].ext, 100); near(rb[5].ext, 102.5); assert.equal(rb[6], null); near(rb[12].ext, 90);
// prev sets
assert.equal(st.prevSets(B, now, null).sets.length, 1); assert.equal(st.prevSets(B, day(10), null).sets.length, 2);
assert.equal(st.prevSets(B, now, 'w3').sets.length, 2);
near(rb[12].ext, 90); assert.equal(rb[13], null); assert.equal(rb.length, 21);
// trend: perfectly linear +3 kg / 30.4375 d
const tr = st.trend([0, 10, 20, 30.4375].map(d => ({ x: now + d * DAY, y: 100 + 3 * d / 30.4375 })));
near(tr.perMonth, 3, 1e-9); near(tr.pct, 3, 1e-9);
assert.equal(st.trend([{ x: 0, y: 1 }, { x: 1, y: 2 }]), null);
// live PRs against history
const live = st.livePRs(S.exercises.find(e => e.id === B), [{ t: 'n', kg: 105, reps: 5, done: true }, { t: 'n', kg: 110, reps: 3, done: false }], 80);
assert.deepEqual(live.get(0), ['rm', 'wt']);
assert.equal(st.streakWeeks(now) >= 0, true);

// ---- gyms: previous values and records are kept per gym ----
S.gyms = [{ id: 'g1', name: 'One', shade: 0 }, { id: 'g2', name: 'Two', shade: 2 }];
S.workouts[0].gymId = 'g1'; S.workouts[1].gymId = 'g2'; S.workouts[2].gymId = 'g1';
S.workouts.push({ id: 'w4', name: 'D', gymId: 'g2', start: day(2), end: day(2) + 36e5, exercises: [{ exId: B, sets: [{ t: 'n', kg: 95, reps: 7.5 }] }] });
rev.n++;
const gb = st.sessionsOf(B);
assert.equal(gb[1].prs.size, 0, 'first session at a new gym sets the baseline');     // 102.5x5 at g2
assert.equal(gb[2].prs.size, 0);                                                      // 100x5 at g1 equals the g1 best
assert.equal(gb[3].prs.size, 0, '95x7.5 at g2 beats nothing at g2');                  // 1RM 118.8 < 119.6 ... see below
near(gb[3].sets[0].vol, 95 * 7.5); near(gb[3].rm.mid, (st.epley(95, 7.5) + st.brzycki(95, 7.5)) / 2);
assert.deepEqual(st.gymsOf(B), ['g1', 'g2']);
assert.deepEqual(st.prevSets(B, now, null, 'g1'), { sets: S.workouts[2].exercises[0].sets, other: false });
assert.deepEqual(st.prevSets(B, now, null, 'g2'), { sets: S.workouts[3].exercises[0].sets, other: false });
assert.equal(st.prevSets(B, now, null, null).other, true, 'falls back to another gym');
near(st.records(B, 'g1').top.v, 100); near(st.records(B, 'g2').top.v, 102.5); near(st.records(B).top.v, 102.5);
near(st.repBest(B, 'g2')[7].ext, 95); assert.equal(st.repBest(B, 'g2')[8], null); near(st.repBest(B, 'g1')[5].ext, 100); assert.equal(st.repBest(B, 'g1')[6], null);
// live PR at g1 compares with g1 only: 102.5 is a record there although g2 already has it
assert.deepEqual(st.livePRs(S.exercises.find(e => e.id === B), [{ t: 'n', kg: 102.5, reps: 5, done: true }], 80, 'g1').get(0), ['rm', 'wt', 'vol']);
assert.equal(st.livePRs(S.exercises.find(e => e.id === B), [{ t: 'n', kg: 102.5, reps: 5, done: true }], 80, 'g2').size, 0);
// ---- muscles, categories, colours ----
for (const e of LIBRARY) assert.ok(groupById(e.group), 'no muscle: ' + e.name);
assert.ok(MUSCLES.every(m => FAMILIES.some(f => f.id === m.family)));
const fam = n => { const e = LIBRARY.find(x => x.name === n); assert.ok(e, n); return familyOf(e); };
for (const [f, names] of Object.entries({
  push: ['Bench Press', 'Overhead Press', 'Front Raise (Cable)', 'Triceps Pushdown', 'Dip'],
  pull: ['Pull-Up', 'Bent-Over Row', 'Deadlift', 'Rack Pull', 'Back Extension', 'Barbell Curl', 'Shrug', 'Face Pull', 'Reverse Fly (Machine)'],
  legs: ['Squat', 'Romanian Deadlift', 'Sumo Deadlift', 'Trap Bar Deadlift', 'Hip Thrust', 'Hip Abduction (Machine)', 'Hip Adduction (Machine)', 'Seated Calf Raise'],
  other: ['Lateral Raise (Cable)', 'Upright Row', 'Wrist Curl', 'Dead Hang', 'Plank', 'Clean', 'Burpee', 'Cable External Rotation'], cardio: ['Running', 'Stair Climber'],
})) for (const n of names) assert.equal(fam(n), f, n);
const col = n => exColor(LIBRARY.find(e => e.name === n));
assert.equal(col('Bench Press'), PALETTE.green[2]); assert.equal(col('Deadlift'), PALETTE.orange[2]); assert.equal(col('Squat'), PALETTE.indigo[2]); assert.equal(col('Plank'), PALETTE.grey[2]);
S.settings.colors = { pull: 'red' }; assert.equal(col('Deadlift'), PALETTE.red[2]); delete S.settings.colors;
rev.n++;
const gsw = st.groupSets(day(35), now, 'week');
const sumBy = k => gsw.reduce((a, b) => a + (b.by[k] || 0), 0);
assert.equal(sumBy('chest'), 2 + 2 + 1 + 1, 'bench working sets, warm-up left out'); assert.equal(sumBy('lats'), 2); assert.equal(sumBy(''), 0);
assert.equal(gsw.reduce((a, b) => a + b.total, 0), 8);
assert.equal(shade('green', 0), PALETTE.green[2]); assert.equal(shade('green', 2), PALETTE.green[0]); assert.equal(shade('green', -2), PALETTE.green[4]); assert.equal(shade(undefined, 1).length, 7);
S.gyms = [];

// ---- supersets and progress ----
const A = n => ({ exId: n, sets: [{ done: true }, { done: false }] }), [a, b2, c2, d2] = ['a', 'b', 'c', 'd'].map(A), list = [a, b2, c2, d2];
st.joinSuperset(list, a, [d2], 's1'); assert.deepEqual(list.map(x => x.exId), ['a', 'd', 'b', 'c']);
const fresh = A('e'); st.joinSuperset(list, a, [fresh], 's2'); assert.deepEqual(list.map(x => x.exId), ['a', 'd', 'e', 'b', 'c']); assert.equal(fresh.ss, 's1');
assert.deepEqual(st.blocks(list).map(b => b.items.length), [3, 1, 1]);
st.joinSuperset(list, c2, [d2], 's3'); assert.deepEqual(st.blocks(list).map(b => b.items.map(x => x.exId).join('')), ['ae', 'b', 'cd']);
list.splice(list.indexOf(d2), 1); st.tidySupersets(list); assert.equal(c2.ss, undefined, 'a superset of one is dissolved');
assert.equal(st.progress({ exercises: list }).n, 8); assert.equal(st.progress({ exercises: list }).done, 4);

// ---- cardio time ----
S.workouts.push({ id: 'c1', name: 'Run', start: day(1), end: day(1) + 36e5, exercises: [{ exId: 'lib-running', sets: [{ t: 'n', km: 5, sec: 1500 }, { t: 'n', km: 1, sec: 400 }] }, { exId: B, sets: [{ t: 'n', kg: 1, reps: 1 }] }] },
  { id: 'c2', name: 'Bike', start: day(1) + 1, end: day(1) + 2, exercises: [{ exId: 'lib-cycling', sets: [{ t: 'n', km: 20 }] }] }); rev.n++;
const cb = st.cardioBins(day(10), now, 'week').reduce((a, b) => ({ ...a, ...b.by }), {});
assert.deepEqual(cb, { 'lib-running': { sec: 1900, km: 6, n: 1 }, 'lib-cycling': { sec: 0, km: 20, n: 1 } });
assert.equal(LIBRARY.filter(e => e.equip === 'smith machine').length, 5);

// ---- screen fit: [case, input, expected] ----
const { fitFor } = await import('../js/fit.js');
const air = { installed: true, screenW: 420, screenH: 912, w: 420, top: 68, bottom: 34 };
assert.deepEqual(fitFor({ ...air, h: 844 }), { under: true, sb: 0 }, 'old icon, short window');
assert.deepEqual(fitFor({ ...air, h: 912 }), { under: true, sb: null }, 'old icon, full window: normal bottom inset');
assert.deepEqual(fitFor({ ...air, h: 844, top: 0 }), { under: false, sb: null }, 'new icon below the status bar');
assert.deepEqual(fitFor({ ...air, h: 700, installed: false, top: 0 }), { under: false, sb: null }, 'browser');

// demo data sanity
const demo = makeDemo(now);
S.workouts = demo.data.workouts; S.measurements = demo.data.measurements; S.gyms = demo.data.gyms; rev.n++;
S.workouts.sort((a, b) => a.start - b.start);
const bench = st.sessionsOf(B), pull = st.sessionsOf(P);
console.log('demo workouts', S.workouts.length, 'bench sessions', bench.length, 'pull-up sessions', pull.length);
console.log('bench e1RM first/last', bench[0].rm.mid.toFixed(1), bench.at(-1).rm.mid.toFixed(1));
console.log('pull-up first/last', JSON.stringify(pull[0].w.exercises[pull[0].ei].sets), JSON.stringify(pull.at(-1).w.exercises[pull.at(-1).ei].sets), 'bw', pull.at(-1).bw);
console.log('dip last', JSON.stringify(st.sessionsOf('lib-dip').at(-1).w.exercises.find(e => e.exId === 'lib-dip').sets));
for (const w of S.workouts) for (const we of w.exercises) { assert.ok(S.exercises.find(e => e.id === we.exId), 'unknown ' + we.exId); for (const s of we.sets) assert.ok(s.reps == null || s.reps >= 1); }
const b = st.bins(now - 91 * DAY, now, 'week'); console.log('weekly bins', b.map(x => x.n).join(' '));
console.log('streak', st.streakWeeks(now), 'PR total', [...st.idx().wstats.values()].reduce((a, x) => a + x.prs, 0));
const lp = st.sessionsOf('lib-lat-pulldown'); console.log('lat pulldown top by gym', lp.filter(x => x.gym === 'demo-g1').at(-1).top.ext, lp.filter(x => x.gym === 'demo-g2').at(-1).top.ext, 'gyms', JSON.stringify(st.gymsOf('lib-lat-pulldown')));
console.log('OK');

// ---- left and right ----
{
  const ex = { type: 'weight' }, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  const c = st.calc(ex, { kg: 24, reps: 10, r: { kg: 24, reps: 9 } }, 80);
  assert.equal(c.reps, 9); near(c.vol, 24 * 19); near(c.one, 216); assert.equal(c.allReps, 19); near(c.rm.mid, st.e1rm(24, 9).mid);
  assert.equal(st.calc(ex, { kg: 22, reps: 10, r: { kg: 24, reps: 9 } }, 80).kg, 22);
  assert.equal(st.calc(ex, { kg: 24, reps: 0, r: { kg: 24, reps: 9 } }, 80).reps, 9, 'a side with 0 reps was not trained');
  assert.equal(st.calc({ type: 'wbw' }, { reps: 6, r: { reps: 8 } }, null).reps, 6, 'works without a body weight');
  assert.equal(st.calc({ type: 'time' }, { sec: 60, r: { sec: 45 } }, 80).sec, 45);
  const sm = st.summarize(ex, [{ kg: 24, reps: 10, r: { kg: 24, reps: 9 } }, { t: 'w', kg: 10, reps: 5, r: { kg: 10, reps: 5 } }], 80);
  assert.equal(sm.sets.length, 1); near(sm.vol, 456); assert.equal(sm.reps, 19); assert.equal(sm.maxReps, 9);
  assert.equal(st.setBoth(ex, c), 'L 24 × 10, R 24 × 9'); assert.equal(st.setBoth(ex, { kg: 24, reps: 9, r: { kg: 24, reps: 9 } }), '24 kg × 9 each side');
  assert.equal(st.setText(ex, c), '24 kg × 9'); assert.equal(st.setBoth(ex, { kg: 20, reps: 5 }), '20 kg × 5');
  const w = { start: Date.now(), name: 'x' }, rows = st.csvRow(w, { ...ex, name: 'B' }, { t: 'n', kg: 24, reps: 10, r: { kg: 24, reps: 9 } }, 0, { first: 'R' });
  assert.equal(rows.length, 2); assert.deepEqual(rows.map(r => r.slice(-2)), [['L', 'R'], ['R', 'R']]); assert.deepEqual(rows.map(r => r[9]), [10, 9]);
  assert.equal(rows[0].length, 18);
  console.log('left and right ok');
}
