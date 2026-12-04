import { mountThread, isSent } from './chat.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const pct = (value, total) => `${clamp(value / total, 0, 1) * 100}%`;
const timeLabel = (seconds) => { const n = Math.max(0, Math.round(seconds)); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };
const shortTime = (seconds) => `${Math.round(seconds)} s`;
const icons = {
  play: '<svg viewBox="0 0 16 16"><path d="M4 2.5 13 8l-9 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M3 2.5h3.5v11H3zM9.5 2.5H13v11H9.5z"/></svg>',
  previous: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3h1.8v10H3zM13 3 5.5 8l7.5 5z"/></svg>',
  next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.2 3H13v10h-1.8zM3 3l7.5 5L3 13z"/></svg>',
};
$('#previous').innerHTML = icons.previous;
$('#next').innerHTML = icons.next;
$('#play-icon').innerHTML = icons.play;

// How long (recorded seconds) a step keeps its file highlight, and a message its bubble.
const ACTION_HOLD = 10;
const MESSAGE_HOLD = 16;
const state = { data: null, runId: 'team', time: 0, playing: false, speed: 12, lastFrame: null, lastAction: '', lastMessage: -1, maxTime: 360, dragging: false };
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Identity colors. The dark stage uses steps validated against the stage surface;
// light charts use the light steps. Agent 2 only ever appears beside Agent 1.
// The whole player sits on the dark surface, so its marks use the stage steps;
// tool intervals use the same hue at reduced strength (height also differs).
const tintOf = (color) => `color-mix(in srgb, ${color} 42%, var(--stage))`;
const RUNS = {
  team: { dot: 'team', stage: ['var(--stage-a1)', 'var(--stage-a2)'], mark: ['var(--stage-a1)', 'var(--stage-a2)'], tint: [tintOf('var(--stage-a1)'), tintOf('var(--stage-a2)')] },
  solo_checked: { dot: 'checked', stage: ['var(--stage-checked)'], mark: ['var(--stage-checked)'], tint: [tintOf('var(--stage-checked)')] },
  solo: { dot: 'solo', stage: ['var(--stage-solo)'], mark: ['var(--stage-solo)'], tint: [tintOf('var(--stage-solo)')] },
};
// Agent-to-agent messages from data/messages.json when loaded; otherwise the curated message steps.
const messagesOf = (run) => run.messages ?? run.activity.filter((a) => a.kind === 'message').map((a) => ({ t: a.time, from: a.agent }));
const phaseNames = { setup: 'Setup', implementation: 'Implementation', integration: 'Integration', verification: 'Verification', repair: 'Repair', complete: 'Source frozen' };
const actionSymbols = { setup: '{ }', inspect: '⌕', read: '⌕', edit: '</>', implement: '</>', checkpoint: '⎇', message: '···', coordinate: '···', test: '✓', check: '✓', verify: '✓', verification: '✓', integration: '⋈', submit: '▣', complete: '■', merge: '⋈' };
const verbs = { inspect: 'reading', read: 'reading', edit: 'editing', implement: 'editing', checkpoint: 'committing', test: 'testing', check: 'writing a check', message: 'discussing', coordinate: 'discussing', submit: 'submitting' };
const focusVerbs = { ...verbs, test: 'running', check: 'writing a check' };
const WRITE_KINDS = new Set(['edit', 'implement', 'checkpoint']);

let TILES = [];
const currentRun = () => state.data.runs.find((run) => run.id === state.runId);
const agentIndex = (run, id) => run.agents.findIndex((agent) => agent.id === id);
const stageColor = (run, id) => RUNS[run.id].stage[Math.max(0, agentIndex(run, id))];
const markColor = (run, id) => RUNS[run.id].mark[Math.max(0, agentIndex(run, id))];
const shortAgent = (run, id) => (agentIndex(run, id) < 0 ? 'SYS' : `A${agentIndex(run, id) + 1}`);
const actorName = (run, id) => run.agents.find((agent) => agent.id === id)?.label ?? 'Workflow controller';
const harnessId = (run) => [...new Set(run.intervals.map((iv) => iv.agent))].find((id) => agentIndex(run, id) < 0) ?? null;
const featureName = (feature) => { const name = feature.title.replace(/^Cache\s+/i, ''); return name.charAt(0).toUpperCase() + name.slice(1); };

function phaseAt(run, time) {
  if (time >= run.elapsed - 1e-6) return { id: 'complete', label: 'Source frozen' };
  return run.phases.find((phase) => time >= phase.start && time < phase.end) ?? run.phases[0];
}
function actionAt(run, time) { let found = run.activity[0]; for (const action of run.activity) { if (action.time <= time + 0.0001) found = action; else break; } return found; }
function tilesFor(action) {
  const ids = new Set();
  for (const file of action.files ?? []) {
    if (file.startsWith('tests/')) ids.add('tests');
    else if (TILES.some((tile) => tile.id === file)) ids.add(file);
  }
  if (!ids.size && !action.scratch && ['test', 'check'].includes(action.kind)) ids.add('tests');
  return [...ids];
}
// The step an agent is currently working on, held briefly after it completes.
function focusAction(run, id, time) {
  let found = null;
  for (const action of run.activity) {
    if (action.agent !== id) continue;
    const start = Math.max(action.start ?? action.time, action.time - 6);
    if (time >= start && time <= action.time + ACTION_HOLD) found = action;
  }
  return found;
}
function activeIntervals(run, id, time) { return run.intervals.filter((iv) => iv.agent === id && time >= iv.start && time < iv.end); }

function setPlaying(playing) {
  state.playing = playing;
  state.lastFrame = null;
  document.body.classList.toggle('is-playing', playing);
  document.body.classList.toggle('is-paused', !playing);
  $('#play-icon').innerHTML = icons[playing ? 'pause' : 'play'];
  $('#play-label').textContent = playing ? 'Pause replay' : state.data && state.time >= currentRun().elapsed ? 'Play again' : 'Play replay';
  $('#play').setAttribute('aria-label', playing ? 'Pause the replay' : 'Play the replay');
}

/* ---------- Stage: agents, message channel, branches, repository ---------- */

function agentCard(run, agent, index) {
  return `<article class="agent" data-agent="${escapeHTML(agent.id)}" style="--c:${RUNS[run.id].stage[index]}">
    <div class="agent-head"><div class="avatar" aria-hidden="true"><span class="eyes"></span></div><div class="agent-id"><div class="agent-name">${escapeHTML(agent.label)}</div><div class="agent-role">${escapeHTML(agent.feature)}</div></div><span class="agent-count mono" title="Narrated steps replayed"></span></div>
    <p class="agent-status"><i aria-hidden="true"></i><span>Waiting for the workspace</span></p>
    <p class="agent-focus"><span class="focus-verb"></span><span class="focus-target mono"></span></p>
    <div class="agent-progress" aria-hidden="true"><span></span></div>
  </article>`;
}

function buildStage(run) {
  const team = run.agents.length > 1;
  const cards = run.agents.map((agent, index) => agentCard(run, agent, index));
  const messages = messagesOf(run).length;
  $('#stage-agents').className = `stage-agents ${team ? 'is-team' : 'is-solo'}`;
  $('#stage-agents').innerHTML = team
    ? `${cards[0]}<div class="channel" aria-hidden="true" style="--c1:${RUNS.team.stage[0]};--c2:${RUNS.team.stage[1]}"><span class="channel-line"></span><span class="envelope"></span><span class="channel-count mono${run.messages ? ' is-link' : ''}"${run.messages ? ' title="Show every message"' : ''}><b>0</b>/${messages}<br>msgs</span></div>${cards[1]}`
    : cards[0];
  $('#stage-links').className = `stage-links ${team ? 'is-team' : 'is-solo'}`;
  $('#stage-links').innerHTML = team
    ? `<span class="branch b1" style="--c:${RUNS.team.stage[0]}"><i class="particle"></i></span><span class="branch b2" style="--c:${RUNS.team.stage[1]}"><i class="particle"></i></span><span class="merge"><i class="merge-node"></i></span><div class="bubble" id="bubble" hidden><span class="bubble-meta mono"></span><span class="bubble-text"></span></div>`
    : `<span class="branch b0" style="--c:${RUNS[run.id].stage[0]}"><i class="particle"></i></span>`;
  $('#file-grid').innerHTML = TILES.map((tile) => `<div class="file" data-file="${escapeHTML(tile.id)}">
      <span class="file-top"><span class="file-dir mono">${escapeHTML(tile.dir)}</span><span class="file-meta">${tile.features.length ? tile.features.map((f) => `<span class="file-feature">${escapeHTML(f)}</span>`).join('') : '<span class="file-feature">checks</span>'}</span></span>
      <span class="file-name mono">${escapeHTML(tile.name)}</span>
      <span class="file-foot"><span class="file-owners"></span><span class="file-verb mono"></span></span>
    </div>`).join('');
  $('#phase-rail').innerHTML = run.phases.map((phase, index) => `<li data-phase="${index}"><span class="rail-index">${index + 1}</span><span class="rail-label">${escapeHTML(phase.label)}</span></li>`).join('') + '<li data-phase="done"><span class="rail-index">■</span><span class="rail-label">Frozen</span></li>';
}

function renderRail(run, time, finished) {
  $$('#phase-rail li').forEach((item) => {
    const index = item.dataset.phase;
    const phase = run.phases[Number(index)];
    const done = index === 'done' ? finished : finished || time >= phase.end;
    const current = index === 'done' ? finished : !finished && time >= phase.start && time < phase.end;
    item.classList.toggle('is-done', done && !current);
    item.classList.toggle('is-current', current);
    if (current) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
  });
}

function renderAgents(run, time, phase, finished) {
  for (const card of $$('.agent')) {
    const id = card.dataset.agent;
    const active = activeIntervals(run, id, time);
    const api = active.some((iv) => iv.kind === 'api');
    const tool = active.some((iv) => iv.kind === 'tool');
    const submitted = run.activity.some((a) => a.agent === id && a.kind === 'submit' && a.time <= time);
    const steps = run.activity.filter((a) => a.agent === id);
    const done = steps.filter((a) => a.time <= time).length;
    let text = 'Between recorded steps';
    if (finished) text = 'Work frozen';
    else if (phase.id === 'setup') text = 'Waiting for the workspace';
    else if (api) text = 'Generating a response';
    else if (tool) text = 'Running a tool';
    else if (phase.id === 'integration') text = 'Waiting for the merge';
    else if (phase.id === 'verification') text = 'Between check steps';
    else if (submitted) text = run.agents.length > 1 ? 'Draft submitted · waiting' : 'Draft submitted';
    else { const agent = run.agents.find((a) => a.id === id); if (agent?.idle) text = agent.idle; }
    card.classList.toggle('is-generating', api && !finished);
    card.classList.toggle('is-tool', tool && !api && !finished);
    card.classList.toggle('is-idle', !api && !tool);
    $('.agent-status span', card).textContent = text;
    $('.agent-count', card).textContent = `${done}/${steps.length}`;
    $('.agent-progress span', card).style.width = pct(done, Math.max(1, steps.length));
    const focus = finished ? null : focusAction(run, id, time);
    let verb = '', target = '';
    if (focus) {
      verb = focusVerbs[focus.kind] ?? 'working';
      const tiles = tilesFor(focus);
      if (focus.kind === 'message') target = run.agents.length > 1 ? `with ${actorName(run, run.agents.find((a) => a.id !== id)?.id)}` : '';
      else if (focus.kind === 'check' && focus.scratch) { verb = 'checking'; target = "the coder's code"; }
      else if (focus.kind === 'check') target = 'in tests/';
      else if (tiles.length) target = tiles.length > 1 ? `${tiles.length} files` : TILES.find((t) => t.id === tiles[0]).name;
      else if (focus.kind === 'submit') target = 'the draft';
      else target = 'the repository';
    }
    $('.focus-verb', card).textContent = verb;
    $('.focus-target', card).textContent = target;
    card.classList.toggle('has-focus', Boolean(focus));
  }
}

function renderLinks(run, time, phase, finished) {
  const team = run.agents.length > 1;
  const busy = (id) => !finished && activeIntervals(run, id, time).length > 0;
  if (!team) { $('.branch.b0')?.classList.toggle('flowing', busy(run.agents[0].id)); return; }
  const merged = ['integration', 'verification', 'complete'].includes(phase.id);
  $('.branch.b1').classList.toggle('flowing', busy(run.agents[0].id) && !merged);
  $('.branch.b2').classList.toggle('flowing', busy(run.agents[1].id) && !merged);
  const harness = harnessId(run);
  $('.stage-links').classList.toggle('is-merged', merged);
  $('.stage-links').classList.toggle('is-merging', phase.id === 'integration' && harness && busy(harness));
  const messages = run.activity.filter((a) => a.kind === 'message');
  const sent = messagesOf(run).filter((m) => isSent(m, time));
  $('.channel-count b').textContent = String(sent.length);
  const latestIndex = sent.length - 1;
  if (latestIndex > state.lastMessage && state.playing && !reducedMotion.matches) {
    const channel = $('.channel');
    const dir = sent[latestIndex].from === run.agents[0].id ? 'ltr' : 'rtl';
    channel.classList.remove('send-ltr', 'send-rtl');
    void channel.offsetWidth;
    channel.classList.add(`send-${dir}`);
  }
  state.lastMessage = latestIndex;
  const live = [...messages].reverse().find((m) => time >= Math.min(m.start ?? m.time, m.time) && time <= m.time + MESSAGE_HOLD);
  const bubble = $('#bubble');
  bubble.hidden = !live || finished;
  if (live) {
    const from = agentIndex(run, live.agent);
    const to = run.agents[1 - from];
    bubble.dataset.dir = from === 0 ? 'ltr' : 'rtl';
    bubble.style.setProperty('--c', RUNS.team.stage[from]);
    $('.bubble-meta', bubble).textContent = `${run.agents[from].label} → ${to.label} · ${timeLabel(live.time)}`;
    $('.bubble-text', bubble).textContent = live.title;
  }
}

function renderFiles(run, time, phase, finished) {
  const harness = harnessId(run);
  const harnessBusy = harness && !finished && activeIntervals(run, harness, time).length > 0;
  const focus = run.agents.map((agent) => ({ agent, action: finished ? null : focusAction(run, agent.id, time) }));
  for (const el of $$('.file')) {
    const id = el.dataset.file;
    const touching = focus.filter((f) => f.action && tilesFor(f.action).includes(id));
    const owners = run.agents.filter((agent) => run.activity.some((a) => a.agent === agent.id && a.time <= time && tilesFor(a).includes(id) && (id === 'tests' ? ['test', 'check'].includes(a.kind) : WRITE_KINDS.has(a.kind))));
    const harnessHere = harnessBusy && id === 'tests' && phase.id === 'verification' && !touching.length;
    el.classList.toggle('is-active', touching.length > 0 || harnessHere);
    el.classList.toggle('is-harness', harnessHere);
    el.classList.toggle('is-discussed', touching.length > 0 && touching.every((f) => f.action.kind === 'message'));
    el.classList.toggle('is-owned', owners.length > 0);
    el.style.setProperty('--c', touching[0] ? stageColor(run, touching[0].agent.id) : 'var(--stage-harness)');
    el.style.setProperty('--c2', touching[1] ? stageColor(run, touching[1].agent.id) : touching[0] ? stageColor(run, touching[0].agent.id) : 'var(--stage-harness)');
    $('.file-verb', el).textContent = harnessHere ? 'harness checks' : touching.map((f) => (run.agents.length > 1 ? `${shortAgent(run, f.agent.id)} ` : '') + (verbs[f.action.kind] ?? 'working')).join(' · ');
    $('.file-owners', el).innerHTML = owners.length
      ? owners.map((agent) => `<span class="owner" style="--c:${stageColor(run, agent.id)}"><i></i>${shortAgent(run, agent.id)}</span>`).join('')
      : `<span class="owner-none">${id === 'tests' ? 'no test runs yet' : 'no edits yet'}</span>`;
  }
}

function renderCodebase(run, time, phase, finished) {
  const team = run.agents.length > 1;
  const harness = harnessId(run);
  const harnessBusy = harness && !finished && activeIntervals(run, harness, time).length > 0;
  let title = 'Repository', subtitle = 'dspy/', stateText = 'setup';
  if (finished) { title = 'Final source frozen'; subtitle = 'Official grade, recorded after submission'; stateText = `${run.testsPassed}/${run.testsTotal} tests`; }
  else if (phase.stageTitle) { title = phase.stageTitle; subtitle = phase.stageSubtitle ?? subtitle; stateText = phase.stageState ?? stateText; }
  else if (phase.id === 'setup') { subtitle = run.roles === 'coder-tester' ? 'Preparing both workspaces' : 'Preparing the workspace and cached outline'; }
  else if (phase.id === 'implementation') { title = team ? 'Two branches in progress' : 'One branch in progress'; subtitle = team ? 'Each agent edits its own branch of dspy/' : 'One agent edits both features'; stateText = team ? '2 branches' : '1 branch'; }
  else if (phase.id === 'integration') { title = 'Merging both branches'; subtitle = 'The harness combines the two drafts and checks for regressions'; stateText = 'merge'; }
  else if (phase.id === 'verification') { title = team ? 'Checking the merged code' : 'Checking the implementation'; subtitle = team ? 'Each agent writes a public check; the harness runs them' : 'The agent writes a public check; the harness runs it'; stateText = 'checks'; }
  $('#codebase-title').textContent = title;
  $('#codebase-subtitle').textContent = subtitle;
  $('#codebase-state').textContent = stateText;
  $('#harness-chip').hidden = !harnessBusy;
  const codebase = $('#codebase');
  codebase.classList.toggle('is-merging', !finished && phase.id === 'integration');
  codebase.classList.toggle('complete', finished && run.passed);
  codebase.classList.toggle('incomplete', finished && !run.passed);
  const result = $('#codebase-result');
  result.hidden = !finished;
  if (finished) {
    result.innerHTML = run.featureResults.map((fr) => {
      const feature = state.data.task.features.find((f) => f.id === fr.id);
      const total = fr.testsPassed + fr.testsFailed;
      return `<span class="feature-result ${fr.passed ? 'pass' : 'fail'}"><span aria-hidden="true">${fr.passed ? '✓' : '✕'}</span>${escapeHTML(featureName(feature))} ${fr.testsPassed}/${total}<span class="sr-only">${fr.passed ? ' passed' : ' failed'}</span></span>`;
    }).join('') + `<span class="result-note">Graded in ${Math.round(run.gradingSeconds)} s after the replay clock stopped.</span>`;
  }
}

function renderInspector(run, action, time) {
  const index = run.activity.indexOf(action);
  const finished = time >= run.elapsed - 1e-6;
  $('#step-position').textContent = `${String(index + 1).padStart(2, '0')} / ${run.activity.length}`;
  const actor = $('#step-actor');
  const isAgent = agentIndex(run, action.agent) >= 0;
  actor.style.setProperty('--c', isAgent ? markColor(run, action.agent) : 'var(--stage-harness)');
  $('span', actor).textContent = isAgent ? `${actorName(run, action.agent)} · ${run.agents[agentIndex(run, action.agent)].feature}` : 'Workflow controller';
  $('#step-title').textContent = action.title;
  $('#step-detail').textContent = action.detail;
  $('#step-symbol').textContent = actionSymbols[action.kind] ?? '{ }';
  $('#step-symbol').style.setProperty('--c', isAgent ? markColor(run, action.agent) : 'var(--stage-harness)');
  $('#step-files').innerHTML = (action.files ?? []).slice(0, 5).map((file) => `<span class="file-tag" title="${escapeHTML(file)}">${escapeHTML(file.replace(/^dspy\//, ''))}</span>`).join('');
  $('#step-note').textContent = finished ? 'Official test results are shown after source freeze. They were not available during the recorded work.' : action.kind === 'message' ? (run.messages ? 'A summary of a recorded coordination step. Open Messages for the exact text the agents sent.' : 'A summary of a recorded coordination message, not an invented conversation.') : 'Completed actions are summarized from the trace. Use the step buttons to move at your own pace.';
  const upcoming = run.activity[index + 1];
  $('#step-next').innerHTML = upcoming && !finished ? `<span class="section-kicker">UP NEXT · ${timeLabel(upcoming.time)}</span><span><i style="--c:${agentIndex(run, upcoming.agent) >= 0 ? markColor(run, upcoming.agent) : 'var(--stage-harness)'}"></i>${escapeHTML(shortAgent(run, upcoming.agent))} · ${escapeHTML(upcoming.title)}</span>` : '';
  const visible = run.activity.filter((item) => item.time <= time + 0.0001).slice(-3);
  $('#console-lines').innerHTML = visible.map((item) => `<p class="console-line"><time>${timeLabel(item.time)}</time><span class="console-actor" style="--c:${agentIndex(run, item.agent) >= 0 ? stageColor(run, item.agent) : 'var(--stage-harness)'}"><i aria-hidden="true"></i>${shortAgent(run, item.agent).toLowerCase()}</span><span title="${escapeHTML(item.title)}">${escapeHTML(item.title)}</span></p>`).join('');
  $('#activity-count').textContent = `${index + 1}/${run.activity.length} STEPS`;
  $$('.strip-step').forEach((dot) => dot.classList.toggle('is-current', Number(dot.dataset.index) === index));
}

/* ---------- Activity strip: per-agent lanes, doubles as the scrubber ---------- */

function stripLanes(run) {
  const lanes = run.agents.map((agent, index) => ({ id: agent.id, label: agent.label, sub: agent.feature, type: 'agent', mark: RUNS[run.id].mark[index], tint: RUNS[run.id].tint[index] }));
  const harness = harnessId(run);
  if (harness) lanes.push({ id: harness, label: 'Harness', sub: harness === 'integration' ? 'merge + checks' : 'checks', type: 'harness', mark: 'var(--stage-harness)', tint: tintOf('var(--stage-harness)') });
  return lanes;
}

function buildStrip(run) {
  const lanes = stripLanes(run);
  const total = run.elapsed;
  $('#strip-labels').innerHTML = `<span class="row-phase"></span><span class="row-steps">Steps</span>${lanes.map((lane) => `<span class="row-${lane.type}"><i style="background:${lane.mark}"></i><span>${escapeHTML(lane.label)}<small>${escapeHTML(lane.sub)}</small></span></span>`).join('')}<span class="row-axis"></span>`;
  $('#strip-phases').innerHTML = run.phases.map((phase) => `<div class="strip-phase phase-${escapeHTML(phase.id)}" style="left:${pct(phase.start, total)};width:${pct(phase.end - phase.start, total)}"><span>${escapeHTML(phase.label)}</span></div>`).join('');
  const laneRows = lanes.map((lane) => `<div class="strip-lane row-${lane.type}" data-lane="${escapeHTML(lane.id)}">${run.intervals.filter((iv) => iv.agent === lane.id).map((iv) => `<span class="iv iv-${iv.kind}" style="left:${pct(iv.start, total)};width:${pct(iv.end - iv.start, total)};background:${iv.kind === 'api' ? lane.mark : lane.tint}"></span>`).join('')}</div>`).join('');
  const steps = `<div class="strip-steps row-steps">${run.activity.map((action, index) => `<span class="strip-step" data-index="${index}" style="left:${pct(action.time, total)};--c:${agentIndex(run, action.agent) >= 0 ? markColor(run, action.agent) : 'var(--stage-harness)'}"></span>`).join('')}</div>`;
  let messages = '';
  if (run.agents.length > 1) {
    // Row geometry mirrors the CSS: steps row 20px, agent rows 34px each.
    messages = messagesOf(run).map((m) => `<span class="strip-message ${agentIndex(run, m.from) === 0 ? 'down' : 'up'}" style="left:${pct(m.t, total)}"></span>`).join('');
  }
  $('#strip-lanes').innerHTML = steps + laneRows + messages;
  buildStripAxis(run);
  $('#key-message').hidden = run.agents.length < 2;
  const plot = $('#strip-plot');
  plot.setAttribute('aria-valuemax', String(Math.round(total)));
}

// Space axis labels by the plot's rendered width so they never collide.
function buildStripAxis(run) {
  const total = run.elapsed;
  const width = $('#strip-plot').clientWidth || 800;
  const maxTicks = Math.max(2, Math.floor(width / 58));
  const step = [30, 60, 90, 120, 180, 240, 300].find((s) => total / s + 1 <= maxTicks) ?? 300;
  const ticks = [];
  for (let t = 0; t <= total; t += step) ticks.push(t);
  $('#strip-axis').innerHTML = ticks.map((t) => `<span style="left:${pct(t, total)}">${timeLabel(t)}</span>`).join('');
}

function renderStrip(run, time) {
  const p = pct(time, run.elapsed);
  $('#strip-playhead').style.left = p;
  $('#strip-veil').style.left = p;
  $('#strip-playhead-time').textContent = timeLabel(time);
  // Keep the time label inside the plot near either end.
  const fraction = clamp(time / run.elapsed, 0, 1);
  $('#strip-playhead-time').style.transform = `translateX(${fraction > 0.92 ? -100 : fraction < 0.06 ? 0 : -50}%)`;
  const plot = $('#strip-plot');
  plot.setAttribute('aria-valuenow', String(Math.round(time)));
  plot.setAttribute('aria-valuetext', `${timeLabel(time)} of ${timeLabel(run.elapsed)}, ${phaseAt(run, time).label}`);
}

function stripTimeFromEvent(event) {
  const rect = $('#strip-plot').getBoundingClientRect();
  const x = clamp(event.clientX - rect.left, 0, rect.width);
  return { x, width: rect.width, time: x / rect.width * currentRun().elapsed };
}

function showStripTooltip(event) {
  if (!state.data) return;
  const run = currentRun();
  const { x, width, time } = stripTimeFromEvent(event);
  const hover = $('#strip-hover');
  hover.hidden = false;
  hover.style.left = `${x}px`;
  const lanes = stripLanes(run).map((lane) => {
    const active = activeIntervals(run, lane.id, time);
    const status = active.some((iv) => iv.kind === 'api') ? 'generating' : active.some((iv) => iv.kind === 'tool') ? 'running a tool' : 'idle';
    return `<li><i style="background:${lane.mark}"></i><strong>${status}</strong><span>${escapeHTML(lane.label)}</span></li>`;
  }).join('');
  const action = actionAt(run, time);
  const tip = $('#strip-tooltip');
  tip.innerHTML = `<div class="tip-head"><strong class="mono">${timeLabel(time)}</strong><span>${escapeHTML(phaseAt(run, time).label)}</span></div><ul>${lanes}</ul><p>Latest step: ${escapeHTML(action.title)}</p><p class="tip-hint">Click or drag to move the replay here</p>`;
  tip.hidden = false;
  const tipWidth = tip.offsetWidth;
  tip.style.left = `${x + 14 + tipWidth > width ? Math.max(0, x - tipWidth - 14) : x + 14}px`;
}
function hideStripTooltip() { $('#strip-hover').hidden = true; $('#strip-tooltip').hidden = true; }

/* ---------- 01 · The race: three runs on one clock, drawn as metro lines ---------- */

const RACE = { time: 0, playing: false, last: null, speed: 40, max: 360, rows: [] };
const LIGHT = { team: ['var(--team)', 'var(--agent2)'], solo_checked: ['var(--checked)'], solo: ['var(--solo)'] };
const DOT = { team: 'team', solo_checked: 'checked', solo: 'solo' };
const botSVG = (color, extra = '') => `<svg class="bot ${extra}" viewBox="0 0 40 40" style="--c:${color}" aria-hidden="true"><rect class="bot-body" x="4" y="7" width="32" height="27" rx="9"/><g class="bot-eyes"><rect x="14" y="17" width="4" height="7" rx="2"/><rect x="22" y="17" width="4" height="7" rx="2"/></g><path class="bot-antenna" d="M20 7V3"/></svg>`;
const raceX = (t) => (clamp(t, 0, RACE.max) / RACE.max) * 1000;
const placeX = (t) => `calc(${(clamp(t, 0, RACE.max) / RACE.max).toFixed(4)} * (100% - var(--flag-room)))`;
const phaseOf = (run, id) => run.phases.find((p) => p.id === id);

// Build one row's geometry from recorded stage boundaries and submission times.
function raceRow(run) {
  const team = run.agents.length > 1;
  const setup = phaseOf(run, 'setup');
  const build = phaseOf(run, 'implementation');
  const merge = phaseOf(run, 'integration');
  const check = phaseOf(run, 'verification');
  const height = team ? 104 : 56;
  const mid = height / 2;
  const paths = [];
  const stops = [];
  const heads = [];
  const line = (d, cls, color) => {
    paths.push(`<path d="${d}" class="${cls}" style="--c:${color}"/>`);
    if (cls === 'rl-check') paths.push(`<path d="${d}" class="rl-core"/>`);
  };
  line(`M0 ${mid} L${raceX(setup.end)} ${mid}`, 'rl-setup', 'var(--ph-setup)');
  if (team && !merge) {
    // Coder + live tester: one branch is built; the tester checks it until the coder submits.
    const [a1, a2] = run.agents;
    const yTop = 26, yBot = height - 26;
    const s = raceX(setup.end), e = raceX(run.elapsed), bend = 18;
    const submit1 = run.activity.find((a) => a.agent === a1.id && a.kind === 'submit')?.time ?? run.elapsed;
    const stop2 = Math.min(run.testerStopped ?? submit1, run.elapsed);
    line(`M${s} ${mid} C${s + bend * .6} ${mid} ${s + bend * .4} ${yTop} ${s + bend} ${yTop} L${e - bend} ${yTop}`, 'rl-work', LIGHT.team[0]);
    line(`M${e - bend} ${yTop} C${e - bend * .4} ${yTop} ${e - bend * .6} ${mid} ${e} ${mid}`, 'rl-work', LIGHT.team[0]);
    line(`M${s} ${mid} C${s + bend * .6} ${mid} ${s + bend * .4} ${yBot} ${s + bend} ${yBot} L${Math.max(s + bend, raceX(stop2))} ${yBot}`, 'rl-check', LIGHT.team[1]);
    for (const msg of messagesOf(run)) paths.push(`<line x1="${raceX(msg.t)}" y1="${yTop + 7}" x2="${raceX(msg.t)}" y2="${yBot - 7}" class="rl-msg"/>`);
    const rounds = run.activity.filter((a) => a.agent === a2.id && /^Round \d/.test(a.title));
    const first = run.activity.find((a) => a.agent === a2.id && a.kind === 'check');
    if (first) stops.push({ t: first.time, y: yBot, label: 'checks', below: true });
    for (const r of rounds) stops.push({ t: r.time, y: yBot, label: '' });
    stops.push({ t: submit1, y: yTop, label: 'submit' });
    heads.push({ from: setup.end, to: run.elapsed, y: yTop, c: LIGHT.team[0] }, { from: setup.end, to: stop2, y: yBot, c: LIGHT.team[1] });
  } else if (team) {
    const [a1, a2] = run.agents;
    const yTop = 26, yBot = height - 26;
    const s = raceX(setup.end), m = raceX(build.end), bend = 18;
    const submit1 = run.activity.find((a) => a.agent === a1.id && a.kind === 'submit')?.time ?? build.end;
    const submit2 = run.activity.find((a) => a.agent === a2.id && a.kind === 'submit')?.time ?? build.end;
    line(`M${s} ${mid} C${s + bend * .6} ${mid} ${s + bend * .4} ${yTop} ${s + bend} ${yTop} L${Math.min(raceX(submit1), m - bend)} ${yTop}`, 'rl-work', LIGHT.team[0]);
    if (raceX(submit1) < m - bend) line(`M${raceX(submit1)} ${yTop} L${m - bend} ${yTop}`, 'rl-wait', LIGHT.team[0]);
    line(`M${m - bend} ${yTop} C${m - bend * .4} ${yTop} ${m - bend * .6} ${mid} ${m} ${mid}`, 'rl-work', LIGHT.team[0]);
    line(`M${s} ${mid} C${s + bend * .6} ${mid} ${s + bend * .4} ${yBot} ${s + bend} ${yBot} L${Math.min(raceX(submit2), m - bend)} ${yBot}`, 'rl-work', LIGHT.team[1]);
    if (raceX(submit2) < m - bend) line(`M${raceX(submit2)} ${yBot} L${m - bend} ${yBot}`, 'rl-wait', LIGHT.team[1]);
    line(`M${m - bend} ${yBot} C${m - bend * .4} ${yBot} ${m - bend * .6} ${mid} ${m} ${mid}`, 'rl-work', LIGHT.team[1]);
    for (const msg of messagesOf(run)) paths.push(`<line x1="${raceX(msg.t)}" y1="${yTop + 7}" x2="${raceX(msg.t)}" y2="${yBot - 7}" class="rl-msg"/>`);
    line(`M${m} ${mid} L${raceX(merge.end)} ${mid}`, 'rl-work', LIGHT.team[0]);
    line(`M${raceX(check.start)} ${mid} L${raceX(run.elapsed)} ${mid}`, 'rl-check', LIGHT.team[0]);
    stops.push({ t: build.end, y: mid, label: 'merge', below: true }, { t: check.start, y: mid, label: 'checks' }, { t: submit1, y: yTop, label: '' });
    heads.push({ from: setup.end, to: submit1, y: yTop, c: LIGHT.team[0] }, { from: setup.end, to: build.end, y: yBot, c: LIGHT.team[1] }, { from: build.end, to: run.elapsed, y: mid, c: LIGHT.team[0] });
  } else {
    const color = LIGHT[run.id][0];
    line(`M${raceX(setup.end)} ${mid} L${raceX(build.end)} ${mid}`, 'rl-work', color);
    if (check) { line(`M${raceX(check.start)} ${mid} L${raceX(run.elapsed)} ${mid}`, 'rl-check', color); stops.push({ t: check.start, y: mid, label: 'checks' }); }
    heads.push({ from: setup.end, to: run.elapsed, y: mid, c: color });
  }
  heads.unshift({ from: 0, to: setup.end, y: mid, c: 'var(--ph-setup)' });
  return { run, height, mid, paths, stops, heads };
}

function buildRace() {
  RACE.max = Math.ceil(Math.max(...state.data.runs.map((r) => r.elapsed)) / 60) * 60;
  RACE.rows = state.data.runs.map(raceRow);
  const ticks = [];
  for (let t = 0; t <= RACE.max; t += 60) ticks.push(t);
  $('#race-chart').style.setProperty('--ticks', String(RACE.max / 60));
  $('#race-ticks').innerHTML = ticks.map((t) => `<span style="left:${placeX(t)}">${t / 60}m</span>`).join('');
  $('#race-rows').innerHTML = RACE.rows.map(({ run, height, mid, paths, stops, heads }) => {
    const bots = run.agents.map((agent, i) => botSVG(LIGHT[run.id][i], 'blink')).join('');
    const flag = `<span class="race-flag ${run.passed ? 'pass' : 'fail'}" data-t="${run.elapsed}" style="left:${placeX(run.elapsed)};top:${mid}px"><b aria-hidden="true">${run.passed ? '✓' : '✕'}</b>${shortTime(run.elapsed)}<small>${run.testsPassed}/${run.testsTotal}</small></span>`;
    return `<div class="race-row" style="--h:${height}px">
      <div class="race-name"><span class="race-bots">${bots}</span><span><strong>${escapeHTML(run.label)}</strong><small>${run.agents.length === 1 ? '1 agent' : `${run.agents.length} agents`}</small></span></div>
      <div class="race-track" role="img" aria-label="${escapeHTML(run.label)}: ${shortTime(run.elapsed)} to frozen source, ${run.testsPassed} of ${run.testsTotal} tests passed">
        <svg class="race-svg" viewBox="0 0 1000 ${height}" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>
        ${stops.map((s) => `<span class="race-stop${s.label ? '' : ' minor'}${s.below ? ' below' : ''}" data-t="${s.t}" style="left:${placeX(s.t)};top:${s.y}px">${s.label ? `<em>${s.label}</em>` : ''}</span>`).join('')}
        ${heads.map((h, i) => `<span class="race-head" data-head="${i}" style="top:${h.y}px;--c:${h.c}"></span>`).join('')}
        ${flag}
      </div>
    </div>`;
  }).join('');
  // Reduced motion: show the finished race instead of animating it.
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
      const live = t > h.from && t < h.to && t < row.run.elapsed;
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
  RACE.time = 0; RACE.last = null; RACE.playing = true; renderRace();
  requestAnimationFrame(raceFrame);
}

/* ---------- 02 · What finished: test grids, time and cost ---------- */

function buildResults() {
  const runs = state.data.runs;
  const maxTime = Math.max(...runs.map((r) => r.elapsed));
  const maxCost = Math.max(...runs.map((r) => r.cost));
  const features = state.data.task.features;
  $('#result-cards').innerHTML = runs.map((run) => {
    let index = 0;
    const groups = run.featureResults.map((fr, fi) => {
      const feature = features.find((f) => f.id === fr.id);
      const color = run.agents.length > 1 && run.roles !== 'coder-tester' ? LIGHT.team[fi] ?? LIGHT.team[0] : LIGHT[run.id][0];
      const total = fr.testsPassed + fr.testsFailed;
      const cells = Array.from({ length: total }, (_, k) => `<i class="tg-cell${k >= fr.testsPassed ? ' fail' : ''}" style="--i:${index++}"></i>`).join('');
      return `<div class="tg-group" style="--c:${color}"><span class="tg-label">${escapeHTML(featureName(feature))}<b>${fr.testsPassed}/${total}</b></span><div class="tg-cells">${cells}</div></div>`;
    }).join('');
    const summary = run.featureResults.map((fr) => `${featureName(features.find((f) => f.id === fr.id))} ${fr.testsPassed} of ${fr.testsPassed + fr.testsFailed}`).join(', ');
    return `<article class="result-card${run.passed ? '' : ' is-fail'}" style="--c:${LIGHT[run.id][0]}">
      <header><span class="card-bots">${run.agents.map((a, i) => botSVG(LIGHT[run.id][i], 'blink')).join('')}</span><div><h3>${escapeHTML(run.label)}</h3><small>${run.calls} model requests</small></div><span class="verdict ${run.passed ? 'pass' : 'fail'}">${run.passed ? '✓ Passed' : '✕ 1 miss'}</span></header>
      <div class="test-grid" role="img" aria-label="${run.testsPassed} of ${run.testsTotal} tests passed: ${summary}">${groups}</div>
      <dl class="card-stats">
        <div><dt>Time</dt><dd class="mono">${shortTime(run.elapsed)}</dd><span class="mini-bar"><i style="width:${pct(run.elapsed, maxTime)}"></i></span></div>
        <div><dt>API cost</dt><dd class="mono">$${run.cost.toFixed(3)}</dd><span class="mini-bar"><i style="width:${pct(run.cost, maxCost)}"></i></span></div>
      </dl>
    </article>`;
  }).join('');
  const run = runs[0];
  $('#hero-time').innerHTML = `<strong><span data-count="${Math.round(run.elapsed)}">${Math.round(run.elapsed)}</span> s</strong><span>from start to<br>submitted code.</span>`;
  $('#hero-cost').innerHTML = `<strong><span data-count="${Math.round(run.cost * 100)}">${Math.round(run.cost * 100)}</span>¢</strong><span>API cost for<br>${run.calls} model requests.</span>`;
  $('#hero-tests').innerHTML = `<strong><span data-count="${run.testsPassed}">${run.testsPassed}</span>/${run.testsTotal}</strong><span>official tests<br>passed after submission.</span>`;
  $('#results-body').innerHTML = runs.map((run) => `<tr><th scope="row">${escapeHTML(run.label)}</th><td>${run.testsPassed}/${run.testsTotal}</td>${run.featureResults.map((fr) => `<td>${fr.testsPassed}/${fr.testsPassed + fr.testsFailed}</td>`).join('')}<td>${shortTime(run.elapsed)}</td><td>$${run.cost.toFixed(4)}</td></tr>`).join('');
}

/* ---------- 02 · Four methods, ten tasks: the results plot ---------- */

async function buildPlot() {
  try {
    const response = await fetch('./data/plot.json');
    if (!response.ok) throw new Error('plot data unavailable');
    const data = await response.json();
    const range = (values) => { const lo = Math.round(Math.min(...values)), hi = Math.round(Math.max(...values)); return lo === hi ? `${lo} s` : `${lo}–${hi} s`; };
    $('#plot-summary').innerHTML = data.methods.map((method) => {
      const pts = data.points.filter((p) => p.method === method);
      const passes = pts.reduce((sum, p) => sum + p.passes, 0), tasks = pts.reduce((sum, p) => sum + p.tasks, 0);
      return `<li><strong>${escapeHTML(method)}</strong><span class="mono">${passes}/${tasks}</span><small>joint passes over ${pts.length} rounds · ${range(pts.map((p) => p.seconds))} per task</small></li>`;
    }).join('');
    $('#plot-body').innerHTML = data.points.map((p) => `<tr><th scope="row">${escapeHTML(p.method)}</th><td>${p.round}</td><td>${p.passes}/${p.tasks}</td><td>${p.seconds.toFixed(1)} s</td></tr>`).join('');
  } catch {
    $('#plot-summary').innerHTML = '<li>The per-round numbers could not load. The plot above shows the same data.</li>';
  }
}

/* ---------- Earlier ten-task scoreboards (not shown; kept for restoring) ---------- */

async function loadScoreboards() {
  try {
    const response = await fetch('./data/comparison.json');
    if (!response.ok) throw new Error('comparison unavailable');
    const data = await response.json();
    const find = (c, id) => c.runs.find((r) => r.id === id);
    const shortName = (c) => c.repository.replace(/^Hugging Face\s+/i, '');
    const boards = [{ base: 'solo_checked', label: 'vs. solo + checks' }, { base: 'solo', label: 'vs. ordinary solo' }];
    $('#scoreboards').innerHTML = boards.map((board) => {
      let wins = 0, eligible = 0;
      const tiles = data.cases.map((c, i) => {
        const team = find(c, 'team'), base = find(c, board.base);
        const ok = [team, base].every((r) => r.passed === true && r.validTiming && r.elapsed !== null);
        const delta = ok ? team.elapsed - base.elapsed : null;
        const kind = ok ? (delta < 0 ? 'win' : 'loss') : 'none';
        if (ok) { eligible += 1; if (delta < 0) wins += 1; }
        const text = ok ? `${delta < 0 ? '−' : '+'}${Math.round(Math.abs(delta))} s` : '—';
        const label = `${c.repository} #${c.number}: ${ok ? `team ${Math.round(Math.abs(delta))} s ${delta < 0 ? 'faster' : 'slower'}` : 'not comparable (a run failed or was interrupted)'}`;
        return `<a class="tile ${kind}${c.repository === state.data.task.repository && c.number === state.data.task.number ? ' is-here' : ''}" style="--i:${i}" href="./cases.html?case=${encodeURIComponent(c.id)}" aria-label="${escapeHTML(label)}" title="${escapeHTML(label)}"><span class="tile-delta mono">${text}</span><span class="tile-name">${escapeHTML(shortName(c))}</span></a>`;
      }).join('');
      return `<div class="scoreboard"><div class="sb-head"><strong><span>${wins}</span>/${eligible}</strong><span>team faster<br>${board.label}</span></div><div class="tiles">${tiles}</div></div>`;
    }).join('');
  } catch {
    $('#scoreboards').innerHTML = '<p class="loading-copy">The ten-task comparison could not load. <a href="./cases.html">Open it directly.</a></p>';
  }
}

/* ---------- Scroll reveals and count-ups ---------- */

function countUp(el) {
  const target = Number(el.dataset.count);
  if (reducedMotion.matches || !target) { el.textContent = String(target); return; }
  const start = performance.now();
  const tick = (now) => {
    const k = clamp((now - start) / 900, 0, 1);
    el.textContent = String(Math.round(target * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(tick);
  };
  el.textContent = '0';
  requestAnimationFrame(tick);
}

function setupReveal() {
  const sections = $$('[data-reveal]');
  const reveal = (el) => {
    if (el.classList.contains('is-in')) return;
    el.classList.add('is-in');
    $$('[data-count]', el).forEach(countUp);
    if (el.id === 'race') startRace();
  };
  if (!('IntersectionObserver' in window)) { sections.forEach(reveal); return; }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) { reveal(entry.target); observer.unobserve(entry.target); }
  }, { threshold: 0.22 });
  sections.forEach((el) => observer.observe(el));
}

$('#race-replay')?.addEventListener('click', () => { if (state.data) startRace(); });

/* ---------- Main loop ---------- */

function selectRun(runId, { keepTime = true, announce = false, focus = false } = {}) {
  if (!state.data.runs.some((run) => run.id === runId)) return;
  state.runId = runId;
  state.lastAction = '';
  const run = currentRun();
  state.time = keepTime ? Math.min(state.time, run.elapsed) : 0;
  state.lastMessage = messagesOf(run).filter((m) => isSent(m, state.time)).length - 1;
  if (state.time >= run.elapsed) setPlaying(false);
  $$('.run-tabs button').forEach((button) => {
    const selected = button.dataset.run === runId;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && focus) button.focus();
  });
  $('#workspace').setAttribute('aria-labelledby', `tab-${runId}`);
  $('#workspace').dataset.run = runId;
  $('#total-time').textContent = timeLabel(run.elapsed);
  buildStage(run);
  buildStrip(run);
  setupThread(run);
  setPlaying(state.playing);
  render();
  if (announce) $('#announcer').textContent = `${run.label} selected. ${run.agents.length} ${run.agents.length === 1 ? 'agent' : 'agents'}. ${shortTime(run.elapsed)} recorded workflow.`;
}

function render() {
  const run = currentRun();
  const time = clamp(state.time, 0, run.elapsed);
  const finished = time >= run.elapsed - 1e-6;
  const phase = phaseAt(run, time);
  const action = actionAt(run, time);
  $('#current-time').textContent = timeLabel(time);
  $('#phase-caption').textContent = finished ? 'Submitted · official result revealed' : phase.label;
  renderRail(run, time, finished);
  renderAgents(run, time, phase, finished);
  renderLinks(run, time, phase, finished);
  renderFiles(run, time, phase, finished);
  renderCodebase(run, time, phase, finished);
  const actionKey = `${run.id}/${run.activity.indexOf(action)}/${finished}`;
  if (actionKey !== state.lastAction) { renderInspector(run, action, time); state.lastAction = actionKey; }
  renderStrip(run, time);
  renderThread(time);
}

/* ---------- Messages tab: every message the agents sent, synced to the clock ---------- */

let thread = null;
let inspectorTab = 'now';
let preferredTab = 'now'; // the reader's choice, restored when a run with messages returns
let badgeCount = -1;

function setInspectorTab(tab, { focus = false, chosen = false } = {}) {
  if (chosen) preferredTab = tab;
  if (tab === 'messages' && !thread) tab = 'now';
  inspectorTab = tab;
  [['itab-now', 'now'], ['itab-messages', 'messages']].forEach(([id, name]) => {
    const button = $(`#${id}`);
    const selected = name === tab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && focus) button.focus();
  });
  $('#ipanel-now').hidden = tab !== 'now';
  $('#ipanel-messages').hidden = tab !== 'messages';
  $('#step-position').hidden = tab !== 'now';
  $('.player-body').classList.toggle('show-messages', tab === 'messages');
  if (tab === 'messages') thread.refresh();
}

function setupThread(run) {
  thread = null;
  badgeCount = -1;
  $('#message-thread').innerHTML = '';
  $('#itab-messages').hidden = !run.messages;
  if (!run.messages) { setInspectorTab('now'); return; }
  const agents = Object.fromEntries(run.agents.map((agent, index) => [agent.id, { label: agent.label, color: RUNS[run.id].stage[index], side: index === 0 ? 'left' : 'right' }]));
  thread = mountThread($('#message-thread'), { messages: run.messages, agents, theme: 'dark', reducedMotion: reducedMotion.matches, onSeek: (t) => seek(t, true) });
  $('.channel-count')?.addEventListener('click', () => setInspectorTab('messages', { chosen: true }));
  setInspectorTab(preferredTab);
}

function renderThread(time) {
  if (!thread) return;
  thread.update(time);
  const sent = thread.sentAt(time);
  if (sent === badgeCount) return;
  const badge = $('#msg-badge');
  badge.textContent = String(sent);
  if (badgeCount >= 0 && sent > badgeCount && state.playing && inspectorTab !== 'messages' && !reducedMotion.matches) { badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump'); }
  badgeCount = sent;
}

$$('.inspector-tabs [role="tab"]').forEach((tab) => {
  tab.addEventListener('click', () => setInspectorTab(tab.id === 'itab-messages' ? 'messages' : 'now', { chosen: true }));
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || $('#itab-messages').hidden) return;
    event.preventDefault();
    setInspectorTab(event.key === 'Home' ? 'now' : event.key === 'End' ? 'messages' : inspectorTab === 'now' ? 'messages' : 'now', { focus: true, chosen: true });
  });
});
$('.player-body').addEventListener('transitionend', (event) => { if (event.propertyName === 'grid-template-columns' && inspectorTab === 'messages') thread?.refresh(); });

function seek(time, announce = false) {
  setPlaying(false);
  const run = currentRun();
  // Pointer and range positions can round a fractional end just below it.
  state.time = Math.abs(run.elapsed - time) < 0.25 ? run.elapsed : clamp(time, 0, run.elapsed);
  state.lastMessage = messagesOf(run).filter((m) => isSent(m, state.time)).length - 1;
  state.lastAction = '';
  render();
  $('#play-label').textContent = state.time >= run.elapsed ? 'Play again' : 'Play replay';
  if (announce) { const action = actionAt(run, state.time); $('#announcer').textContent = `${timeLabel(state.time)}. ${action.title}. ${action.detail}`; }
}

function step(direction) {
  const events = currentRun().activity;
  const candidate = direction > 0 ? events.find((item) => item.time > state.time + 0.001) : [...events].reverse().find((item) => item.time < state.time - 0.001);
  if (candidate) seek(candidate.time, true);
}

function animate(frameTime) {
  if (state.data && state.playing) {
    if (state.lastFrame !== null) {
      // Ignore long background-tab gaps; playback time is an inspection tool.
      const delta = Math.min((frameTime - state.lastFrame) / 1000, 0.1);
      const run = currentRun();
      state.time = Math.min(run.elapsed, state.time + delta * state.speed);
      render();
      if (state.time >= run.elapsed) { setPlaying(false); $('#announcer').textContent = `${run.label} replay complete. Official result: ${run.testsPassed} of ${run.testsTotal} tests passed.`; }
    }
    state.lastFrame = frameTime;
  }
  requestAnimationFrame(animate);
}

$('#play').addEventListener('click', () => {
  if (state.time >= currentRun().elapsed) { state.time = 0; state.lastMessage = -1; state.lastAction = ''; render(); }
  setPlaying(!state.playing);
});
$('#previous').addEventListener('click', () => step(-1));
$('#next').addEventListener('click', () => step(1));
$('#restart').addEventListener('click', () => seek(0, true));
$('#speed').addEventListener('change', (event) => { state.speed = Number(event.target.value); });
$$('[data-run]').forEach((button) => {
  button.addEventListener('click', () => { if (state.data) selectRun(button.dataset.run, { announce: true }); });
  button.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !state.data) return;
    event.preventDefault();
    const tabs = $$('[data-run]');
    const index = tabs.indexOf(button);
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    selectRun(tabs[nextIndex].dataset.run, { focus: true, announce: true });
  });
});

let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.data) buildStripAxis(currentRun()); }, 120); });

const plot = $('#strip-plot');
plot.addEventListener('pointermove', (event) => {
  showStripTooltip(event);
  if (state.dragging) seek(stripTimeFromEvent(event).time);
});
plot.addEventListener('pointerleave', () => { if (!state.dragging) hideStripTooltip(); });
plot.addEventListener('pointerdown', (event) => {
  if (!state.data || event.button !== 0) return;
  state.dragging = true;
  plot.setPointerCapture(event.pointerId);
  seek(stripTimeFromEvent(event).time);
});
const endDrag = (event) => { if (!state.dragging) return; state.dragging = false; if (plot.hasPointerCapture(event.pointerId)) plot.releasePointerCapture(event.pointerId); };
plot.addEventListener('pointerup', endDrag);
plot.addEventListener('pointercancel', endDrag);
plot.addEventListener('keydown', (event) => {
  if (!state.data) return;
  const run = currentRun();
  const big = event.shiftKey ? 30 : 5;
  const moves = { ArrowRight: big, ArrowUp: big, ArrowLeft: -big, ArrowDown: -big, PageUp: 30, PageDown: -30 };
  if (event.key in moves) seek(state.time + moves[event.key]);
  else if (event.key === 'Home') seek(0);
  else if (event.key === 'End') seek(run.elapsed);
  else return;
  event.preventDefault();
  event.stopPropagation();
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || !state.data || $('#evidence-dialog').open || ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(document.activeElement?.tagName)) return;
  if (event.code === 'Space') { event.preventDefault(); $('#play').click(); }
  if (document.activeElement === plot) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
});

const dialog = $('#evidence-dialog');
let resumeAfterDialog = false;
function openEvidence() { resumeAfterDialog = state.playing; if (state.data) setPlaying(false); dialog.showModal(); }
$('#evidence-open')?.addEventListener('click', openEvidence);
$('#method-open').addEventListener('click', openEvidence);
$('#evidence-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); } });
dialog.addEventListener('close', () => { if (state.data && resumeAfterDialog && state.time < currentRun().elapsed) setPlaying(true); });

async function loadReplay() {
  try {
    const response = await fetch('./data/replay.json');
    if (!response.ok) throw new Error(`Replay data returned HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.runs) || !data.runs.some((run) => run.id === 'team')) throw new Error('The replay is incomplete.');
    state.data = data;
    state.maxTime = Math.ceil(Math.max(...data.runs.map((run) => run.elapsed)) / 60) * 60;
    const sourceFiles = [...new Set(data.task.features.flatMap((feature) => feature.files))];
    TILES = sourceFiles.map((path) => {
      const parts = path.split('/');
      return { id: path, dir: `${parts.slice(1, -1).join('/')}/`, name: parts.at(-1), features: data.task.features.filter((f) => f.files.includes(path)).map((f) => f.short) };
    });
    TILES.push({ id: 'tests', dir: 'tests/', name: 'public tests', features: [] });
    $('#source-records').innerHTML = data.runs.map((run) => `<p><strong>${escapeHTML(run.label)} · ${run.calls} API requests</strong><br>${escapeHTML(run.source.trial)}<br>Official grading: ${Math.round(run.gradingSeconds)} s, outside the replay clock.</p>`).join('');
    if ($('#result-cards')) buildResults();
    setupReveal();
    selectRun('team', { keepTime: false });
    $('#workspace').setAttribute('aria-busy', 'false');
    ['play', 'previous', 'next', 'restart'].forEach((id) => { $(`#${id}`).disabled = false; });
    // Start once; reduced-motion visitors opt in using the playback controls.
    setPlaying(!reducedMotion.matches);
    requestAnimationFrame(animate);
  } catch (error) {
    $('#workspace').setAttribute('aria-busy', 'false');
    $('#codebase-title').textContent = 'Recording unavailable';
    $('#step-title').textContent = 'The recording could not load';
    $('#step-detail').textContent = 'Refresh this page to try again. The results below remain a summary of the saved experiment.';
    $('#console-lines').innerHTML = `<p class="load-error">${escapeHTML(error.message)}</p>`;
  }
}

loadReplay();
