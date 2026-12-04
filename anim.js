// Symbolic workflow animation built from reusable action blocks.
// The task is a square made of puzzle pieces (one per part); robots are agents.
// Each workflow stage maps to one block (plan, work, message, merge, check, ...),
// so every method's animation is assembled from the same vocabulary.

const ORDER = ['lead', 'a1', 'a2', 'a3', 'solo'];
const ROBOT_X = 262;
const BENCH_X = 326;
const TASK = { x: 46, y: 88 };
const MERGE = { x: 470, y: 88 };
const GRADER = { x: 690, y: 116 };
const SQ = 56;

export const BLOCKS = {
  plan: { label: 'Plan', hint: 'split the task and assign owners' },
  work: { label: 'Build', hint: 'an agent builds its piece' },
  message: { label: 'Message', hint: 'agents talk' },
  handoff: { label: 'Hand off', hint: 'pass work to the next agent' },
  merge: { label: 'Merge', hint: 'pieces are combined' },
  check: { label: 'Check', hint: 'tests look for problems' },
  repair: { label: 'Repair', hint: 'fix what failed' },
  checkfix: { label: 'Check & fix', hint: 'test and repair in one pass' },
  submit: { label: 'Submit', hint: 'freeze the result' },
  grade: { label: 'Grade', hint: 'official tests decide' },
  notify: { label: 'Notify', hint: 'a reminder or rule fires' },
  monitor: { label: 'Monitor', hint: 'a watcher observes the agents' },
  reassign: { label: 'Reassign', hint: 'ownership changes' },
  reuse: { label: 'Reuse', hint: 'saved work, no new calls' },
};

const BY_TITLE = {
  plan: ['plan', 'outline', 'replay plan', 'task packet', 'assign scopes', 'analyze', 'delegate', 'seed tasks', 'choose mode', 'prompts', 'prepare', 'self-prepare', 'combine specs', 'fixed split', 'assign', 'shared base', 'setup'],
  work: ['draft', 'implement', 'build both', 'private drafts', 'code', 'work', 'specialist 1', 'specialist 2', 'draft & check', 'debug'],
  message: ['exchange', 'agree', 'partner reply', 'snapshots'],
  handoff: ['hand off', 'export'],
  merge: ['merge', 'compose', 'baseline', 'select'],
  check: ['peer checks', 'cross-review', 'check', 'check once', 'self-check', 'write tests', 'probes', 'probe claims', 'isolated review', 'checklist', 'review', 'execute', 'trace', 'verify', 'fresh check', 'gate', 'validate', 'integrate'],
  repair: ['repair', 'self-repair', 'repair once', 'scoped fix', 'reconcile', 'propose', 'self-feedback', 'revise', 'materialize'],
  checkfix: ['check & fix'],
  submit: ['submit', 'freeze'],
  grade: ['grade', 'score'],
  notify: ['remind', 'directive', 'tool guard', 'warnings'],
  monitor: ['monitor', 'checkpoint'],
  reuse: ['reuse outputs'],
};
const TITLE_INDEX = Object.fromEntries(Object.entries(BY_TITLE).flatMap(([action, titles]) => titles.map((t) => [t, action])));
const DUR = { plan: 1500, work: 1900, message: 1300, handoff: 1300, merge: 1400, check: 1500, repair: 1600, checkfix: 2200, submit: 1200, grade: 1700, notify: 1100, monitor: 1500, reassign: 1600, reuse: 1200, 'merge-grade': 2600 };

export function actionOf(stage, actorOf) {
  if (stage.do) return stage.do;
  const title = stage.title.toLowerCase();
  if (title === 'merge & grade') return 'merge-grade';
  const kinds = stage.lanes.map((l) => actorOf(l.actor).kind);
  if (title === 'revise' && kinds.includes('lead')) return 'reassign';
  if (title === 'integrate' && kinds.includes('lead')) return 'merge';
  return TITLE_INDEX[title] ?? 'work';
}

const svg = (strings, ...values) => strings.reduce((out, s, i) => out + s + (values[i] ?? ''), '');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Interlocking puzzle pieces that tile one SQ×SQ square: each inner edge has a
// tab on its left piece and a matching notch on its right piece.
function piecePaths(n) {
  const w = SQ / n;
  const t0 = SQ / 2 - 6, t1 = SQ / 2 + 6;
  return Array.from({ length: n }, (_, i) => {
    const x0 = i * w, x1 = (i + 1) * w;
    const first = i === 0, last = i === n - 1;
    const d = [
      first ? `M${x0} 8 Q${x0} 0 ${x0 + 8} 0` : `M${x0} 0`,
      last ? `H${x1 - 8} Q${x1} 0 ${x1} 8` : `H${x1}`,
      last ? `V${SQ - 8} Q${x1} ${SQ} ${x1 - 8} ${SQ}` : `V${t0} A6 6 0 0 1 ${x1} ${t1} V${SQ}`,
      first ? `H${x0 + 8} Q${x0} ${SQ} ${x0} ${SQ - 8} Z` : `H${x0} V${t1} A6 6 0 0 0 ${x0} ${t0} Z`,
    ].join(' ');
    return { d, x0, w, cx: x0 + w / 2 };
  });
}

const robotSVG = (color, lead) => svg`<g class="rb-body">
  <path class="rb-antenna" d="M0 -22 V-29" />
  <circle class="rb-tip" cx="0" cy="-31" r="${lead ? 3.6 : 2.6}" />
  <rect class="rb-head" x="-19" y="-22" width="38" height="31" rx="10" style="--c:${color}" />
  <g class="rb-eyes"><rect x="-8.5" y="-12" width="4.5" height="9" rx="2.2" /><rect x="4" y="-12" width="4.5" height="9" rx="2.2" /></g>
  <rect class="rb-base" x="-12" y="11" width="24" height="5" rx="2.5" />
</g>`;

const ICONS = {
  clipboard: '<rect x="-8" y="-10" width="16" height="20" rx="3"/><path d="M-4 -4h8M-4 1h8M-4 6h5"/>',
  wrench: '<path d="M-7 7 3 -3M5 -9a4.5 4.5 0 1 0 4 4l-3 1-2-2z"/>',
  lens: '<circle cx="-2" cy="-2" r="6"/><path d="M2.5 2.5 8 8"/>',
  mail: '<rect x="-9" y="-6.5" width="18" height="13" rx="2.5"/><path d="M-8 -5 0 1 8 -5"/>',
  bell: '<path d="M-6 4V-1a6 6 0 0 1 12 0v5l2 2h-16z"/><path d="M-2 8a2 2 0 0 0 4 0"/>',
  eye: '<path d="M-10 0q10-10 20 0q-10 10-20 0z"/><circle r="3"/>',
  swap: '<path d="M-8 -3h14l-4-4M8 3h-14l4 4"/>',
  box: '<path d="M-8 -5 0 -9 8 -5v10l-8 4-8-4z"/><path d="M-8 -5 0 -1 8 -5M0 -1v10"/>',
  zz: '<path d="M-6 -6h6l-6 6h6M2 -1h5l-5 5h5"/>',
  puzzle: '<path d="M-8 -8h6a3 3 0 1 1 4 0h6v6a3 3 0 1 1 0 4v6h-16z"/>',
  merge: '<path d="M-9 -7l7 7-7 7M9 -7l-7 7 7 7"/>',
  shield: '<path d="M0 -9l8 3v5c0 5-3.5 8.5-8 10.5C-4.5 7.5-8 4-8-1v-5z"/>',
  handoff: '<path d="M-9 0h14M1 -5l5 5-5 5M-9 -6v12"/>',
};
export const BLOCK_ICON = { plan: 'clipboard', work: 'puzzle', message: 'mail', handoff: 'handoff', merge: 'merge', check: 'lens', repair: 'wrench', checkfix: 'lens', submit: 'box', grade: 'shield', notify: 'bell', monitor: 'eye', reassign: 'swap', reuse: 'box', 'merge-grade': 'shield' };
export const iconSVG = (name, size = 16) => `<svg class="blk-ic" viewBox="-11 -11 22 22" width="${size}" height="${size}" aria-hidden="true"><g class="ic">${ICONS[name] ?? ''}</g></svg>`;
const icon = (name, cls = '') => `<g class="ic ${cls}">${ICONS[name]}</g>`;
const UI = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.9v10.2a.8.8 0 0 0 1.2.7l8-5.1a.8.8 0 0 0 0-1.4l-8-5.1a.8.8 0 0 0-1.2.7z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.6" y="2.6" width="3.2" height="10.8" rx="1"/><rect x="9.2" y="2.6" width="3.2" height="10.8" rx="1"/></svg>',
  replay: '<svg class="ui-stroke" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.8h2.8"/></svg>',
  prev: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="2.6" width="2.4" height="10.8" rx="1"/><path d="M13.4 3.3v9.4a.7.7 0 0 1-1.1.6L6.1 8.6a.7.7 0 0 1 0-1.2l6.2-4.7a.7.7 0 0 1 1.1.6z"/></svg>',
  next: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="11" y="2.6" width="2.4" height="10.8" rx="1"/><path d="M2.6 3.3v9.4a.7.7 0 0 0 1.1.6l6.2-4.7a.7.7 0 0 0 0-1.2L3.7 2.7a.7.7 0 0 0-1.1.6z"/></svg>',
};

export function mountAnimation(root, method, { actorOf, onStage, uid, reducedMotion }) {
  const stages = method.workflow;
  const actions = stages.map((s) => actionOf(s, actorOf));
  const used = new Set(stages.flatMap((s) => s.lanes.map((l) => l.actor)).flatMap((a) => (a === 'turns' ? ['a1', 'a2'] : [a])));
  const robots = ORDER.filter((id) => used.has(id));
  const ys = { 1: [118], 2: [76, 164], 3: [54, 118, 182], 4: [46, 98, 150, 202] }[Math.min(4, robots.length)] ?? [118];
  const robotY = Object.fromEntries(robots.map((id, i) => [id, ys[i] ?? 118]));
  const workers = [];
  stages.forEach((s, i) => { if (actions[i] === 'work') s.lanes.forEach((l) => { const k = actorOf(l.actor).kind; if ((k === 'model' || k === 'lead') && !workers.includes(l.actor)) workers.push(l.actor); }); });
  const maxParallel = Math.max(0, ...stages.map((s, i) => (actions[i] === 'work' ? s.lanes.filter((l) => ['model', 'lead'].includes(actorOf(l.actor).kind)).length : 0)));
  const nPieces = maxParallel >= 3 ? 3 : 2;
  const owners = Array.from({ length: nPieces }, (_, i) => (workers.length <= 1 ? workers[0] ?? robots[0] : workers[i % workers.length]));
  const pieces = piecePaths(nPieces);
  const resultMark = (method.result.match(/\d+\/\d+/) ?? ['—'])[0];
  const id = `an-${uid}`;
  // A role named consistently in its lanes (e.g. "Coder", "Planner") shows that name on its robot.
  const robotName = (rid, a) => {
    const names = [...new Set(stages.flatMap((st) => st.lanes).filter((l) => l.actor === rid).map((l) => (l.who ? l.who.split(' ·')[0] : null)))];
    if (names.length === 1 && names[0]) return names[0];
    return a.kind === 'lead' ? 'Lead' : a.short;
  };

  root.innerHTML = svg`<div class="anim">
    <svg class="anim-svg" viewBox="0 0 760 236" role="img" aria-label="Animated sketch of ${esc(method.name)}">
      <defs>${pieces.map((p, i) => `<clipPath id="${id}-c${i}"><path d="${p.d}"/></clipPath>`).join('')}</defs>
      <g class="an-zone">
        <rect class="an-card" x="16" y="34" width="146" height="168" rx="16"/>
        <text class="an-label" x="30" y="56">TASK</text>
        <rect class="an-ghost" x="${TASK.x}" y="${TASK.y}" width="${SQ}" height="${SQ}" rx="8"/>
        <text class="an-sub" x="30" y="184">${nPieces} parts to build</text>
        <g class="an-prep" transform="translate(140 52)">${icon('clipboard')}</g>
      </g>
      <g class="an-lines"></g>
      <g class="an-merge-zone">
        <rect class="an-slot" x="${MERGE.x - 14}" y="${MERGE.y - 14}" width="${SQ + 28}" height="${SQ + 28}" rx="18"/>
        <g class="an-gear" transform="translate(${MERGE.x + SQ / 2} 44)"><g class="gear-spin"><path d="M0-11l2.6 3.4 4.2-1 .6 4.3 3.9 1.9-1.9 3.9 1.9 3.9-3.9 1.9-.6 4.3-4.2-1L0 11l-2.6-3.4-4.2 1-.6-4.3-3.9-1.9 1.9-3.9-1.9-3.9 3.9-1.9.6-4.3 4.2 1z"/><circle r="3.6"/></g></g>
        <text class="an-label" x="${MERGE.x + SQ / 2}" y="${MERGE.y + SQ + 34}" text-anchor="middle">HARNESS</text>
        <g class="an-marks" transform="translate(${MERGE.x + SQ + 26} ${MERGE.y + 4})">
          <g class="mk m0" transform="translate(0 0)"><circle r="7"/><path d="M-3 0l2 2 4-4"/></g>
          <g class="mk m1" transform="translate(0 20)"><circle r="7"/><path d="M-3 0l2 2 4-4"/></g>
          <g class="mk m2" transform="translate(0 40)"><circle r="7"/><path class="ok" d="M-3 0l2 2 4-4"/><path class="bad" d="M-3-3l6 6M3-3l-6 6"/></g>
        </g>
      </g>
      <g class="an-grader" transform="translate(${GRADER.x} ${GRADER.y})"><g class="gr-inner">
        <path class="gr-shield" d="M0-34l28 9v19c0 18-13 31-28 38C-15 25-28 12-28-6v-19z"/>
        <text class="gr-score" y="4" text-anchor="middle">${esc(resultMark)}</text>
        <text class="gr-note" y="52" text-anchor="middle">${resultMark === '—' ? 'not graded' : 'official score'}</text>
        <text class="an-label" y="-44" text-anchor="middle">GRADER</text>
      </g></g>
      ${robots.map((rid) => { const a = actorOf(rid); return `<g class="an-robot" data-robot="${rid}" transform="translate(${ROBOT_X} ${robotY[rid]})" style="--c:${a.color}">${robotSVG(a.color, a.kind === 'lead')}<text class="rb-name" x="-30" y="5" text-anchor="end">${esc(robotName(rid, a))}</text><g class="rb-badge" transform="translate(24 -26)"><circle r="10"/><g class="rb-badge-ic"></g></g><g class="rb-zz" transform="translate(-4 -40)">${icon('zz')}</g></g>`; }).join('')}
      ${pieces.map((p, i) => { const owner = owners[i]; const c = owner ? actorOf(owner).color : '#7d95a8'; return `<g class="an-piece" data-piece="${i}" style="--c:${c}"><path class="pc-shape" d="${p.d}"/><g clip-path="url(#${id}-c${i})"><rect class="pc-fill" x="${p.x0 - 8}" y="0" width="${p.w + 16}" height="${SQ}"/></g><path class="pc-edge" d="${p.d}"/><text class="pc-num" x="${p.cx}" y="${SQ / 2 + 4}" text-anchor="middle">${i + 1}</text></g>`; }).join('')}
      <g class="an-fly an-env">${icon('mail')}</g>
      <g class="an-fly an-lens">${icon('lens')}</g>
      <g class="an-fly an-wrench"><g class="wr-spin">${icon('wrench')}</g></g>
      <g class="an-fly an-eye">${icon('eye')}</g>
      <g class="an-fly an-bell">${icon('bell')}</g>
      <g class="an-fly an-box">${icon('box')}</g>
    </svg>
    <div class="anim-bar">
      <div class="anim-track" role="group" aria-label="Steps">${stages.map((s, i) => `<button type="button" class="anim-seg" data-step="${i}" aria-label="Step ${i + 1}: ${esc(s.title)}" title="${i + 1} · ${esc(s.title)}"><i></i></button>`).join('')}</div>
      <div class="anim-controls">
        <button type="button" class="anim-play"></button>
        <button type="button" class="anim-step anim-prev" aria-label="Previous step" title="Previous step (←)">${UI.prev}</button>
        <button type="button" class="anim-step anim-next" aria-label="Next step" title="Next step (→)">${UI.next}</button>
        <span class="anim-chip" aria-hidden="true"></span>
      </div>
      <p class="anim-caption" aria-live="off"><b></b><span></span></p>
    </div>
  </div>`;

  const q = (s) => root.querySelector(s);
  const qa = (s) => [...root.querySelectorAll(s)];
  const pieceEls = qa('.an-piece');
  const robotEl = (rid) => q(`.an-robot[data-robot="${rid}"]`);
  const place = (el, x, y, extra = '') => { el.style.transform = `translate(${x}px, ${y}px)${extra}`; };
  const benchOf = (rid, i) => {
    const mine = owners.map((o, k) => (o === rid ? k : -1)).filter((k) => k >= 0);
    const slot = mine.indexOf(i);
    const p = pieces[i];
    return { x: BENCH_X + slot * (p.w + 8) - p.x0, y: (robotY[rid] ?? 118) - SQ / 2 };
  };
  const n = stages.length;
  const animEl = q('.anim');
  const segs = qa('.anim-seg');
  // Timeline: every wait goes through later(), so pausing stops the clock and
  // seeking replays earlier stages instantly (state.fast) before animating one.
  const state = {
    gen: 0, waiters: new Set(), frozen: [], paused: false, ticking: false, auto: false, fast: false,
    next: 0, cur: null, done: false, started: false, merged: false, pieceAt: [], fill: [],
  };
  const arm = (w) => { w.start = performance.now(); w.t = setTimeout(() => { state.waiters.delete(w); w.resolve(); }, Math.max(0, w.left)); };
  const later = (ms) => {
    if (state.fast) return Promise.resolve();
    return new Promise((resolve) => { const w = { left: reducedMotion ? Math.min(ms, 350) : ms, resolve }; state.waiters.add(w); if (!state.paused) arm(w); });
  };
  const here = () => (state.done ? n - 1 : state.cur ?? state.next - 1);
  const caption = (b, s) => { q('.anim-caption b').textContent = b; q('.anim-caption span').textContent = s; };

  function setFill(i, f, color) { const r = pieceEls[i].querySelector('.pc-fill'); r.style.transform = `scaleY(${f})`; if (color) pieceEls[i].style.setProperty('--c', color); state.fill[i] = f; }
  function badge(rid, name) { const r = robotEl(rid); if (!r) return; r.querySelector('.rb-badge-ic').innerHTML = name ? icon(name) : ''; r.classList.toggle('has-badge', Boolean(name)); }
  function active(rids, on = true) { qa('.an-robot').forEach((r) => r.classList.toggle('is-active', on && rids.includes(r.dataset.robot))); }
  function flyTo(sel, x, y, show = true) { const el = q(sel); el.classList.toggle('on', show); place(el, x, y); }
  function hideFly() { qa('.an-fly').forEach((el) => el.classList.remove('on')); }
  function marks(kind) { // kind: '', 'ok', 'flag'
    const g = q('.an-marks'); g.classList.toggle('on', Boolean(kind)); g.classList.toggle('flag', kind === 'flag');
  }

  function resetScene() {
    state.merged = false;
    animEl.classList.remove('is-done', 'is-graded');
    pieceEls.forEach((el, i) => { el.classList.remove('is-assembled', 'is-hidden'); place(el, TASK.x, TASK.y); setFill(i, 0); state.pieceAt[i] = 'task'; });
    qa('.an-robot').forEach((r) => r.classList.remove('is-active', 'is-thinking', 'is-waiting', 'has-badge'));
    q('.an-lines').innerHTML = '';
    q('.an-gear').classList.remove('is-active'); q('.an-prep').classList.remove('on'); q('.an-grader').classList.remove('is-on');
    marks(''); hideFly();
  }

  const lanesOf = (stage) => stage.lanes.map((l) => l.actor).flatMap((a) => (a === 'turns' ? ['a1', 'a2'] : [a]));
  const models = (rids) => rids.filter((r) => robots.includes(r));
  const isHarness = (stage) => stage.lanes.some((l) => ['system', 'grader'].includes(actorOf(l.actor).kind));

  function assignLines(show) {
    const g = q('.an-lines');
    if (!show) { g.innerHTML = ''; return; }
    g.innerHTML = owners.map((o, i) => { const y = robotY[o] ?? 118; const x0 = TASK.x + pieces[i].cx; return `<path class="an-assign" style="--c:${actorOf(o).color}" d="M${x0} ${TASK.y + SQ / 2} C ${x0 + 80} ${TASK.y + SQ / 2}, ${ROBOT_X - 70} ${y}, ${ROBOT_X - 26} ${y}" pathLength="1"/>`; }).join('');
  }
  function toBench(i) { const b = benchOf(owners[i], i); place(pieceEls[i], b.x, b.y); state.pieceAt[i] = 'bench'; }
  function assemble() { pieceEls.forEach((el, i) => { place(el, MERGE.x, MERGE.y); el.classList.add('is-assembled'); state.pieceAt[i] = 'merge'; }); state.merged = true; }
  function spread() { pieceEls.forEach((el, i) => { place(el, MERGE.x + (i - (nPieces - 1) / 2) * 18, MERGE.y); state.pieceAt[i] = 'tray'; }); }
  const target = () => (state.merged ? { x: MERGE.x + SQ / 2 + 4, y: MERGE.y + SQ / 2 } : null);

  async function run(i) {
    const stage = stages[i];
    const action = actions[i];
    const who = models(lanesOf(stage));
    q('.anim-caption b').textContent = `${i + 1} · ${stage.title}`;
    q('.anim-caption span').textContent = `${BLOCKS[action === 'merge-grade' ? 'merge' : action]?.label ?? ''}: ${stage.lanes.map((l) => `${l.who ?? actorOf(l.actor).short} — ${l.text}`).join(' · ')}`;
    onStage(i);
    active(who);
    const dur = DUR[action] ?? 1400;
    switch (action) {
      case 'plan': {
        if (who.length) who.forEach((r) => badge(r, 'clipboard')); else q('.an-prep').classList.add('on');
        if (isHarness(stage) && !who.length) q('.an-gear').classList.add('is-active');
        await later(350); assignLines(true); await later(dur - 350);
        who.forEach((r) => badge(r, '')); q('.an-prep').classList.remove('on'); q('.an-gear').classList.remove('is-active'); assignLines(false);
        break;
      }
      case 'work': {
        const working = who.length ? who : owners;
        working.forEach((r) => robotEl(r)?.classList.add('is-thinking'));
        pieceEls.forEach((_, k) => { if (working.includes(owners[k]) && state.pieceAt[k] !== 'bench' && !state.merged) toBench(k); });
        await later(450);
        pieceEls.forEach((_, k) => { if (working.includes(owners[k])) setFill(k, 1); });
        await later(dur - 450);
        working.forEach((r) => robotEl(r)?.classList.remove('is-thinking'));
        break;
      }
      case 'message': {
        const [from, to] = who.length >= 2 ? who : [who[0] ?? owners[0], robots.find((r) => r !== (who[0] ?? owners[0])) ?? owners[1]];
        if (!from || !to || from === to) { await later(dur); break; }
        active([from, to]);
        flyTo('.an-env', ROBOT_X + 26, robotY[from]); await later(60);
        flyTo('.an-env', ROBOT_X + 26, robotY[to]); await later(dur / 2);
        flyTo('.an-env', ROBOT_X + 26, robotY[from]); await later(dur / 2 - 60);
        hideFly();
        break;
      }
      case 'handoff': {
        const from = who[0] ?? owners[0];
        const to = robots.find((r) => r !== from);
        active([from, to].filter(Boolean));
        if (to) pieceEls.forEach((el, k) => { if (owners[k] === from) place(el, BENCH_X + SQ + 10 - pieces[k].x0, (robotY[to] ?? 118) - SQ / 2); });
        await later(dur);
        break;
      }
      case 'merge': {
        if (who.length) who.forEach((r) => badge(r, 'swap')); else q('.an-gear').classList.add('is-active');
        assemble(); await later(dur);
        q('.an-gear').classList.remove('is-active'); who.forEach((r) => badge(r, ''));
        break;
      }
      case 'check': case 'checkfix': {
        const flag = action === 'checkfix' || actions[i + 1] === 'repair';
        const checkers = who.length ? who : [];
        checkers.forEach((r) => badge(r, 'lens'));
        if (!checkers.length) q('.an-gear').classList.add('is-active');
        const t = target();
        if (t) { flyTo('.an-lens', t.x - 18, t.y - 10); await later(dur * .35); flyTo('.an-lens', t.x + 10, t.y + 6); await later(dur * .25); marks(flag ? 'flag' : 'ok'); }
        else {
          const benchPiece = pieceEls.findIndex((_, k) => state.pieceAt[k] === 'bench');
          if (benchPiece >= 0) { const b = benchOf(owners[benchPiece], benchPiece); flyTo('.an-lens', b.x + pieces[benchPiece].cx + 6, b.y + SQ / 2); }
          else flyTo('.an-lens', TASK.x + SQ / 2, TASK.y + SQ / 2);
          await later(dur * .6);
        }
        if (action === 'checkfix') {
          hideFly(); flyTo('.an-wrench', (t?.x ?? 400) + 4, (t?.y ?? 118) - 18); await later(dur * .3); marks('ok');
        }
        await later(dur * .4); hideFly();
        checkers.forEach((r) => badge(r, '')); q('.an-gear').classList.remove('is-active');
        break;
      }
      case 'repair': {
        const fixers = who.length ? who : [];
        const t = target();
        if (stage.lanes.some((l) => l.actor === 'turns')) {
          for (const r of ['a1', 'a2', 'a1']) { active([r]); badge(r, 'wrench'); if (t) flyTo('.an-wrench', t.x + 4, t.y - 18); await later(dur / 3); badge(r, ''); }
        } else {
          fixers.forEach((r) => badge(r, 'wrench'));
          if (!fixers.length) q('.an-gear').classList.add('is-active');
          if (t) flyTo('.an-wrench', t.x + 4, t.y - 18);
          else { const k = pieceEls.findIndex((_, j) => state.pieceAt[j] === 'bench'); if (k >= 0) { const b = benchOf(owners[k], k); flyTo('.an-wrench', b.x + pieces[k].cx, b.y - 6); } }
          await later(dur * .6);
        }
        marks(state.merged ? 'ok' : '');
        await later(dur * .3); hideFly();
        fixers.forEach((r) => badge(r, '')); q('.an-gear').classList.remove('is-active');
        break;
      }
      case 'submit': {
        if (!state.merged) {
          if (who.length && who.length === robots.filter((r) => r !== 'lead').length && nPieces > 1 && who.length > 1) spread(); else assemble();
        }
        flyTo('.an-box', MERGE.x + SQ / 2, MERGE.y - 22); await later(dur); hideFly();
        break;
      }
      case 'grade': case 'merge-grade': {
        if (!state.merged) { q('.an-gear').classList.add('is-active'); assemble(); await later(action === 'merge-grade' ? 1000 : 700); q('.an-gear').classList.remove('is-active'); }
        marks('');
        pieceEls.forEach((el) => place(el, GRADER.x - SQ / 2 * .55, GRADER.y - SQ / 2 * .55, ' scale(.55)'));
        await later(650);
        pieceEls.forEach((el) => el.classList.add('is-hidden'));
        q('.an-grader').classList.add('is-on'); animEl.classList.add('is-graded');
        await later(dur - 600);
        break;
      }
      case 'notify': {
        const targets = robots.filter((r) => r !== 'lead');
        q('.an-gear').classList.add('is-active');
        flyTo('.an-bell', ROBOT_X - 52, (robotY[targets[0]] ?? 118) - 6); await later(dur / 2);
        if (targets[1]) flyTo('.an-bell', ROBOT_X - 52, robotY[targets[1]] - 6);
        await later(dur / 2); hideFly(); q('.an-gear').classList.remove('is-active');
        break;
      }
      case 'monitor': {
        const ws = robots.filter((r) => r !== 'lead');
        q('.an-gear').classList.add('is-active');
        flyTo('.an-eye', ROBOT_X + 2, (robotY[ws[0]] ?? 118) - 46); await later(dur / 2);
        flyTo('.an-eye', ROBOT_X + 2, (robotY[ws.at(-1)] ?? 118) + 34); await later(dur / 2);
        hideFly(); q('.an-gear').classList.remove('is-active');
        break;
      }
      case 'reassign': {
        const ws = robots.filter((r) => r !== 'lead');
        who.forEach((r) => badge(r, 'swap'));
        if (ws.length >= 2) { pieceEls.forEach((el, k) => { const swapTo = owners[k] === ws[0] ? ws[1] : ws[0]; const y = (robotY[swapTo] ?? 118) - SQ / 2; if (state.pieceAt[k] === 'bench') place(el, BENCH_X - pieces[k].x0, y); }); await later(dur / 2); pieceEls.forEach((_, k) => { if (state.pieceAt[k] === 'bench') toBench(k); }); await later(dur / 2); }
        else await later(dur);
        who.forEach((r) => badge(r, ''));
        break;
      }
      case 'reuse': {
        q('.an-prep').classList.add('on');
        pieceEls.forEach((_, k) => setFill(k, 1));
        spread(); await later(dur); q('.an-prep').classList.remove('on');
        break;
      }
      default: await later(dur);
    }
    active([]);
  }

  // ---- playback controls -------------------------------------------------
  const PLAY_BTN = {
    play: [UI.play, 'Play'], pause: [UI.pause, 'Pause'], resume: [UI.play, 'Resume'], replay: [UI.replay, 'Replay'],
  };
  function sync() {
    const h = here();
    const mode = state.paused ? 'resume' : state.ticking ? 'pause' : state.done ? 'replay' : 'play';
    const btn = q('.anim-play');
    if (btn.dataset.mode !== mode) { btn.dataset.mode = mode; btn.innerHTML = `${PLAY_BTN[mode][0]}<span>${PLAY_BTN[mode][1]}</span>`; }
    q('.anim-prev').setAttribute('aria-disabled', String(h - 1 < 0));
    q('.anim-next').setAttribute('aria-disabled', String(h + 1 >= n));
    segs.forEach((s, k) => {
      s.classList.toggle('is-full', k < state.next);
      s.classList.toggle('is-live', k === state.cur);
      s.classList.toggle('is-current', k === h && !state.done);
      if (k === h && !state.done) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
    });
    animEl.classList.toggle('is-running', state.ticking && !state.paused);
    animEl.classList.toggle('is-paused', state.paused);
    const stepping = state.started && !state.auto && !state.done;
    const chip = q('.anim-chip');
    chip.textContent = state.paused ? 'PAUSED' : stepping ? `STEP ${h + 1} / ${n}` : '';
    chip.classList.toggle('on', state.paused || stepping);
  }

  // Stop the clock and every in-flight CSS transition/animation where it is.
  function pause() {
    if (!state.ticking || state.paused) return;
    state.paused = true;
    const now = performance.now();
    state.waiters.forEach((w) => { clearTimeout(w.t); w.left -= now - w.start; });
    state.frozen = (animEl.getAnimations?.({ subtree: true }) ?? []).filter((a) => a.playState === 'running');
    state.frozen.forEach((a) => a.pause());
    sync();
  }
  function resume() {
    if (!state.paused) return;
    state.paused = false;
    state.frozen.forEach((a) => { try { a.play(); } catch { /* animation already gone */ } });
    state.frozen = [];
    state.waiters.forEach(arm);
    sync();
  }
  function clearTimeline() {
    state.gen += 1;
    state.waiters.forEach((w) => clearTimeout(w.t));
    state.waiters.clear();
    state.frozen.forEach((a) => { try { a.play(); } catch { /* gone */ } });
    state.frozen = [];
    state.paused = false; state.ticking = false;
    return state.gen;
  }
  // Rebuild the scene as it stands after stages 0..upTo-1, with motion off.
  async function prepare(upTo, gen) {
    state.fast = true;
    animEl.classList.add('is-instant');
    resetScene();
    for (let k = 0; k < upTo && gen === state.gen; k++) await run(k);
    state.fast = false;
    void animEl.getBoundingClientRect();
    animEl.classList.remove('is-instant');
  }
  async function drive(gen) {
    state.ticking = true;
    while (state.next < n) {
      const i = state.next;
      state.cur = i;
      const seg = segs[i];
      seg.classList.remove('is-live'); void seg.getBoundingClientRect();
      seg.style.setProperty('--d', `${DUR[actions[i]] ?? 1400}ms`);
      sync();
      await run(i);
      if (gen !== state.gen) return;
      state.next = i + 1; state.cur = null;
      if (state.next >= n) break;
      if (!state.auto) { state.ticking = false; sync(); return; }
      sync();
      await later(180);
      if (gen !== state.gen) return;
    }
    state.ticking = false; state.done = true; state.cur = null;
    animEl.classList.add('is-done');
    onStage(-2);
    caption('Done', `Official result: ${method.result}`);
    sync();
  }

  async function play() {
    const gen = clearTimeline();
    Object.assign(state, { auto: true, done: false, started: true, next: 0, cur: null });
    await prepare(0, gen);
    onStage(-1);
    caption('', 'Starting…');
    state.ticking = true; sync();
    await later(350);
    if (gen === state.gen) drive(gen);
  }
  // Show one stage animated, starting from the scene left by the stages before it.
  async function goTo(i) {
    if (i < 0 || i >= n) return;
    const gen = clearTimeline();
    Object.assign(state, { auto: false, done: false, started: true, next: i, cur: null });
    await prepare(i, gen);
    if (gen === state.gen) drive(gen);
  }
  const step = (d) => goTo(here() + d);
  function toggle() {
    if (state.ticking && !state.paused) pause();
    else if (state.paused) resume();
    else if (state.done || !state.started) play();
    else { state.auto = true; drive(state.gen); }
  }
  function reset() {
    const gen = clearTimeline();
    Object.assign(state, { auto: false, done: false, started: false, next: 0, cur: null });
    prepare(0, gen);
    onStage(-1);
    caption('', 'Press play, or click the scene to go one step at a time.');
    sync();
  }

  q('.anim-play').addEventListener('click', toggle);
  q('.anim-prev').addEventListener('click', () => step(-1));
  q('.anim-next').addEventListener('click', () => step(1));
  segs.forEach((s, k) => s.addEventListener('click', () => goTo(k)));
  q('.anim-svg').addEventListener('click', () => step(1));
  q('.anim-bar').addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  reset();
  return { play, pause, resume, goTo, step, reset, isRunning: () => state.ticking && !state.paused, isStarted: () => state.started };
}
