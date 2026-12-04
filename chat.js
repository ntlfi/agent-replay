// Conversation thread: every message two agents sent each other, synced to a
// replay clock. Used by the main replay (dark) and the ten-task player (light).
// Message text is shown verbatim; only `inline code` and ``` fences are styled.

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clock = (s) => { const n = Math.max(0, Math.round(s)); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };

export function formatMessage(text) {
  const parts = String(text ?? '').split('```');
  if (parts.length % 2 === 0) parts.splice(-2, 2, `${parts.at(-2)}\`\`\`${parts.at(-1)}`); // unbalanced fence
  return parts.map((part, i) => {
    if (i % 2) return `<pre><code>${esc(part.replace(/^[\w#+.-]*\n/, '').replace(/\n+$/, ''))}</code></pre>`;
    let body = part;
    if (i > 0) body = body.replace(/^\n/, '');
    if (i < parts.length - 1) body = body.replace(/\n$/, '');
    return esc(body).replace(/`([^`\n]+)`/g, '<code>$1</code>');
  }).join('');
}

// A message counts as sent from 0.25 s before its recorded time: the export aligns tool
// intervals to that tolerance, and a send can start a few ms after the step that issued it.
export const SENT_TOLERANCE = 0.25;
export const isSent = (m, time) => m.t <= time + SENT_TOLERANCE;
const isLong = (text) => text.length > 260 || text.split('\n').length > 6 || text.includes('```');
const waited = (s) => `${s < 1 ? s.toFixed(1) : Math.round(s)} s`;

/**
 * @param root     element to render into
 * @param messages [{ t, from, to, text, wait? }] sorted by t (seconds on the replay clock)
 * @param agents   { [id]: { label, color, side: 'left' | 'right' } }
 * @param onSeek   called with a message's time when its timestamp is selected
 * @param mode     'sofar' (only messages sent by the current time) or 'all' (full history, unsent dimmed)
 */
export function mountThread(root, { messages, agents, onSeek, theme = 'light', reducedMotion = false, emptyText, mode = 'sofar' }) {
  const n = messages.length;
  const state = { time: 0, sent: -1, mode, userScrollAt: -Infinity };
  const item = (m, i) => {
    const from = agents[m.from] ?? { label: m.from, color: 'currentColor', side: 'left' };
    const to = agents[m.to] ?? { label: m.to };
    const long = isLong(m.text);
    return `<li class="msg side-${from.side}${long ? ' is-long' : ''}" data-i="${i}" style="--c:${from.color}">
      <div class="msg-meta"><i aria-hidden="true"></i><b>${esc(from.label)}</b><span class="msg-to">to ${esc(to.label)}</span><button type="button" class="msg-time" data-t="${m.t}" aria-label="${esc(from.label)} at ${clock(m.t)}: jump the replay here" title="Jump the replay to this message">${clock(m.t)}</button></div>
      <div class="msg-bubble"><div class="msg-text">${formatMessage(m.text)}</div>${long ? '<button type="button" class="msg-more" aria-expanded="false">Show more</button>' : ''}</div>
      ${m.wait !== undefined ? `<span class="msg-wait"><svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6"/><path d="M6 3.4V6l1.7 1.1"/></svg>waited ${waited(m.wait)} for a reply</span>` : ''}
    </li>`;
  };
  root.innerHTML = `<div class="thread theme-${theme}">
    <div class="thread-head"${n ? '' : ' hidden'}>
      <p class="thread-count"><b>0</b> of ${n} sent</p>
      <div class="thread-mode" role="group" aria-label="Which messages to show"><button type="button" data-mode="sofar" aria-pressed="${mode === 'sofar'}">So far</button><button type="button" data-mode="all" aria-pressed="${mode === 'all'}">All ${n}</button></div>
    </div>
    <ol class="thread-list" aria-label="Messages between the agents" tabindex="0">${messages.map(item).join('')}</ol>
    <p class="thread-empty"></p>
  </div>`;

  const q = (s) => root.querySelector(s);
  const list = q('.thread-list');
  const items = [...list.children];
  const empty = q('.thread-empty');
  const countEl = q('.thread-count b');
  const markUser = () => { state.userScrollAt = performance.now(); };
  list.addEventListener('wheel', markUser, { passive: true });
  list.addEventListener('touchstart', markUser, { passive: true });
  list.addEventListener('keydown', markUser);
  // An arrival animates once; a hidden item must not replay it when shown later.
  list.addEventListener('animationend', (event) => event.target.classList.remove('is-new'));

  root.addEventListener('click', (event) => {
    const time = event.target.closest('.msg-time');
    if (time) { onSeek?.(Number(time.dataset.t)); return; }
    const more = event.target.closest('.msg-more');
    if (more) {
      const open = more.closest('.msg').classList.toggle('is-open');
      more.textContent = open ? 'Show less' : 'Show more';
      more.setAttribute('aria-expanded', String(open));
      markUser();
      return;
    }
    const mode = event.target.closest('[data-mode]');
    if (mode) setMode(mode.dataset.mode);
  });

  function setMode(mode) {
    state.mode = mode;
    root.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    apply(true);
  }

  function follow(force) {
    if (!force && performance.now() - state.userScrollAt < 6000) return; // the reader is scrolling
    if (!list.clientHeight) return; // hidden; refresh() runs when it is shown
    const latest = items[state.sent - 1];
    let top = 0;
    if (latest) top = state.mode === 'sofar' ? list.scrollHeight : latest.offsetTop + latest.offsetHeight - list.clientHeight * 0.62;
    list.scrollTo({ top: Math.max(0, top), behavior: force || reducedMotion ? 'auto' : 'smooth' });
  }

  function apply(force = false) {
    const sent = messages.filter((m) => isSent(m, state.time)).length;
    if (sent === state.sent && !force) return;
    const previous = state.sent;
    items.forEach((li, i) => {
      const future = i >= sent;
      li.classList.toggle('is-future', future);
      li.hidden = future && state.mode === 'sofar';
      li.classList.toggle('is-latest', i === sent - 1);
      if (future) li.classList.remove('is-new');
    });
    // Arrivals during forward playback slide in; seeks just redraw.
    if (!force && !reducedMotion && previous >= 0 && sent > previous && sent - previous <= 2) {
      for (let i = previous; i < sent; i++) { items[i].classList.remove('is-new'); void items[i].offsetWidth; items[i].classList.add('is-new'); }
    }
    countEl.textContent = String(sent);
    empty.hidden = !(n === 0 || (sent === 0 && state.mode === 'sofar'));
    empty.textContent = n === 0 ? (emptyText ?? 'The agents sent each other no messages.') : `No messages yet. The first one is sent at ${clock(messages[0].t)}.`;
    state.sent = sent;
    follow(force);
  }

  apply(true);
  return {
    update(time) { state.time = time; apply(false); },
    refresh() { apply(true); },
    setMode,
    sentAt: (time) => messages.filter((m) => isSent(m, time)).length,
    total: n,
  };
}
