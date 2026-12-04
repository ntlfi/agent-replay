// Phase race: the four plotted methods on one task, started at the same moment.
// Data: data/race.json (scripts/export_replay.py). Round N = each method's N-th plotted round.
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Same validated categorical palette as the Statistics page (light surface).
const COLORS = { dn_v3: '#257de0', dynamic: '#f47230', native: '#00b894', independent: '#f2a600' };
const ORDER = ['native', 'independent', 'dynamic', 'dn_v3'];
const RACE = { time: 0, playing: false, last: null, speed: 45, max: 360, rows: [], round: 0, task: 0, data: null };

const raceX = (t) => (clamp(t, 0, RACE.max) / RACE.max) * 1000;
const placeX = (t) => `calc(${(clamp(t, 0, RACE.max) / RACE.max).toFixed(4)} * (100% - var(--flag-room)))`;
const botSVG = (color) => `<svg class="bot blink" viewBox="0 0 40 40" style="--c:${color}" aria-hidden="true"><rect class="bot-body" x="4" y="7" width="32" height="27" rx="9"/><g class="bot-eyes"><rect x="14" y="17" width="4" height="7" rx="2"/><rect x="22" y="17" width="4" height="7" rx="2"/></g><path class="bot-antenna" d="M20 7V3"/></svg>`;
const secs = (s) => `${Math.round(s)} s`;

function raceRow(m) {
  const two = m.lanes.length > 1;
  const height = two ? 104 : 56;
  const mid = height / 2;
  const ys = two ? [26, height - 26] : [mid];
  const color = COLORS[m.id];
  const paths = [], stops = [], heads = [], labels = [];
  const line = (d, cls, c = color) => {
    paths.push(`<path d="${d}" class="${cls}" style="--c:${c}"/>`);
    if (cls === 'rl-check') paths.push(`<path d="${d}" class="rl-core"/>`);
  };
  const start = m.pre ? m.pre.end : 0;
  const end = m.elapsed;
  if (m.pre) {
    line(`M0 ${mid} L${raceX(start)} ${mid}`, 'rl-setup', 'var(--ph-setup)');
    heads.push({ from: 0, to: start, y: mid, c: 'var(--ph-setup)' });
  }
  if (!two) {
    const lane = m.lanes[0];
    line(`M${raceX(lane.start)} ${mid} L${raceX(lane.end)} ${mid}`, lane.kind === 'check' ? 'rl-check' : 'rl-work');
    heads.push({ from: lane.start, to: lane.end, y: mid, c: color });
  } else {
    const s = raceX(start), e = raceX(end), bend = 18;
    if (m.id === 'dynamic') line(`M${s} ${mid} L${e} ${mid}`, 'rl-ctrl', 'var(--ph-setup)');
    m.lanes.forEach((lane, i) => {
      const y = ys[i];
      const cls = lane.kind === 'check' ? 'rl-check' : 'rl-work';
      const busyToEnd = lane.end >= end - 1;
      const laneEnd = busyToEnd ? e - bend : Math.max(s + bend, Math.min(raceX(lane.end), e - bend));
      line(`M${s} ${mid} C${s + bend * 0.6} ${mid} ${s + bend * 0.4} ${y} ${s + bend} ${y} L${laneEnd} ${y}`, cls);
      if (!busyToEnd && laneEnd < e - bend) line(`M${laneEnd} ${y} L${e - bend} ${y}`, 'rl-wait');
      line(`M${e - bend} ${y} C${e - bend * 0.4} ${y} ${e - bend * 0.6} ${mid} ${e} ${mid}`, busyToEnd ? cls : 'rl-wait');
      heads.push({ from: lane.start, to: lane.end, y, c: color });
      labels.push({ y, text: lane.label, start, below: i === 1 });
    });
    for (const msg of m.messages ?? []) paths.push(`<line x1="${raceX(msg.t)}" y1="${ys[0] + 7}" x2="${raceX(msg.t)}" y2="${ys[1] - 7}" class="rl-msg"/>`);
  }
  if (m.pre) stops.push({ t: start, y: mid, label: m.pre.label, below: false });
  for (const st of m.stops) {
    const y = st.lane === 'mid' ? mid : ys[Math.min(Number(st.lane) || 0, ys.length - 1)];
    // Check rounds are drawn as unlabeled markers on the tester lane; the lane label names it.
    const label = st.lane === 1 || /merge/.test(st.label) ? '' : st.label;
    stops.push({ t: st.t, y, label, below: st.lane === 'mid' && st.t >= end - 1 });
  }
  return { m, height, mid, paths, stops, heads, labels };
}

function buildRace() {
  const round = RACE.data.tasks[RACE.task].rounds[RACE.round];
  const methods = ORDER.map((id) => round.methods.find((m) => m.id === id)).filter(Boolean);
  RACE.max = Math.ceil((Math.max(...methods.map((m) => m.elapsed)) + 20) / 60) * 60;
  RACE.rows = methods.map(raceRow);
  // Minute ticks on wide screens; wider spacing on narrow ones so labels never collide.
  const width = $('#race-chart').clientWidth || 1000;
  const step = width < 640 ? (RACE.max > 480 ? 180 : 120) : 60;
  RACE.max = Math.ceil(RACE.max / step) * step;
  const ticks = [];
  for (let t = 0; t <= RACE.max; t += step) ticks.push(t);
  $('#race-chart').style.setProperty('--ticks', String(RACE.max / step));
  $('#race-ticks').innerHTML = ticks.map((t) => `<span style="left:${placeX(t)}">${t / 60}m</span>`).join('');
  $('#race-rows').innerHTML = RACE.rows.map(({ m, height, mid, paths, stops, heads, labels }) => {
    const flag = `<span class="race-flag ${m.passed ? 'pass' : 'fail'}" data-t="${m.elapsed}" style="left:${placeX(m.elapsed)};top:${mid}px"><b aria-hidden="true">${m.passed ? '✓' : '✕'}</b>${secs(m.elapsed)}<small>${escapeHTML(m.result)}${(m.stops.find((s) => /merge/.test(s.label)) || {}).label ? ` · ${escapeHTML(m.stops.find((s) => /merge/.test(s.label)).label)}` : ''}</small></span>`;
    const who = m.lanes.length > 1 ? m.lanes.map((l) => l.label).join(' · ') : '1 agent';
    return `<div class="race-row" style="--h:${height}px">
      <div class="race-name"><span class="race-bots">${m.lanes.map(() => botSVG(COLORS[m.id])).join('')}</span><span><strong>${escapeHTML(m.label)}</strong><small>${escapeHTML(who)}</small></span></div>
      <div class="race-track" role="img" aria-label="${escapeHTML(m.label)}: ${secs(m.elapsed)}, ${m.passed ? 'passed' : 'failed'}">
        <svg class="race-svg" viewBox="0 0 1000 ${height}" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>
        ${labels.map((l) => `<span class="race-lane-label${l.below ? ' below' : ''}" style="left:${placeX(l.start)};top:${l.y}px">${escapeHTML(l.text)}</span>`).join('')}
        ${stops.map((s) => `<span class="race-stop${s.label ? '' : ' minor'}${s.below ? ' below' : ''}" data-t="${s.t}" style="left:${placeX(s.t)};top:${s.y}px">${s.label ? `<em>${escapeHTML(s.label)}</em>` : ''}</span>`).join('')}
        ${heads.map((h, i) => `<span class="race-head" data-head="${i}" style="top:${h.y}px;--c:${h.c}"></span>`).join('')}
        ${flag}
      </div>
    </div>`;
  }).join('');
  $('#phase-body').innerHTML = methods.map((m) => {
    const phases = m.phases.map((p, i) => `<li><span class="phase-step">${i + 1}</span><b>${escapeHTML(p.label)}</b>${p.seconds === null ? '' : `<span class="mono">${secs(p.seconds)}</span>`}${p.detail ? `<small>${escapeHTML(p.detail)}</small>` : ''}</li>`).join('');
    return `<tr><th scope="row"><i class="phase-swatch" style="background:${COLORS[m.id]}" aria-hidden="true"></i>${escapeHTML(m.label)}</th><td><ol class="phase-steps">${phases}</ol></td><td class="mono nowrap">${secs(m.elapsed)}</td><td>${m.passed ? 'passed' : 'failed'}<small class="cell-sub">${escapeHTML(m.result)}</small></td></tr>`;
  }).join('');
  $$('#race-rounds button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === RACE.round)));
  if (reducedMotion.matches) RACE.time = RACE.max;
  renderRace();
}

function renderRace() {
  const t = RACE.time;
  $('#race-chart').style.setProperty('--p', (clamp(t, 0, RACE.max) / RACE.max).toFixed(5));
  $('#race-clock').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  $$('#race-rows .race-row').forEach((rowEl, index) => {
    const row = RACE.rows[index];
    $$('[data-t]', rowEl).forEach((el) => el.classList.toggle('on', t >= Number(el.dataset.t) - 0.01));
    $$('.race-head', rowEl).forEach((el) => {
      const h = row.heads[Number(el.dataset.head)];
      const live = t > h.from && t < h.to && t < row.m.elapsed;
      el.classList.toggle('on', live);
      if (live) el.style.left = placeX(t);
    });
  });
}

function raceFrame(now) {
  if (!RACE.playing) return;
  if (RACE.last !== null) RACE.time = Math.min(RACE.max, RACE.time + Math.min(0.1, (now - RACE.last) / 1000) * RACE.speed);
  RACE.last = now;
  renderRace();
  if (RACE.time >= RACE.max) { RACE.playing = false; return; }
  requestAnimationFrame(raceFrame);
}

function startRace() {
  if (reducedMotion.matches) { RACE.time = RACE.max; renderRace(); return; }
  RACE.time = 0; RACE.last = null;
  const wasPlaying = RACE.playing;
  RACE.playing = true;
  renderRace();
  if (!wasPlaying) requestAnimationFrame(raceFrame);
}

async function initRace() {
  if (!$('#race-chart')) return;
  try {
    const response = await fetch('./data/race.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    RACE.data = await response.json();
  } catch {
    $('#race-rows').innerHTML = '<p class="loading-copy">The race data could not load.</p>';
    return;
  }
  const taskSelect = $('#race-task');
  taskSelect.innerHTML = RACE.data.tasks.map((t, i) => `<option value="${i}">${escapeHTML(t.label)}</option>`).join('');
  RACE.task = Math.max(0, RACE.data.tasks.findIndex((t) => t.key === RACE.data.defaultTask));
  taskSelect.value = String(RACE.task);
  taskSelect.addEventListener('change', () => { RACE.task = Number(taskSelect.value); buildRace(); startRace(); });
  const speedSelect = $('#race-speed');
  RACE.speed = Number(speedSelect.value);
  speedSelect.addEventListener('change', () => { RACE.speed = Number(speedSelect.value); });
  $('#race-rounds').innerHTML = RACE.data.tasks[RACE.task].rounds.map((r, i) => `<button type="button" class="round-button" data-round="${i}" aria-pressed="false">Round ${r.index}</button>`).join('');
  $$('#race-rounds button').forEach((b) => b.addEventListener('click', () => { RACE.round = Number(b.dataset.round); buildRace(); startRace(); }));
  $('#race-replay').addEventListener('click', startRace);
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { const keep = RACE.time; buildRace(); RACE.time = Math.min(keep, RACE.max); renderRace(); }, 200); });
  buildRace();
  // Play once when the race scrolls into view.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { startRace(); observer.disconnect(); }
    }, { threshold: 0.3 });
    observer.observe($('#race-chart'));
  } else startRace();
}

initRace();
