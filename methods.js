const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
import { mountAnimation, actionOf, BLOCKS, BLOCK_ICON, iconSVG } from './anim.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Diagram geometry (px). Every column in one diagram shares the same body height,
// so connector curves can be computed without measuring the DOM.
const BOX = 80;
const GAP = 10;
const CONN = 28;
const STATUS = {
  canonical: { label: 'Reference method', icon: '★' },
  completed: { label: 'Completed', icon: '✓' },
  pilot: { label: 'Pilot', icon: '◐' },
  stopped: { label: 'Stopped', icon: '■' },
  defective: { label: 'Defective run', icon: '!' },
  previewed: { label: 'Preview only', icon: '○' },
  'not-run': { label: 'Not run', icon: '○' },
};

let DATA = null;

const centers = (n, height) => {
  const total = n * BOX + (n - 1) * GAP;
  const start = (height - total) / 2;
  return Array.from({ length: n }, (_, i) => start + i * (BOX + GAP) + BOX / 2);
};

// Fork (1→n), join (n→1), straight (n→n) or proportional mapping between columns.
function connector(n, m, height) {
  const from = centers(n, height);
  const to = centers(m, height);
  const pairs = [];
  if (n === m) from.forEach((_, i) => pairs.push([i, i]));
  else if (n === 1) to.forEach((_, j) => pairs.push([0, j]));
  else if (m === 1) from.forEach((_, i) => pairs.push([i, 0]));
  else {
    const seen = new Set();
    from.forEach((_, i) => { const j = Math.round(i * (m - 1) / (n - 1)); pairs.push([i, j]); seen.add(j); });
    to.forEach((_, j) => { if (!seen.has(j)) pairs.push([Math.round(j * (n - 1) / (m - 1)), j]); });
  }
  const end = CONN - 7;
  const paths = pairs.map(([i, j]) => {
    const y0 = from[i], y1 = to[j];
    return `<path class="wf-line" d="M1 ${y0.toFixed(1)} C${CONN / 2} ${y0.toFixed(1)} ${CONN / 2} ${y1.toFixed(1)} ${end} ${y1.toFixed(1)}" pathLength="1"/><path class="wf-arrow" d="M${end - 1} ${(y1 - 4).toFixed(1)} L${CONN - 1} ${y1.toFixed(1)} L${end - 1} ${(y1 + 4).toFixed(1)}z"/>`;
  }).join('');
  return `<svg class="wf-conn" width="${CONN}" height="${height}" viewBox="0 0 ${CONN} ${height}" aria-hidden="true">${paths}</svg>`;
}

function actorOf(id) { return DATA.actors[id] ?? { label: id, short: id, kind: 'system', color: 'var(--ph-integration)' }; }

function box(lane) {
  const actor = actorOf(lane.actor);
  const icon = actor.kind === 'system' ? '⚙' : actor.kind === 'grader' ? '✓' : '';
  return `<div class="wf-box k-${actor.kind}" style="--c:${actor.color}"><span class="wf-actor">${icon ? `<b aria-hidden="true">${icon}</b>` : '<i aria-hidden="true"></i>'}${escapeHTML(lane.who ?? actor.short)}</span><span class="wf-text">${escapeHTML(lane.text)}</span></div>`;
}

function diagram(method) {
  const stages = method.workflow;
  const maxLanes = Math.max(...stages.map((s) => s.lanes.length));
  const height = maxLanes * BOX + (maxLanes - 1) * GAP;
  const parts = [];
  stages.forEach((stage, index) => {
    if (index > 0) parts.push(`<div class="wf-gap">${connector(stages[index - 1].lanes.length, stage.lanes.length, height)}</div>`);
    const msg = stage.msg ? `<span class="wf-msg" title="${escapeHTML(stage.msg)}">⇅ ${escapeHTML(stage.msgShort ?? 'messages')}</span>` : '';
    parts.push(`<div class="wf-stage${stage.optional ? ' is-optional' : ''}" style="--i:${index}">
      <div class="wf-head"><span class="wf-num">${index + 1}</span>${iconSVG(BLOCK_ICON[actionOf(stage, actorOf)] ?? 'puzzle', 14)}<span class="wf-title">${escapeHTML(stage.title)}</span></div>
      <div class="wf-body" style="height:${height}px">${stage.lanes.map(box).join('')}${msg}</div>
      ${stage.loop ? `<span class="wf-loop" title="Repeats">↻ ${escapeHTML(stage.loop)}</span>` : ''}
    </div>`);
  });
  const steps = stages.map((s, i) => `${i + 1}. ${s.title}: ${s.lanes.map((l) => `${l.who ?? actorOf(l.actor).label} ${l.text}`).join('; ')}${s.msg ? ` (${s.msg})` : ''}${s.loop ? ` (repeats ${s.loop})` : ''}`).join(' ');
  return `<div class="wf-scroll" tabindex="0" role="img" aria-label="Workflow of ${escapeHTML(method.name)}. ${escapeHTML(steps)}"><div class="wf" style="--n:${stages.length}">${parts.join('')}</div></div>`;
}

function inputBadge(level) {
  const info = DATA.inputs?.[level] ?? { label: level };
  return `<span class="inputs-badge in-${escapeHTML(level)}"><i aria-hidden="true"></i>${escapeHTML(info.label)}</span>`;
}

function card(method) {
  const family = DATA.families.find((f) => f.id === method.family);
  const status = STATUS[method.status] ?? STATUS.completed;
  return `<article class="method-card" id="m-${escapeHTML(method.id)}" data-family="${escapeHTML(method.family)}" data-reveal-card>
    <header class="mc-head">
      <div class="mc-main">
        <div class="mc-tags"><span class="fam-tag">${escapeHTML(family?.short ?? method.family)}</span><span class="status s-${escapeHTML(method.status)}"><b aria-hidden="true">${status.icon}</b>${escapeHTML(method.statusText ?? status.label)}</span></div>
        <h3>${escapeHTML(method.name)}</h3>
        <p class="mc-desc">${escapeHTML(method.description)}</p>
      </div>
      <dl class="mc-meta">
        <div><dt>Agents</dt><dd>${escapeHTML(method.agents)}</dd></div>
        <div><dt>Result</dt><dd>${escapeHTML(method.result)}</dd></div>
        ${method.inputs ? `<div><dt>Inputs</dt><dd>${inputBadge(method.inputs.level)} ${escapeHTML(method.inputs.text)}</dd></div>` : ''}
        <div><dt>Where</dt><dd><code>${escapeHTML(method.source)}</code></dd></div>
      </dl>
    </header>
    <div class="anim-mount"></div>
    ${diagram(method)}
    ${method.note ? `<p class="mc-note">${escapeHTML(method.note)}</p>` : ''}
  </article>`;
}

function buildMap() {
  $('#method-map').innerHTML = DATA.families.map((family) => {
    const members = DATA.methods.filter((m) => m.family === family.id);
    if (!members.length) return '';
    return `<div class="map-row">
      <div class="map-label"><strong>${escapeHTML(family.label)}</strong><span class="branch-chip">${escapeHTML(family.branch)}</span></div>
      <div class="map-track">${members.map((m, i) => `<a class="map-node st-${escapeHTML(m.status)}" href="#m-${escapeHTML(m.id)}" data-jump="${escapeHTML(m.id)}" style="--i:${i}" title="${escapeHTML(m.name)}: ${escapeHTML(m.description)}"><span>${escapeHTML(m.short ?? m.name)}</span></a>`).join('<i class="map-link" aria-hidden="true"></i>')}</div>
    </div>`;
  }).join('');
  $$('[data-jump]').forEach((node) => node.addEventListener('click', (event) => {
    event.preventDefault();
    const id = node.dataset.jump;
    const target = document.getElementById(`m-${id}`);
    target.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
    target.classList.remove('is-flash');
    void target.offsetWidth;
    target.classList.add('is-flash');
    history.replaceState(null, '', `#m-${id}`);
  }));
}

function buildActorKey() {
  const used = new Set(DATA.methods.flatMap((m) => m.workflow.flatMap((s) => s.lanes.map((l) => l.actor))));
  $('#actor-key').innerHTML = Object.entries(DATA.actors).filter(([id]) => used.has(id)).map(([, a]) => `<li class="k-${a.kind}" style="--c:${a.color}">${a.kind === 'system' ? '<b aria-hidden="true">⚙</b>' : a.kind === 'grader' ? '<b aria-hidden="true">✓</b>' : '<i aria-hidden="true"></i>'}${escapeHTML(a.label)}</li>`).join('');
}

// Only the input labels that some shown method carries.
function buildInputsKey() {
  const used = new Set(DATA.methods.map((m) => m.inputs?.level).filter(Boolean));
  $('#inputs-key').innerHTML = Object.entries(DATA.inputs ?? {}).filter(([level]) => used.has(level)).map(([level, info]) => `<li>${inputBadge(level)}<span>${escapeHTML(info.hint)}</span></li>`).join('');
  $('.inputs-panel').hidden = !$('#inputs-key').innerHTML;
}

const players = new Map();

function mountAnimations() {
  DATA.methods.forEach((method, index) => {
    const cardEl = document.getElementById(`m-${method.id}`);
    const stagesEls = $$('.wf-stage', cardEl);
    const scroller = $('.wf-scroll', cardEl);
    const onStage = (i) => {
      stagesEls.forEach((el, k) => { el.classList.toggle('is-current', k === i); el.classList.toggle('is-past', i >= 0 ? k < i : i === -2); });
      const current = stagesEls[i];
      if (current && scroller.scrollWidth > scroller.clientWidth) scroller.scrollTo({ left: Math.max(0, current.offsetLeft - 60), behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    };
    const player = mountAnimation($('.anim-mount', cardEl), method, { actorOf, onStage, uid: index, reducedMotion: reducedMotion.matches });
    players.set(cardEl, player);
    // Clicking a diagram column jumps the animation to that step.
    stagesEls.forEach((el, k) => { el.title = `Show step ${k + 1} in the animation`; el.addEventListener('click', () => player.goTo(k)); });
  });
}

// Only the blocks the shown animations use.
function buildBlockKey() {
  const used = new Set();
  DATA.methods.forEach((m) => m.workflow.forEach((stage) => {
    const action = actionOf(stage, actorOf);
    (action === 'merge-grade' ? ['merge', 'grade'] : [action]).forEach((a) => used.add(a));
    if (stage.msg) used.add('message');
  }));
  const order = ['plan', 'work', 'message', 'handoff', 'merge', 'check', 'repair', 'checkfix', 'submit', 'grade', 'notify', 'monitor', 'reassign', 'reuse'].filter((k) => used.has(k));
  $('#block-key').innerHTML = order.map((k) => `<li title="${escapeHTML(BLOCKS[k].hint)}">${iconSVG(BLOCK_ICON[k], 16)}<span><strong>${escapeHTML(BLOCKS[k].label)}</strong>${escapeHTML(BLOCKS[k].hint)}</span></li>`).join('');
}

function setupReveal() {
  const cards = $$('[data-reveal-card]');
  if (reducedMotion.matches || !('IntersectionObserver' in window)) { cards.forEach((c) => c.classList.add('is-in')); return; }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target); }
  }, { threshold: 0.12 });
  cards.forEach((c) => observer.observe(c));
  // Play each animation once, the first time most of its card is on screen,
  // unless the reader has already started or stepped through it.
  const autoplay = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.target.hidden) continue;
      const player = players.get(entry.target);
      if (player && !player.isStarted()) player.play();
      autoplay.unobserve(entry.target);
    }
  }, { threshold: 0.55 });
  cards.forEach((c) => autoplay.observe(c));
}

async function init() {
  try {
    const response = await fetch('./data/methods.json');
    if (!response.ok) throw new Error(`Methods returned HTTP ${response.status}`);
    DATA = await response.json();
    $('#method-eyebrow').textContent = `ON THE RESULTS PLOT · ${DATA.methods.length} METHODS`;
    buildMap();
    buildActorKey();
    buildInputsKey();
    $('#method-list').innerHTML = DATA.methods.map(card).join('');
    mountAnimations();
    buildBlockKey();
    setupReveal();
    if (location.hash.startsWith('#m-')) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    $('#method-list').innerHTML = `<p class="loading-copy">${escapeHTML(error.message)}. Reload the page to try again.</p>`;
  }
}

init();
