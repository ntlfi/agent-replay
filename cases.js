import { mountThread, isSent } from './chat.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const seconds = (n) => `${Math.round(n)} s`;
const clock = (n) => { const rounded = Math.round(n); return `${String(Math.floor(rounded/60)).padStart(2,'0')}:${String(rounded%60).padStart(2,'0')}`; };
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const TEAM_AGENTS = { agent1: { label: 'Agent 1', color: 'var(--team)', side: 'left' }, agent2: { label: 'Agent 2', color: 'var(--agent2)', side: 'right' } };
let messageData = null;
let thread = null;
const state = {data:null, caseId:'pallets_click_task_2800_f1_f7', baseline:'solo_checked', metric:'elapsed', twoOnly:false, time:0, playing:false, lastFrame:null, speed:16, max:1};
const currentCase = () => state.data.cases.find(c => c.id === state.caseId);
const run = (c, id) => c.runs.find(r => r.id === id);
const eligible = (a, b) => [a,b].every(r => r.passed === true && r.validTiming && r[state.metric] !== null);
const outcome = (r) => r.passed === null ? 'Pending' : r.passed ? 'Pass' : 'Fail';
const percent = (a, b) => Math.abs(100 * (1 - a / b)).toFixed(1).replace(/\.0$/, '');
const METHODS = [{id:'team', dot:'team', color:'var(--team)'}, {id:'solo_checked', dot:'checked', color:'var(--checked)'}, {id:'solo', dot:'solo', color:'var(--solo)'}];
const plotted = (r) => r.validTiming && r[state.metric] !== null && r[state.metric] !== undefined;
// One axis for every row, so positions compare across tasks. Filters never rescale it.
function axisFor(metric) {
  const values = state.data.cases.flatMap(c => c.runs).filter(r => r.validTiming && r[metric] !== null).map(r => r[metric]);
  const max = Math.max(1, ...values);
  const step = [50, 100, 200, 250, 500].find(s => max / s <= 5) ?? 500;
  return { max: Math.ceil(max / step) * step, step };
}
function dotPlot(c, axis) {
  const team = run(c,'team'), base = run(c,state.baseline);
  const x = (v) => `${100 * v / axis.max}%`;
  let link = '';
  if (plotted(team) && plotted(base)) {
    const a = Math.min(team[state.metric], base[state.metric]), b = Math.max(team[state.metric], base[state.metric]);
    link = `<span class="dp-link" style="left:${x(a)};width:${x(b - a)}"></span>`;
  }
  const dots = METHODS.map(m => ({m, r: run(c, m.id)})).filter(({r}) => plotted(r)).map(({m, r}) => `<span class="dp-dot ${r.passed ? 'pass' : 'fail'}${m.id !== 'team' && m.id !== state.baseline ? ' is-dim' : ''}" style="left:${x(r[state.metric])};--c:${m.color}" data-tip-label="${escapeHTML(r.label)}" data-tip-value="${seconds(r[state.metric])}" data-tip-outcome="${outcome(r)}"></span>`).join('');
  return `<div class="dotplot" style="--tick:${100 * axis.step / axis.max}%" aria-hidden="true">${link}${dots || '<span class="dp-none">Timing excluded</span>'}</div>`;
}

function renderTable() {
  const cases = state.data.cases.filter(c => !state.twoOnly || run(c,'team').implementers === 2);
  const paired = cases.filter(c => eligible(run(c,'team'), run(c,state.baseline)));
  const wins = paired.filter(c => run(c,'team')[state.metric] < run(c,state.baseline)[state.metric]);
  const two = paired.filter(c => run(c,'team').implementers === 2);
  const twoWins = two.filter(c => run(c,'team')[state.metric] < run(c,state.baseline)[state.metric]);
  $('#wins').textContent = `${wins.length} / ${paired.length}`;
  $('#wins-description').textContent = `Mutually solved, uninterrupted tasks vs. ${state.baseline === 'solo' ? 'ordinary solo' : 'solo + checks'}.`;
  $('#two-wins').textContent = `${twoWins.length} / ${two.length}`;
  $('#two-description').textContent = 'Wins when the team assigned two actual draft implementers.';
  $$('th[data-col]').forEach(th => th.classList.toggle('is-baseline', th.dataset.col === state.baseline));
  $('#saved-heading').textContent = `Team time saved vs. ${state.baseline === 'solo' ? 'ordinary solo' : 'solo + checks'}`;
  const axis = axisFor(state.metric);
  $('#dp-title').textContent = state.metric === 'elapsed' ? 'Full completion time, all workflows' : 'Implementation phase, all workflows';
  const ticks = []; for (let t = 0; t <= axis.max; t += axis.step) ticks.push(t);
  $('#dp-axis').innerHTML = ticks.map(t => `<span style="left:${100 * t / axis.max}%">${t} s</span>`).join('');
  $('#metric-note').textContent = state.metric === 'elapsed' ? 'Full completion: setup to frozen source, including merge and checks. Grading is not on the clock.' : 'Implementation phase: workspace ready to end of drafting. A later pass does not mean the draft already passed.';
  $('#table-caption').textContent = `${cases.length} tasks, including failures${state.twoOnly ? '' : ' and interruptions'}. Select one to replay it.`;
  const cell = (r) => `<span class="study-time">${r.validTiming && r[state.metric] !== null ? seconds(r[state.metric]) : '—'}</span><span class="study-outcome ${r.passed === null ? 'study-excluded' : r.passed ? 'study-pass' : 'study-failed'}">${outcome(r)}${!r.validTiming ? ' · interrupted' : r[state.metric] === null ? ' · no draft boundary' : ''}</span>`;
  $('#case-rows').innerHTML = cases.map(c => {
    const team = run(c,'team'), baseline = run(c,state.baseline);
    let comparison = '<span class="study-excluded">Not both passed</span>';
    if (!team.validTiming || !baseline.validTiming) comparison = '<span class="study-excluded">Timing excluded</span>';
    else if (eligible(team,baseline)) {
      const faster = team[state.metric] < baseline[state.metric];
      comparison = `<span class="${faster ? 'study-faster' : 'study-slower'}">${percent(team[state.metric],baseline[state.metric])}% ${faster ? 'less' : 'more'} time</span><span class="study-cell-sub">${seconds(Math.abs(baseline[state.metric]-team[state.metric]))} ${faster ? 'saved' : 'longer'}</span>`;
    }
    const methodCells = METHODS.map(m => `<td class="${m.id === state.baseline ? 'is-baseline' : ''}">${cell(run(c, m.id))}</td>`).join('');
    return `<tr class="${c.id === state.caseId ? 'is-selected' : ''}"><td><button class="study-task-button" data-case="${escapeHTML(c.id)}" aria-label="Replay ${escapeHTML(c.repository)} task ${c.number}" ${c.id === state.caseId ? 'aria-current="true"' : ''}>${escapeHTML(c.repository)} #${c.number}</button><span class="study-cell-sub">Features ${c.featureIds.join(' + ')}</span></td><td><span class="study-owner">${team.implementers}</span></td><td class="dp-cell">${dotPlot(c, axis)}</td>${methodCells}<td>${comparison}</td></tr>`;
  }).join('');
  $$('[data-case]').forEach(button => button.addEventListener('click', () => { selectCase(button.dataset.case); $('#case-replay').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'}); }));
  if (state.data) renderObservation();
}

function renderObservation() {
  const c = currentCase(), a = run(c,'team'), b = run(c,state.baseline);
  const metric = state.metric === 'elapsed' ? 'full completion' : 'implementation phase';
  let text;
  if (eligible(a,b)) {
    const faster = a[state.metric] < b[state.metric];
    text = `<strong>${escapeHTML(c.repository)}: ${percent(a[state.metric],b[state.metric])}% ${faster ? 'less' : 'more'} time</strong> for the team’s ${metric} (${seconds(a[state.metric])} vs. ${seconds(b[state.metric])}) against ${escapeHTML(b.label.toLowerCase())}. Both final submissions passed.`;
  } else text = `${escapeHTML(c.repository)} does not supply an eligible speed comparison against ${escapeHTML(b.label.toLowerCase())}: ${!a.validTiming || !b.validTiming ? 'the timing is interrupted or pending' : 'both final submissions did not pass'}.`;
  let note = a.implementers === 1 ? 'The team used one draft implementer. This case does not demonstrate a benefit from two parallel implementers.' : 'The team assigned two draft implementers. One recorded attempt per workflow; this is an observation, not a replicated effect.';
  const ordinary = run(c,'solo');
  if (state.baseline === 'solo_checked' && ordinary.passed && ordinary.validTiming && a.passed && a.validTiming && ordinary.elapsed < a.elapsed) note += ` Ordinary solo also passed and finished in ${seconds(ordinary.elapsed)}, faster than the team’s ${seconds(a.elapsed)} full workflow.`;
  $('#case-observation').innerHTML = `<p>${text}</p><p>${note}</p>`;
}

function setPlaying(value) {
  state.playing = value;
  state.lastFrame = null;
  $('#stage-play').textContent = value ? 'Pause' : state.time >= state.max ? 'Play again' : 'Play stages';
}

function selectCase(id) {
  if (!state.data.cases.some(c => c.id === id)) return;
  state.caseId = id;
  state.time = 0;
  setPlaying(false);
  const c = currentCase(), valid = c.runs.filter(r => r.validTiming);
  state.max = Math.max(1, ...valid.map(r => r.elapsed));
  $('#case-title').textContent = c.name;
  $('#case-description').textContent = c.description;
  $('#case-picker').value = id;
  $('#task-source').href = c.sourceUrl;
  $('#dspy-replay').hidden = c.repository !== 'DSPy';
  $('#stage-scrubber').max = String(state.max);
  for (const id of ['stage-play','stage-previous','stage-next','stage-reset','stage-scrubber']) $(`#${id}`).disabled = valid.length === 0;
  $('#stage-lanes').innerHTML = c.runs.map(r => `<div class="study-stage-lane" data-lane="${r.id}"><div class="study-lane-name"><i class="key-dot ${METHODS.find(m => m.id === r.id)?.dot ?? ''}" aria-hidden="true"></i><span>${escapeHTML(r.label)}<small>${r.id === 'team' ? `${r.implementers} draft owner${r.implementers===1?'':'s'}` : '1 draft owner'}</small></span></div>${r.validTiming ? `<div class="study-lane-track" aria-hidden="true">${r.phases.map((p,i) => `<span class="study-phase study-${p.id}" style="left:${100*p.start/state.max}%;width:${100*(p.end-p.start)/state.max}%"></span><span class="study-phase-progress study-${p.id}" data-phase="${i}" style="left:${100*p.start/state.max}%;width:0%"></span>`).join('')}${r.id === 'team' ? messagesFor(c).map(m => `<span class="study-msg" data-t="${m.t}" style="left:${100*m.t/state.max}%;--c:${TEAM_AGENTS[m.from]?.color ?? 'var(--team)'}"></span>`).join('') : ''}<span class="study-lane-cursor"></span></div><div class="study-lane-state"><strong>${seconds(r.elapsed)}</strong><span>Ready</span></div>` : `<div class="study-lane-unavailable">${outcome(r)} · ${escapeHTML(r.note)}</div>`}</div>`).join('');
  $('#case-costs').innerHTML = c.runs.map(r => `<article><span><i class="key-dot ${METHODS.find(m => m.id === r.id)?.dot ?? ''}" aria-hidden="true"></i>${escapeHTML(r.label)} · API spend</span><strong>${r.cost === null ? 'Pending' : `$${r.cost.toFixed(4)}`}</strong><small>${r.calls === null ? 'Unfinished record' : `${r.calls} model calls · final outcome: ${outcome(r)}`}</small></article>`).join('');
  const sources = c.runs.flatMap(r => r.sources.map(s => ({...s,label:r.label})));
  $('#evidence-sources').innerHTML = sources.map(s => `<li>${escapeHTML(s.label)}: ${escapeHTML(s.path)}</li>`).join('');
  buildConversation(c);
  renderTable();
  renderClock();
  const url = new URL(location.href); url.searchParams.set('case',id); history.replaceState(null,'',url);
  $('#study-announcer').textContent = `${c.repository} task ${c.number} selected. Playback reset to the start.`;
}

// Messages exported for this task's team trial (same clock as its lane), or [] if unavailable.
function messagesFor(c) {
  const recorded = messageData?.cases?.[c.id];
  const team = run(c, 'team');
  return recorded && team && Math.abs(recorded.elapsed - team.elapsed) < 0.5 ? recorded.messages : [];
}

function buildConversation(c) {
  const box = $('#case-conversation');
  const recorded = messageData?.cases?.[c.id];
  box.hidden = !recorded;
  thread = null;
  if (!recorded) return;
  const messages = messagesFor(c);
  const from1 = messages.filter(m => m.from === 'agent1').length;
  $('#conv-stat').innerHTML = messages.length ? `${messages.length}<small>messages</small><small>Agent 1 sent ${from1}, Agent 2 sent ${messages.length - from1}</small>` : '0<small>messages</small>';
  const team = run(c, 'team');
  thread = mountThread($('#case-thread'), {
    messages, agents: TEAM_AGENTS, theme: 'light', reducedMotion: reducedMotion.matches, mode: 'all',
    emptyText: team.implementers === 1 ? 'The two team agents sent each other no messages. On this task the team assigned a single draft implementer.' : 'The two team agents sent each other no messages on this task.',
    onSeek: (t) => { setPlaying(false); state.time = Math.min(t, state.max); renderClock(); setPlaying(false); },
  });
}

function renderClock() {
  thread?.update(state.time);
  document.querySelectorAll('.study-msg').forEach(tick => tick.classList.toggle('is-sent', isSent({ t: Number(tick.dataset.t) }, state.time)));
  $('#clock').textContent = currentCase().runs.some(r => r.validTiming) ? `${clock(state.time)} / ${clock(state.max)}` : 'Timing excluded';
  $('#stage-scrubber').value = String(state.time);
  $('#stage-scrubber').setAttribute('aria-valuetext',`${Math.round(state.time)} recorded seconds`);
  for (const r of currentCase().runs.filter(r => r.validTiming)) {
    const lane = $(`[data-lane="${r.id}"]`);
    for (let i=0;i<r.phases.length;i++) {
      const p = r.phases[i];
      lane.querySelector(`[data-phase="${i}"]`).style.width = `${100*Math.max(0,Math.min(state.time,p.end)-p.start)/state.max}%`;
    }
    lane.querySelector('.study-lane-cursor').style.left = `${100*Math.min(state.time,r.elapsed)/state.max}%`;
    const phase = r.phases.find(p => state.time >= p.start && state.time < p.end);
    lane.querySelector('.study-lane-state span').textContent = state.time >= r.elapsed ? `Frozen · ${outcome(r)} afterward` : phase?.label ?? 'Ready';
  }
}

function step(direction) {
  setPlaying(false);
  const points = [...new Set([0,...currentCase().runs.filter(r=>r.validTiming).flatMap(r=>r.phases.map(p=>p.end))])].sort((a,b)=>a-b);
  state.time = direction > 0 ? points.find(t=>t>state.time+.01) ?? state.max : points.filter(t=>t<state.time-.01).at(-1) ?? 0;
  renderClock(); setPlaying(false);
}

function frame(now) {
  if (state.playing && state.data) {
    if (state.lastFrame !== null) state.time = Math.min(state.max, state.time + Math.min(.1,(now-state.lastFrame)/1000)*state.speed);
    state.lastFrame = now;
    renderClock();
    if (state.time >= state.max) setPlaying(false);
  }
  requestAnimationFrame(frame);
}

async function init() {
  try {
    const messageRequest = fetch('./data/messages.json').then(r => r.ok ? r.json() : null).catch(() => null);
    const response = await fetch('./data/comparison.json');
    if (!response.ok) throw new Error('The recorded comparison could not be loaded.');
    state.data = await response.json();
    messageData = await messageRequest;
    $('#case-picker').innerHTML = state.data.cases.map(c=>`<option value="${escapeHTML(c.id)}">${escapeHTML(c.repository)} #${c.number}</option>`).join('');
    $('#boundary-note').textContent = `${state.data.definitions.phaseBoundary} ${state.data.definitions.eligibility}`;
    const requested = new URLSearchParams(location.search).get('case');
    selectCase(state.data.cases.some(c=>c.id===requested) ? requested : state.caseId);
    $('#baseline').addEventListener('change', e=>{state.baseline=e.target.value;renderTable();});
    $('#metric').addEventListener('change',e=>{state.metric=e.target.value;renderTable();});
    $('#two-only').addEventListener('change',e=>{state.twoOnly=e.target.checked;renderTable();});
    $('#case-picker').addEventListener('change',e=>selectCase(e.target.value));
    $('#stage-play').addEventListener('click',()=>{if(state.time>=state.max)state.time=0;setPlaying(!state.playing);renderClock();});
    $('#stage-reset').addEventListener('click',()=>{setPlaying(false);state.time=0;renderClock();});
    $('#stage-previous').addEventListener('click',()=>step(-1));
    $('#stage-next').addEventListener('click',()=>step(1));
    $('#stage-speed').addEventListener('change',e=>{state.speed=Number(e.target.value);});
    $('#stage-scrubber').addEventListener('input',e=>{setPlaying(false);state.time=Number(e.target.value);renderClock();setPlaying(false);});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false);});
    const tip = $('#dp-tooltip');
    $('#case-rows').addEventListener('pointerover', e => {
      const dot = e.target.closest('.dp-dot');
      if (!dot) { tip.hidden = true; return; }
      tip.style.setProperty('--c', dot.style.getPropertyValue('--c'));
      tip.replaceChildren();
      const value = document.createElement('strong'); value.textContent = dot.dataset.tipValue;
      const key = document.createElement('i');
      tip.append(value, key, document.createTextNode(`${dot.dataset.tipLabel} · ${dot.dataset.tipOutcome}`));
      tip.hidden = false;
      const r = dot.getBoundingClientRect();
      tip.style.left = `${Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
      tip.style.top = `${r.top - tip.offsetHeight - 6}px`;
    });
    $('#case-rows').addEventListener('pointerleave', () => { tip.hidden = true; });
    window.addEventListener('scroll', () => { tip.hidden = true; }, {passive:true});
    requestAnimationFrame(frame);
  } catch(error) {
    $('#case-rows').innerHTML = `<tr><td colspan="7" class="study-error">${escapeHTML(error.message)} Reload the page to try again.</td></tr>`;
    $('#case-title').textContent = 'Recording unavailable';
  }
}
init();
