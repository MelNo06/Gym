// The set-logging screen. One component, three modes:
//   active  - the workout running right now (auto-saved after every change)
//   edit    - changing or back-filling a saved workout
//   routine - building a routine (no tick column, values are targets)
import { h, icon, uid, num, parseNum, fmtClock, big, dayKey, parseDay, pad } from '../util.js';
import { S, save, flush, exById, bwAt, isBW, gymById, groupById, exColor, canSplit, limb, SET_TYPES } from '../store.js';
import { livePRs, liveStats, prevSets, lastFirst, setShort, PR_LABEL, blocks, tidySupersets, joinSuperset } from '../stats.js';
import { pushPage, back, sheet, actionSheet, confirmBox, toast, hideToast, refresh, field, topPage } from '../ui.js';
import { swipeable } from '../swipe.js';
import { gymDot, exDot, progressBar } from './common.js';
import { openPicker, openSideForm } from './picker.js';
import { openExercise } from './exercise.js';
import { openWorkout } from './history.js';

const FIELDS = {
  weight: [['kg', 'kg', 'decimal'], ['reps', 'Reps', 'decimal']],
  wbw: [['kg', '+ kg', 'decimal'], ['reps', 'Reps', 'decimal']],
  abw: [['kg', '− kg', 'decimal'], ['reps', 'Reps', 'decimal']],
  bw: [['reps', 'Reps', 'decimal']],
  time: [['min', 'Min', 'numeric'], ['s', 'Sec', 'numeric']],
  dist: [['km', 'km', 'decimal'], ['min', 'Min', 'decimal']],
};
const getField = (ex, set, f) =>
  f === 'min' ? (set.sec == null ? null : ex.type === 'dist' ? +(set.sec / 60).toFixed(2) : Math.floor(set.sec / 60))
    : f === 's' ? (set.sec == null ? null : set.sec % 60) : set[f] ?? null;

/** Values typed for one side ('l' is also the only side of a normal set) into `set`. */
function readSide(ex, set, rowEl, side) {
  const v = {};
  rowEl.querySelectorAll(`input[data-side="${side}"]`).forEach(inp => { v[inp.dataset.f] = parseNum(inp.value); });
  if (ex.type === 'time') set.sec = v.min == null && v.s == null ? null : Math.round(Math.abs(v.min || 0) * 60 + Math.abs(v.s || 0));
  else if (ex.type === 'dist') { set.km = v.km == null ? null : Math.abs(v.km); set.sec = v.min == null ? null : Math.round(Math.abs(v.min) * 60); }
  else {
    if ('kg' in v) set.kg = v.kg == null ? null : Math.abs(v.kg);
    set.reps = v.reps == null ? null : +Math.abs(v.reps).toFixed(2);   // half reps such as 7.5 are allowed
  }
}
const VALUES = ['kg', 'reps', 'sec', 'km'];
const values = s => { const o = {}; for (const k of VALUES) if (s?.[k] != null) o[k] = s[k]; return o; };
/** mode: '' = normal set, 'two' = own line for left and right, 'one' = one line that counts for both sides. */
function readRow(ex, set, rowEl, mode) {
  readSide(ex, set, rowEl, 'l');
  if (mode === 'two') readSide(ex, set.r ||= {}, rowEl, 'r');
  else if (mode === 'one') set.r = values(set);
}
const amount = s => s.reps ?? s.sec ?? null;
const whole = (ex, s) => amount(s) != null && (ex.type !== 'weight' || s.kg != null);
// Per side, 0 reps is allowed on one of them: that side was not trained.
const valid = (ex, set) => set.r ? whole(ex, set) && whole(ex, set.r) && (amount(set) > 0 || amount(set.r) > 0) :
  ex.type === 'time' ? set.sec > 0 : ex.type === 'dist' ? set.km > 0 : set.reps > 0 && (ex.type !== 'weight' || set.kg != null);
const hasOwn = s => VALUES.some(k => s?.[k] != null);
const hasValue = s => hasOwn(s) || hasOwn(s.r);
const sameSides = s => !hasOwn(s.r) || VALUES.every(k => (s[k] ?? null) === (s.r[k] ?? null));
const sideOf = (s, side) => (side === 'r' ? s?.r || s : s) || null;
const firstOf = we => (we.first ? { first: we.first } : {});   // side the exercise was started with, 'L' or 'R'
const ssOf = we => (we.ss ? { ss: we.ss } : {});      // superset id, carried along wherever an exercise entry is copied
const clean = s => {
  return { t: s.t || 'n', ...values(s), ...(hasOwn(s.r) ? { r: values(s.r) } : {}) };
};
export const defaultName = (ms = Date.now()) => {
  const hr = new Date(ms).getHours();
  return (hr < 5 ? 'Night' : hr < 12 ? 'Morning' : hr < 17 ? 'Afternoon' : 'Evening') + ' workout';
};

let activePage = null;

/** Ask which gym. Resolves to a gym id, null for "no gym", or undefined when the sheet is dismissed. */
export function chooseGym(current, title = 'Which gym are you in?') {
  return new Promise(res => {
    let picked;
    const row = (g, id) => h('button', { class: 'action row' + (current === id ? ' on' : ''), onclick: () => { picked = id; close(); } }, gymDot(g), h('span', null, g ? g.name : 'No gym'));
    const close = sheet(() => [...S.gyms.map(g => row(g, g.id)), row(null, null)], { title, onClose: () => res(picked) });
  });
}

/** Start a workout, optionally from a routine or an earlier workout ({name, exercises, id}). */
export async function startWorkout(from) {
  if (S.active) {
    const ok = await confirmBox({ title: 'A workout is already running', text: 'Starting a new one discards the workout in progress.', ok: 'Discard and start new', cancel: 'Keep current workout', danger: true });
    if (!ok) return;
  }
  // With several gyms, ask where this workout happens. With one, use it.
  let gymId = null;
  if (S.gyms.length === 1) gymId = S.gyms[0].id;
  else if (S.gyms.length > 1) {
    gymId = await chooseGym(gymById(S.settings.lastGym)?.id);
    if (gymId === undefined) return;
    S.settings.lastGym = gymId; save('settings');
  }
  S.active = {
    id: uid(), name: from ? from.name : defaultName(), start: Date.now(), notes: '', routineId: from?.routineId || null, gymId,
    exercises: from ? tidySupersets(from.exercises.filter(we => exById(we.exId)).map(we => ({
      exId: we.exId, ...ssOf(we), notes: '', sets: (we.sets.length ? we.sets : [{ t: 'n' }]).map(s => ({ t: s.t || 'n', done: false, h: clean(s) })),
    }))) : [],
  };
  save('active'); flush(); refresh();
  resumeWorkout();
}
export function resumeWorkout() {
  if (!S.active || (activePage && topPage() === activePage)) return;
  openEditor(S.active, 'active');
}

/** opts: { isNew } for edit/routine mode */
export function openEditor(draft, mode, opts = {}) {
  const live = mode === 'active', routine = mode === 'routine';
  const bw = routine ? null : bwAt(draft.start);
  let dirty = false, durEl = null, volEl = null, bar = null, cardsEl = null, timer = 0;

  const stats = () => {
    if (!live) return;
    const st = liveStats(draft, bw);
    if (volEl) volEl.textContent = big(st.vol) + ' kg';
    bar?.update();
  };
  const touch = () => {
    if (live) { save('active'); stats(); }
    else if (!dirty) {
      dirty = true;
      page.guard = () => confirmBox({ title: 'Discard your changes?', ok: 'Discard', cancel: 'Keep editing', danger: true });
    }
  };

  // ---- one set row ----
  function hints(ex, we, si, prev) {
    const set = we.sets[si], warm = set.t === 'w';
    let prevSet = null;
    if (prev) {
      const k = we.sets.slice(0, si).filter(x => (x.t === 'w') === warm).length;
      prevSet = prev.filter(x => (x.t === 'w') === warm)[k] || null;
    }
    let hint = prevSet || (set.h && hasValue(set.h) ? set.h : null);
    for (let j = si - 1; !hint && j >= 0; j--) if (hasValue(we.sets[j])) hint = we.sets[j];
    if (!hint && prev) hint = prev.filter(x => x.t !== 'w').at(-1) || null;
    return { prevSet, hint };
  }

  /** Is this entry logged per side? Old sets from before the exercise was switched stay as they were. */
  const split = (ex, we) => canSplit(ex) && (we.sets.some(s => s.r) || (!!ex.sides && !(mode === 'edit' && we.sets.some(s => s.done && hasOwn(s)))));
  function row(ex, we, si, prev, cardEl, sided) {
    const set = we.sets[si];
    // With L|R switched off, one line counts for both sides. A set whose sides differ always shows both.
    const rm = !sided ? '' : (routine || ex.oneLine) && sameSides(set) ? 'one' : 'two';
    const { prevSet, hint } = hints(ex, we, si, prev);
    const label = set.t === 'n' || !set.t ? String(we.sets.slice(0, si + 1).filter(x => x.t !== 'w').length) : set.t.toUpperCase();
    const el = h('div', { class: `set-row${sided ? ' sided' : ''}${rm === 'two' ? ' two' : ''} t-${set.t || 'n'}${set.done ? ' done' : ''}`, 'data-i': si });
    const sideInputs = side => FIELDS[ex.type].map(([f, lab, kb]) => {
      const own = side === 'r' ? set.r || {} : set;
      const v = getField(ex, own, f), hs = sideOf(hint, side), hv = hs ? getField(ex, hs, f) : null;
      return h('input', {
        class: 'cell-in', type: 'text', inputmode: kb, 'data-f': f, 'data-side': side, 'data-ph': hv == null ? '' : num(hv), autocomplete: 'off', enterkeyhint: 'done',
        'aria-label': rm === 'two' ? `${side === 'l' ? 'Left' : 'Right'} ${lab}` : lab,
        value: v == null ? '' : num(v), placeholder: hv == null ? '' : num(hv),
        onfocus: e => setTimeout(() => { try { e.target.setSelectionRange(0, 99); } catch { /* not selectable */ } }, 0),
        oninput: () => {
          readRow(ex, set, el, rm); mirror();
          if (set.done && !valid(ex, set)) { set.done = false; el.classList.remove('done'); }
          touch();
          if (live && set.done) paintPRs(cardEl, we, ex);
        },
      });
    });
    const lefts = sideInputs('l'), rights = rm === 'two' ? sideInputs('r') : [], inputs = [...lefts, ...rights];
    /** An empty field suggests what was typed for the other side, else the value from last time. */
    const mirror = () => rights.forEach((b, i) => {
      const a = lefts[i];
      a.placeholder = b.value.trim() || a.dataset.ph; b.placeholder = a.value.trim() || b.dataset.ph;
    });
    mirror();
    const fill = () => {
      if (!prevSet || set.done) return;
      inputs.forEach(inp => { const pv = getField(ex, sideOf(prevSet, inp.dataset.side), inp.dataset.f); inp.value = pv == null ? '' : num(pv); });
      readRow(ex, set, el, rm); mirror(); touch();
    };
    const toggle = () => {
      if (!set.done) {
        inputs.forEach(inp => { if (inp.value.trim() === '' && inp.placeholder) inp.value = inp.placeholder; });
        readRow(ex, set, el, rm); mirror();
        if (!valid(ex, set)) {
          el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
          (inputs.find(i => i.value.trim() === '') || inputs[0]).focus();
          return;
        }
        set.done = true;
      } else set.done = false;
      el.classList.toggle('done', set.done);
      check.setAttribute('aria-pressed', String(set.done));
      touch();
      if (live) paintPRs(cardEl, we, ex);
      if (live && set.done) goNext(we);
    };
    const check = routine ? null : h('button', { class: 'set-check', 'aria-label': 'Set done', 'aria-pressed': String(!!set.done), onclick: toggle }, icon('check', 18));
    const prevBtn = side => (routine ? h('span', { class: 'set-prev' }) : h('button', { class: 'set-prev', onclick: fill, 'aria-label': 'Use previous values' }, prevSet ? setShort(ex, sideOf(prevSet, side)) : '–'));
    const letter = side => h('span', { class: 'side', 'data-side': side }, side.toUpperCase());
    el.append(...[
      h('button', { class: 'set-no', 'aria-label': 'Set type', onclick: () => setMenu(we, si, cardEl) }, label),
      rm === 'two' ? letter('l') : rm ? h('span', { class: 'side both', 'aria-label': 'Both sides' }, 'L', h('br'), 'R') : null,
      prevBtn('l'), ...lefts, ...(rm === 'two' ? [letter('r'), prevBtn('r'), ...rights] : []), check].filter(Boolean));
    return swipeable(el, () => deleteSet(we, set), { cls: 'swipe-set' });
  }

  function paintPRs(cardEl, we, ex) {
    cardEl.querySelectorAll('.pr-line').forEach(n => n.remove());
    for (const [i, cats] of livePRs(ex, we.sets, bw, draft.gymId)) {
      const rowEl = cardEl.querySelector(`.set-row[data-i="${i}"]`);
      rowEl?.parentNode.after(h('div', { class: 'pr-line' }, cats.map(c => h('span', { class: 'pr' }, icon('trophy', 13), PR_LABEL[c] + ' record'))));
    }
  }

  function setMenu(we, si, cardEl) {
    const set = we.sets[si];
    actionSheet('Set ' + (si + 1), [
      ...Object.entries(SET_TYPES).map(([t, label]) => ({
        label, on: (set.t || 'n') === t,
        hint: t === 'w' ? 'Not counted in volume, records or 1RM' : null,
        onClick: () => { set.t = t; touch(); rerender(we); },
      })),
      { label: 'Delete set', danger: true, onClick: () => deleteSet(we, set) },
    ]);
  }

  // ---- deleting, always with a way back ----
  function deleteSet(we, set) {
    const i = we.sets.indexOf(set);
    if (i < 0) return;
    we.sets.splice(i, 1); touch(); rerender(we);
    toast('Set deleted', 5000, { label: 'Undo', onClick: () => { we.sets.splice(Math.min(i, we.sets.length), 0, set); touch(); rerender(we); } });
  }
  function deleteExercise(we) {
    const list = draft.exercises, i = list.indexOf(we), ids = list.map(x => [x, x.ss]);
    if (i < 0) return;
    list.splice(i, 1); tidySupersets(list); touch(); page.render();
    toast(`${exById(we.exId)?.name || 'Exercise'} removed`, 5000, {
      label: 'Undo', onClick: () => {
        list.splice(Math.min(i, list.length), 0, we);
        for (const [x, ss] of ids) if (ss) x.ss = ss;
        tidySupersets(list); touch(); page.render();
      },
    });
  }

  // ---- supersets ----
  function chooseSuperset(we) {
    const others = draft.exercises.filter(x => x !== we && exById(x.exId) && !(we.ss && x.ss === we.ss));
    const join = list => { joinSuperset(draft.exercises, we, list, uid()); touch(); page.render(); requestAnimationFrame(() => cardOf(we)?.closest('.superset')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
    const fresh = () => openPicker({ multi: true, onPick: ids => join(ids.map(newEntry)) });
    if (!others.length) return fresh();
    sheet(close => [
      h('button', { class: 'action row', onclick: () => { close(); fresh(); } }, icon('plus', 18), h('span', null, 'Another exercise')),
      h('div', { class: 'sheet-text' }, 'Or one that is already in this ' + (routine ? 'routine' : 'workout')),
      ...others.map(o => h('button', { class: 'action row', onclick: () => { close(); join([o]); } }, exDot(exById(o.exId)), h('span', null, exById(o.exId).name))),
    ], { title: `Superset ${exById(we.exId).name} with` });
  }
  function supersetMenu(we) {
    const { items } = blockOf(we);
    actionSheet('Superset', [
      { label: 'Add another exercise', onClick: () => chooseSuperset(items.at(-1)) },
      { label: 'Split up the superset', hint: 'The exercises stay in the ' + (routine ? 'routine' : 'workout'), onClick: () => { items.forEach(x => { delete x.ss; }); touch(); page.render(); } },
    ]);
  }
  const leave = we => { const b = blockOf(we), i = draft.exercises.indexOf(we); draft.exercises.splice(i, 1); delete we.ss; draft.exercises.splice(draft.exercises.indexOf(b.items.filter(x => x !== we).at(-1)) + 1, 0, we); tidySupersets(draft.exercises); touch(); page.render(); };
  const blockOf = we => blocks(draft.exercises).find(b => b.items.includes(we));
  /** After a tick inside a superset, bring the next open set of the next exercise into view. */
  function goNext(we) {
    const b = blockOf(we);
    if (!b?.ss) return;
    const i = b.items.indexOf(we);
    for (let k = 1; k < b.items.length; k++) {
      const next = b.items[(i + k) % b.items.length], si = next.sets.findIndex(x => !x.done);
      if (si < 0) continue;
      const el = cardOf(next)?.querySelector(`.set-row[data-i="${si}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('next'); void el.offsetWidth; el.classList.add('next');
      return;
    }
  }

  // ---- one exercise card ----
  const cardOf = we => [...cardsEl.querySelectorAll('.ex-card')].find(c => c._we === we);
  const item = we => swipeable(card(we), () => deleteExercise(we), { cls: 'swipe-card', skip: '.grip' });
  /** Everything between two gaps: one exercise, or a superset with its cards joined under one label. */
  function blockEl(b) {
    if (!b.ss) return item(b.items[0]);
    return h('div', { class: 'superset' },
      h('div', { class: 'ss-head' }, h('span', { class: 'ss-tag' }, icon('link', 15), 'Superset'), h('button', { class: 'icon-btn', 'aria-label': 'Superset options', onclick: () => supersetMenu(b.items[0]) }, icon('more', 20))),
      b.items.map(item));
  }
  /** "Last time you started L", and the switch for the side that comes first today. */
  function startLine(ex, we) {
    const last = lastFirst(ex.id, draft.start, draft.id);
    const pick = s => h('button', { class: we.first === s ? 'on' : '', 'aria-label': `Started with ${s === 'L' ? 'left' : 'right'}`, 'aria-pressed': String(we.first === s), onclick: () => { if (we.first === s) return; we.first = s; touch(); rerender(we); } }, s);
    return h('div', { class: 'startline' },
      last ? h('span', null, 'Last time you started', h('b', { class: 'badge' }, last)) : h('span', null, 'Which side comes first?'),
      h('span', null, live ? 'Today' : 'Started', h('span', { class: 'lr-pick' }, pick('L'), pick('R'))));
  }
  function card(we) {
    const ex = exById(we.exId);
    if (!ex) {
      const gone = h('section', { class: 'ex-card' }, h('div', { class: 'ex-head' }, h('span', { class: 'muted' }, 'Deleted exercise'),
        h('button', { class: 'btn-text danger', onclick: () => deleteExercise(we) }, 'Remove')));
      gone._we = we;
      return gone;
    }
    const found = routine ? null : prevSets(ex.id, draft.start, draft.id, draft.gymId);
    const prev = found ? found.sets : null;
    const sided = split(ex, we);
    if (sided && live) {
      // Typed before the exercise was switched to left and right: counts for both sides.
      we.sets.forEach(s => { if (hasOwn(s) && !s.r) s.r = values(s); });
      // Alternate on its own: start with the other side than last time.
      we.first ||= lastFirst(ex.id, draft.start, draft.id) === 'L' ? 'R' : 'L';
    }
    const rowsEl = h('div', { class: 'set-rows' });
    const el = h('section', { class: 'ex-card' + (routine ? ' no-check' : '') + (sided ? ' first-' + (we.first || 'none') : ''), style: { '--n': FIELDS[ex.type].length, '--exc': groupById(ex.group) ? exColor(ex) : null } },
      h('div', { class: 'ex-head' },
        h('button', { class: 'grip', 'aria-label': 'Drag to reorder', onpointerdown: e => startDrag(e, el) }, icon('grip', 20)),
        h('button', { class: 'ex-name', onclick: () => openExercise(ex.id) }, ex.name),
        sided && !routine ? h('button', {
          class: 'lr' + (ex.oneLine ? '' : ' on'), 'aria-label': 'Left and right separately', 'aria-pressed': String(!ex.oneLine),
          onclick: () => { document.activeElement?.blur?.(); ex.oneLine ? delete ex.oneLine : (ex.oneLine = true); save('exercises'); rerender(we); toast(ex.oneLine ? 'One line now counts for both sides' : 'Left and right on their own lines'); },
        }, 'L', h('i'), 'R') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Exercise options', onclick: () => exMenu(we) }, icon('more'))),
      ex.notes ? h('div', { class: 'ex-pinned' }, ex.notes) : null,
      !routine && bw == null && isBW(ex) ? h('div', { class: 'ex-pinned' }, 'Log your body weight under Me so the volume and 1RM of this exercise include it.') : null,
      h('input', { class: 'ex-note', type: 'text', placeholder: live ? 'Add a note for today' : 'Note', value: we.notes || '', oninput: e => { we.notes = e.target.value; touch(); } }),
      sided && !routine ? startLine(ex, we) : null,
      h('div', { class: 'set-head' + (sided ? ' sided' : '') },
        h('span', null, 'Set'), sided ? h('span') : null, h('span', null, routine ? '' : found?.other ? 'Other gym' : 'Previous'),
        FIELDS[ex.type].map(([, lab]) => h('span', { class: 'c' }, lab)),
        routine ? null : h('span', { class: 'c' }, icon('check', 14))),
      rowsEl,
      h('div', { class: 'card-btns' },
        h('button', { class: 'btn btn-soft', onclick: () => { we.sets.push({ t: 'n', done: false }); touch(); rerender(we); } }, icon('plus', 16), 'Add set'),
        we.ss ? h('button', { class: 'btn ss-sign', 'aria-label': 'Part of a superset, options', onclick: () => supersetMenu(we) }, icon('link', 15), 'Superset') : null));
    we.sets.forEach((_, si) => rowsEl.append(row(ex, we, si, prev, el, sided)));
    el._we = we; el._ex = ex;
    if (live) paintPRs(el, we, ex);
    return el;
  }

  // ---- drag an exercise to a new position ----
  // While dragging, every card collapses to its title so the whole list fits on screen.
  function startDrag(e, el) {
    if (cardsEl.children.length < 2 || cardsEl.classList.contains('sorting')) return;
    e.preventDefault();
    const we = el._we;
    while (el.parentNode !== cardsEl) el = el.parentNode;        // a superset moves as one block
    document.activeElement?.blur?.();
    const scroller = page.scroller;
    cardsEl.classList.add('sorting'); el.classList.add('dragging');
    const r = el.getBoundingClientRect();
    scroller.scrollTop += r.top + r.height / 2 - e.clientY;      // keep the grabbed card under the finger
    let y = e.clientY, raf = 0;
    const tick = () => {
      const box = scroller.getBoundingClientRect();
      if (y < box.top + 80) scroller.scrollTop -= 10; else if (y > box.bottom - 80) scroller.scrollTop += 10;
      let before = null;
      for (const c of cardsEl.children) {
        if (c === el) continue;
        const b = c.getBoundingClientRect();
        if (y < b.top + b.height / 2) { before = c; break; }
      }
      if (before !== el.nextElementSibling) cardsEl.insertBefore(el, before);
      raf = requestAnimationFrame(tick);
    };
    const move = ev => { y = ev.clientY; };
    const end = () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
      const order = [...cardsEl.querySelectorAll('.ex-card')].map(c => c._we);
      const moved = order.some((x, i) => x !== draft.exercises[i]);
      if (order.length === draft.exercises.length) draft.exercises.splice(0, draft.exercises.length, ...order);
      if (moved) touch();
      page.render();
      requestAnimationFrame(() => cardOf(we)?.scrollIntoView({ block: 'center' }));
    };
    // Listen on the document: re-inserting the card while it moves releases the grip's pointer capture.
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    raf = requestAnimationFrame(tick);
  }
  function rerender(we) {
    cardOf(we)?.parentNode.replaceWith(item(we));
    stats();
  }
  /** Move one step: inside its superset first, otherwise past the neighbouring block. */
  function moveTarget(we, d) {
    const bs = blocks(draft.exercises), bi = bs.findIndex(b => b.items.includes(we)), b = bs[bi], i = b.items.indexOf(we);
    if (b.items[i + d]) return () => { [b.items[i], b.items[i + d]] = [b.items[i + d], b.items[i]]; return bs; };
    if (bs[bi + d]) return () => { [bs[bi], bs[bi + d]] = [bs[bi + d], bs[bi]]; return bs; };
    return null;
  }
  function swapTo(we, id) { we.exId = id; delete we.first; we.sets.forEach(s => { delete s.h; }); touch(); page.render(); }
  function exMenu(we) {
    const up = moveTarget(we, -1), down = moveTarget(we, 1);
    const move = f => { draft.exercises.splice(0, draft.exercises.length, ...f().flatMap(b => b.items)); touch(); page.render(); };
    actionSheet(exById(we.exId)?.name || 'Exercise', [
      up && { label: 'Move up', onClick: () => move(up) },
      down && { label: 'Move down', onClick: () => move(down) },
      { label: we.ss ? 'Add another exercise to the superset' : 'Superset with…', onClick: () => chooseSuperset(we) },
      we.ss && { label: 'Take out of the superset', onClick: () => leave(we) },
      { label: 'Replace exercise', onClick: () => openPicker({ multi: false, onPick: ([id]) => { swapTo(we, id); } }) },
      canSplit(exById(we.exId)) && !exById(we.exId).sides && { label: `Switch to a single-${limb(exById(we.exId))} version`, hint: 'Its own exercise, with left and right', onClick: () => openSideForm(exById(we.exId), ex => swapTo(we, ex.id)) },
      { label: 'Remove exercise', danger: true, onClick: () => deleteExercise(we) },
    ]);
  }
  /** A fresh entry with as many sets as last time. */
  function newEntry(id) {
    const prev = routine ? null : prevSets(id, draft.start, draft.id, draft.gymId)?.sets;
    return { exId: id, notes: '', sets: prev ? prev.slice(0, 8).map(s => ({ t: s.t || 'n', done: false })) : Array.from({ length: routine ? 3 : 1 }, () => ({ t: 'n', done: false })) };
  }
  function addExercises(ids) {
    draft.exercises.push(...ids.map(newEntry));
    touch(); page.render();
    requestAnimationFrame(() => cardsEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  // ---- saving ----
  const doneExercises = () => tidySupersets(draft.exercises
    .map(we => ({ exId: we.exId, ...ssOf(we), ...firstOf(we), notes: (we.notes || '').trim(), sets: we.sets.filter(s => s.done).map(clean) }))
    .filter(we => we.sets.length && exById(we.exId)));

  async function finish() {
    document.activeElement?.blur?.();
    let done = 0, open = 0;
    draft.exercises.forEach(we => we.sets.forEach(s => (s.done ? done++ : open++)));
    if (!done) { toast('Tick at least one set before you finish.'); return; }
    if (open) {
      const ok = await confirmBox({ title: `${open} set${open > 1 ? 's are' : ' is'} not ticked`, text: 'Sets without a tick are not saved.', ok: 'Finish anyway', cancel: 'Keep logging' });
      if (!ok) return;
    }
    const st = liveStats(draft, bw);
    let prs = 0;
    draft.exercises.forEach(we => { const ex = exById(we.exId); if (ex) for (const c of livePRs(ex, we.sets, bw, draft.gymId).values()) prs += c.length; });
    const rt = draft.routineId && S.routines.find(r => r.id === draft.routineId);
    const nameIn = h('input', { type: 'text', value: draft.name || defaultName(draft.start) });
    const minIn = h('input', { type: 'text', inputmode: 'numeric', value: Math.max(1, Math.round((Date.now() - draft.start) / 60000)) });
    const notesIn = h('textarea', { rows: 2, placeholder: 'How did it go?', value: draft.notes || '' });
    const upd = rt ? h('input', { type: 'checkbox' }) : null;
    sheet(close => [
      h('div', { class: 'tiles tiles-3' },
        tile('Volume', big(st.vol) + ' kg'), tile('Sets', st.sets), tile('Records', prs, prs ? 'gold' : '')),
      field('Name', nameIn), field('Duration in minutes', minIn), field('Notes', notesIn),
      rt ? h('label', { class: 'check-row' }, upd, h('span', null, `Update the routine “${rt.name}” to match this workout`)) : null,
      h('button', {
        class: 'btn btn-primary', onclick: async () => {
          const mins = Math.max(1, Math.round(parseNum(minIn.value) || 1));
          const w = { id: draft.id, name: nameIn.value.trim() || defaultName(draft.start), start: draft.start, end: draft.start + mins * 60000, notes: notesIn.value.trim(), routineId: draft.routineId || null, gymId: draft.gymId || null, exercises: doneExercises() };
          S.workouts.push(w);
          if (upd?.checked) { rt.exercises = w.exercises.map(we => ({ exId: we.exId, ...ssOf(we), notes: '', sets: we.sets.map(clean) })); save('routines'); }
          S.active = null;
          save('workouts', 'active'); flush();
          close(); await back(); openWorkout(w.id); toast('Workout saved');
        },
      }, 'Save workout'),
    ], { title: 'Finish workout' });
  }

  async function saveEdit(dateIn, timeIn, minIn) {
    document.activeElement?.blur?.();
    const exercises = doneExercises();
    if (!exercises.length) { toast('Tick at least one set to save this workout.'); return; }
    const [hh, mm] = (timeIn.value || '12:00').split(':').map(Number);
    const start = parseDay(dateIn.value || dayKey(draft.start)) + (hh * 60 + mm) * 60000;
    const mins = Math.max(1, Math.round(parseNum(minIn.value) || 1));
    const w = { id: draft.id, name: (draft.name || '').trim() || defaultName(start), start, end: start + mins * 60000, notes: (draft.notes || '').trim(), routineId: draft.routineId || null, gymId: draft.gymId || null, exercises };
    const i = S.workouts.findIndex(x => x.id === w.id);
    i >= 0 ? (S.workouts[i] = w) : S.workouts.push(w);
    save('workouts');
    page.guard = null; await back(); toast('Workout saved');
  }
  async function saveRoutine() {
    const r = { id: draft.id, name: (draft.name || '').trim() || 'Routine', notes: '', exercises: tidySupersets(draft.exercises.filter(we => exById(we.exId)).map(we => ({ exId: we.exId, ...ssOf(we), notes: (we.notes || '').trim(), sets: we.sets.map(clean) }))) };
    if (!r.exercises.length) { toast('Add at least one exercise.'); return; }
    const i = S.routines.findIndex(x => x.id === r.id);
    i >= 0 ? (S.routines[i] = r) : S.routines.push(r);
    save('routines');
    page.guard = null; await back(); toast('Routine saved');
  }
  async function discard() {
    const ok = await confirmBox({ title: 'Discard this workout?', text: 'Everything logged in it is lost.', ok: 'Discard workout', cancel: 'Keep going', danger: true });
    if (!ok) return;
    S.active = null; save('active'); flush();
    await back(); toast('Workout discarded');
  }

  // ---- page ----
  const page = pushPage(() => {
    cardsEl = h('div', { class: 'cards' }, blocks(draft.exercises).map(blockEl));
    const nameIn = h('input', { class: 'title-in', type: 'text', value: draft.name || '', placeholder: routine ? 'Routine name' : 'Workout name', 'aria-label': 'Name', oninput: e => { draft.name = e.target.value; touch(); } });
    let meta, live_, dateIn, timeIn, minIn;
    if (live) {
      durEl = h('b'); volEl = h('b'); bar = progressBar(draft);
      live_ = [h('div', { class: 'live-line' }, durEl, volEl, bar.count), bar.el];
      durEl.textContent = fmtClock((Date.now() - draft.start) / 1000);
    } else if (!routine) {
      const d = new Date(draft.start);
      dateIn = h('input', { type: 'date', value: dayKey(draft.start), max: dayKey(Date.now()), onchange: touch });
      timeIn = h('input', { type: 'time', value: `${pad(d.getHours())}:${pad(d.getMinutes())}`, onchange: touch });
      minIn = h('input', { type: 'text', inputmode: 'numeric', value: Math.max(1, Math.round((draft.end - draft.start) / 60000)), oninput: touch });
      meta = h('div', { class: 'grid-3' }, field('Date', dateIn), field('Start', timeIn), field('Minutes', minIn));
    }
    const gym = gymById(draft.gymId);
    const gymBtn = routine || !S.gyms.length ? null : h('button', {
      class: 'gym-chip', 'aria-label': 'Change gym', onclick: async () => {
        const g = await chooseGym(gym ? gym.id : null, 'Gym for this workout');
        if (g === undefined || g === (draft.gymId || null)) return;
        draft.gymId = g;
        if (live) { S.settings.lastGym = g; save('settings'); }
        touch(); page.render();
      },
    }, gymDot(gym), gym ? gym.name : 'No gym', icon('down', 14));
    const body = [
      nameIn, gymBtn, meta,
      routine ? null : h('textarea', { class: 'notes-in', rows: 1, placeholder: 'Workout notes', value: draft.notes || '', oninput: e => { draft.notes = e.target.value; touch(); } }),
      cardsEl,
      draft.exercises.length ? null : h('p', { class: 'hint center' }, routine ? 'Add the exercises this routine is made of.' : 'Add your first exercise to start logging.'),
      h('button', { class: 'btn btn-primary', onclick: () => openPicker({ multi: true, onPick: addExercises }) }, icon('plus', 18), 'Add exercise'),
      live ? h('button', { class: 'btn btn-ghost danger', onclick: discard }, 'Discard workout') : null,
    ];
    requestAnimationFrame(stats);
    return {
      title: live ? 'Workout' : routine ? (opts.isNew ? 'New routine' : 'Edit routine') : (opts.isNew ? 'Log workout' : 'Edit workout'),
      backIcon: live ? 'down' : 'close',
      actions: h('button', { class: 'btn-pill', onclick: live ? finish : routine ? saveRoutine : () => saveEdit(dateIn, timeIn, minIn) }, live ? 'Finish' : 'Save'),
      sub: live_,
      body,
    };
  }, { manual: true, up: true });

  // An exercise that was edited meanwhile (name, muscle, one side at a time) gets a fresh card; everything typed stays.
  page.onRefresh = () => [...cardsEl.querySelectorAll('.ex-card')].forEach(c => { if (c._ex && c._ex !== exById(c._we.exId)) rerender(c._we); });
  if (live) {
    activePage = page;
    timer = setInterval(() => { if (durEl) durEl.textContent = fmtClock((Date.now() - draft.start) / 1000); }, 1000);
  }
  page.onClose = () => { clearInterval(timer); if (activePage === page) activePage = null; hideToast(); flush(); };
  return page;
}

export const tile = (label, value, cls = '') => h('div', { class: 'tile ' + cls }, h('b', null, String(value)), h('span', null, label));

/** Draft for editing a saved workout, or a blank one on a given day. */
export function editWorkout(w, dayMs) {
  const draft = w
    ? { ...w, exercises: w.exercises.map(we => ({ exId: we.exId, ...ssOf(we), ...firstOf(we), notes: we.notes || '', sets: we.sets.map(s => ({ ...clean(s), done: true })) })) }
    : { id: uid(), name: '', start: (dayMs ?? Date.now() - 36e5), end: (dayMs ?? Date.now() - 36e5) + 36e5, notes: '', routineId: null, exercises: [] };
  if (!w && dayMs != null) { draft.start = dayMs + 18 * 36e5; draft.end = draft.start + 36e5; }
  if (!w) draft.gymId = S.gyms.length === 1 ? S.gyms[0].id : gymById(S.settings.lastGym)?.id || null;
  openEditor(draft, 'edit', { isNew: !w });
}
export function editRoutine(r) {
  const draft = r
    ? { ...r, exercises: r.exercises.map(we => ({ exId: we.exId, ...ssOf(we), notes: we.notes || '', sets: we.sets.map(clean) })) }
    : { id: uid(), name: '', exercises: [] };
  openEditor(draft, 'routine', { isNew: !r });
}
