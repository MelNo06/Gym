// All app data lives in memory in `S` and is persisted to IndexedDB on the device.
import { LIBRARY, FAMILIES, MUSCLES } from './library.js';
import { shade } from './colors.js';
import { dayKey, parseDay } from './util.js';

export const APP_VERSION = '1.8.0';
const DB = 'gym', STORE = 'kv', SCHEMA = 3;
const KEYS = ['exercises', 'workouts', 'routines', 'measurements', 'gyms', 'profile', 'settings', 'active', 'meta'];

export const TYPES = {
  weight: 'Weight × reps',
  wbw: 'Bodyweight + added weight',
  abw: 'Bodyweight, assisted',
  bw: 'Bodyweight reps',
  time: 'Duration',
  dist: 'Distance',
};
export const EQUIP = ['barbell', 'dumbbell', 'machine', 'smith machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other'];
export const isBW = ex => ex.type === 'wbw' || ex.type === 'abw' || ex.type === 'bw';
export const hasReps = ex => ex.type !== 'time' && ex.type !== 'dist';

const blank = () => ({
  exercises: [], workouts: [], routines: [], measurements: [], gyms: [],
  profile: {}, settings: { range: '3M' }, active: null, meta: {},
});
export const S = blank();
/** Bumped on every data change; derived caches compare against it. */
export const rev = { n: 0 };

// ---- persistence ----
// Every key is kept twice on the phone: in IndexedDB and as a copy in localStorage, each with the time it
// was written. iOS can cut the database connection while the app is in the background, after which writes
// fail without the app noticing. So each write is timed, retried on a fresh connection, and mirrored first
// (the mirror is synchronous, so it also survives the app being closed the same moment). At start-up the
// newer of the two copies wins.
let db = null;
const stamps = {}, unsaved = new Set();
/** What Me > Backup reports: when data was last written, and whether each of the two copies worked. */
export const health = { at: null, idb: true, mirror: true };
let onFail = () => {};
export const onSaveFail = fn => { onFail = fn; };

const within = (p, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('storage timeout')), ms);
  p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});
const openDB = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => { const d = r.result; d.onclose = () => { if (db === d) db = null; }; res(d); };
  r.onerror = () => rej(r.error);
});
async function connect() {
  if (!db) db = await within(openDB(), 2500);
  return db;
}
const drop = () => { try { db?.close(); } catch { /* already gone */ } db = null; };
const pause = ms => new Promise(r => setTimeout(r, ms));

/** Run a transaction, reconnecting when the connection turns out to be dead. */
async function withDB(run) {
  let err;
  for (let i = 0; i < 3; i++) {
    try { if (i) await pause(150 * i); return await within(run(await connect()), 4000); } catch (e) { err = e; drop(); }
  }
  throw err;
}
const idbRead = key => withDB(d => new Promise((res, rej) => {
  const st = d.transaction(STORE).objectStore(STORE), v = st.get(key), t = st.get(key + '@');
  t.onsuccess = () => res(v.result === undefined ? null : { v: v.result, t: t.result || 0 });
  v.onerror = t.onerror = () => rej(v.error || t.error);
}));
const idbWrite = key => withDB(d => new Promise((res, rej) => {
  const tx = d.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
  st.put(S[key], key); st.put(stamps[key], key + '@');
  tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error || new Error('aborted'));
}));
function mirrorRead(key) {
  try {
    const m = JSON.parse(localStorage.getItem('gym2:' + key));
    if (m) return m;
    const old = localStorage.getItem('gym:' + key);          // up to 1.3.2, used when IndexedDB did not open
    return old == null ? null : { v: JSON.parse(old), t: 0 };
  } catch { return null; }
}
function mirrorWrite(key) {
  try { localStorage.setItem('gym2:' + key, JSON.stringify({ t: stamps[key], v: S[key] })); return true; } catch {
    try { localStorage.removeItem('gym2:' + key); } catch { /* no localStorage at all */ }
    return false;
  }
}
async function write(key) {
  stamps[key] = Math.max(Date.now(), (stamps[key] || 0) + 1);
  const copy = health.mirror = mirrorWrite(key);
  if (copy) health.at = Date.now();
  unsaved.add(key);
  try {
    await idbWrite(key);
    unsaved.delete(key); health.idb = true; health.at = Date.now();
  } catch (e) {
    console.error('save failed', key, e);
    health.idb = false;
    if (!copy) onFail();
  }
}
/** Called when the app comes back to the front: checks the connection and repeats writes that did not get through. */
export async function wakeStorage() {
  try { await idbRead('meta'); } catch { return; }
  for (const k of [...unsaved]) await write(k);
}

export async function init() {
  const behind = [];
  let idbOk = true;
  for (const k of KEYS) {
    let a = null;
    if (idbOk) try { a = await idbRead(k); } catch (e) { idbOk = health.idb = false; console.warn('IndexedDB unavailable, using the copy', e); }
    const b = mirrorRead(k), use = b && (!a || b.t > a.t) ? b : a;
    if (!use) continue;
    if (use.v != null) S[k] = use.v;
    stamps[k] = use.t;
    if (use === b ? idbOk : !b) behind.push(k);              // bring the other copy up to date
  }
  health.at = Math.max(0, ...Object.values(stamps)) || null;
  normalize();
  for (const k of behind) write(k);
}

function normalize() {
  const d = blank();
  for (const k of KEYS) if (S[k] == null && k !== 'active') S[k] = d[k];
  S.settings = { ...d.settings, ...S.settings };
  // ---- upgrades from older versions (each step is safe to run again) ----
  const dirty = new Set();
  // 1.5: ten coloured muscle groups became twenty muscles in five categories. Built-in exercises take their new
  // muscle from the library. For the user's own ones, "shoulders", "arms" and "back" are too coarse to translate,
  // so those start without a muscle and the Exercises tab asks for it.
  if (!S.meta.muscles) {
    const lib = new Map(LIBRARY.map(e => [e.id, e.group]));
    for (const e of S.exercises) {
      const old = 'group' in e ? e.group : e.muscle;
      e.group = lib.get(e.id) || (muscleMap.has(old) ? old : null); delete e.muscle;
    }
    S.meta.muscles = true; delete S.meta.groupsSeeded; dirty.add('exercises').add('meta');
  }
  if (!S.meta.smith) {                             // 1.6: the Smith machine is its own equipment
    const lib = new Set(LIBRARY.filter(e => e.equip === 'smith machine').map(e => e.id));
    for (const e of S.exercises) if (lib.has(e.id) && e.equip === 'machine') e.equip = 'smith machine';
    S.meta.smith = true; dirty.add('exercises').add('meta');
  }
  if (!S.meta.sides) {                             // 1.8: exercises done one arm or leg at a time
    const lib = new Set(LIBRARY.filter(e => e.sides).map(e => e.id));
    for (const e of S.exercises) if (lib.has(e.id) && e.sides == null) e.sides = true;
    S.meta.sides = true; dirty.add('exercises').add('meta');
  }
  S.gyms.forEach((g, i) => {                       // 1.2: a gym has a shade, not a colour of its own
    if (g.shade == null) { g.shade = [0, 1, -1, 2, -2][i % 5]; delete g.color; dirty.add('gyms'); }
  });
  // Merge built-in exercises that are new to this device. Never overwrite the user's edits.
  const have = new Set(S.exercises.map(e => e.id));
  const removed = new Set(S.meta.removedBuiltin || []);
  for (const e of LIBRARY) if (!have.has(e.id) && !removed.has(e.id)) {
    S.exercises.push({ ...e }); dirty.add('exercises');
  }
  sortAll();
  rev.n++;
  for (const k of dirty) write(k);
}

function sortAll() {
  S.exercises.sort((a, b) => a.name.localeCompare(b.name));
  S.workouts.sort((a, b) => a.start - b.start);
  S.measurements.sort((a, b) => a.date.localeCompare(b.date));
}

let activeTimer = 0;
/** Persist the given keys. Everything is written at once except the in-progress workout, which is debounced. */
export function save(...keys) {
  if (keys.some(k => k !== 'active')) { sortAll(); requestPersist(); }
  // Only these keys feed the statistics, so only they invalidate the derived caches.
  if (keys.some(k => k === 'exercises' || k === 'workouts' || k === 'measurements' || k === 'gyms')) rev.n++;
  for (const k of keys) {
    if (k === 'active') {
      clearTimeout(activeTimer);
      activeTimer = setTimeout(() => { activeTimer = 0; write('active'); }, 250);
    } else write(k);
  }
}
export function flush() {
  if (activeTimer) { clearTimeout(activeTimer); activeTimer = 0; write('active'); }
}

let exMap = null, exMapRev = -1;
export function exById(id) {
  if (exMapRev !== rev.n) { exMap = new Map(S.exercises.map(e => [e.id, e])); exMapRev = rev.n; }
  return exMap.get(id);
}

/** Body weight valid on a given day: the latest entry on or before it, else the earliest entry, else null. */
export function bwAt(ms) {
  const m = S.measurements;
  if (!m.length) return null;
  const key = dayKey(ms);
  let found = null;
  for (const e of m) { if (e.kg == null) continue; if (e.date <= key) found = e; else { if (!found) found = e; break; } }
  return found ? found.kg : null;
}

// ---- persistence request & info ----
let asked = false;
export async function requestPersist() {
  if (asked || !navigator.storage?.persist) return;
  asked = true;
  try { await navigator.storage.persist(); } catch { /* best effort */ }
}
export async function storageInfo() {
  const out = { persisted: null, usage: null };
  try {
    if (navigator.storage?.persisted) out.persisted = await navigator.storage.persisted();
    if (navigator.storage?.estimate) out.usage = (await navigator.storage.estimate()).usage;
  } catch { /* ignore */ }
  return out;
}

// ---- backup ----
export function exportData() {
  const data = {};
  for (const k of KEYS) if (k !== 'active') data[k] = S[k];
  return { app: 'gym', schema: SCHEMA, version: APP_VERSION, exportedAt: new Date().toISOString(), data };
}
/** Replaces everything on this device with the contents of a backup file. Throws on a file that is not a Gym backup. */
export function importData(obj) {
  if (!obj || obj.app !== 'gym' || !obj.data || !Array.isArray(obj.data.workouts)) throw new Error('This file is not a Gym backup.');
  if (obj.schema > SCHEMA) throw new Error('This backup was made by a newer version of the app. Update the app first.');
  const d = blank();
  for (const k of KEYS) if (k !== 'active') S[k] = obj.data[k] ?? d[k];
  S.active = null;
  normalize();
  for (const k of KEYS) write(k);
}
export function wipe() {
  Object.assign(S, blank());
  normalize();
  for (const k of KEYS) write(k);
}

/** Takes out what the demo put in and keeps everything the user logged next to it. */
export function removeDemo() {
  const mine = x => !String(x.id).startsWith('demo');
  S.workouts = S.workouts.filter(mine); S.routines = S.routines.filter(mine); S.gyms = S.gyms.filter(mine);
  // Demo weigh-ins carry a demo id since 1.4. Before that they looked like real ones, so all of them go.
  S.measurements = S.meta.demo === true ? [] : S.measurements.filter(mine);
  if (S.profile.birth === '2001-03-14') S.profile = {};
  for (const w of [...S.workouts, S.active].filter(Boolean)) if (String(w.gymId).startsWith('demo')) w.gymId = null;
  delete S.meta.demo;
  save(...KEYS);
}

/** One row per logged set (two when left and right were logged separately), for analysis in Python or a spreadsheet. */
export function toCSV(rowFn) {
  const head = ['date', 'start_time', 'workout', 'gym', 'exercise', 'type', 'set_no', 'set_type', 'kg', 'reps', 'seconds', 'km',
    'bodyweight_kg', 'load_kg', 'e1rm_epley_kg', 'e1rm_brzycki_kg', 'side', 'started_with'];
  const q = v => (v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const lines = [head.join(',')];
  for (const w of S.workouts) for (const we of w.exercises) {
    const ex = exById(we.exId);
    if (!ex) continue;
    we.sets.forEach((set, i) => lines.push(...rowFn(w, ex, set, i, we).map(r => r.map(q).join(','))));
  }
  return lines.join('\n');
}

export const gymById = id => (id ? S.gyms.find(g => g.id === id) || null : null);
const familyMap = new Map(FAMILIES.map(f => [f.id, f]));
/** Colour key of a category: the user's choice, else the default. */
export const familyColor = id => S.settings.colors?.[id] || familyMap.get(id)?.color;
export const familyById = id => familyMap.get(id) || null;
/** A muscle: { id, name, family, color }. `color` follows the category. Exercises refer to it by `group`. */
const muscleMap = new Map(MUSCLES.map(m => [m.id, { ...m, get color() { return familyColor(m.family); } }]));
export const groupById = id => muscleMap.get(id) || null;
/** Category of an exercise. Without a muscle it counts as Other. */
export const familyOf = ex => groupById(ex?.group)?.family || 'other';
export const isCardio = ex => ex?.group === 'cardio';
/** Can left and right be logged separately? Not for distances and cardio. */
export const canSplit = ex => !!ex && ex.type !== 'dist' && !isCardio(ex);
/** "leg" or "arm", for texts about exercises done one side at a time. */
export const limb = ex => (familyOf(ex) === 'legs' ? 'leg' : 'arm');
/** Colour of an exercise: its category's colour at a gym shade level (0 = plain). Grey without a muscle. */
export const exColor = (ex, level = 0) => shade(groupById(ex?.group)?.color, level);

export const SET_TYPES = { n: 'Normal', w: 'Warm-up', d: 'Drop set', f: 'To failure' };
export { parseDay };
