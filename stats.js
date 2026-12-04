// Statistics page: four plotted methods on ten CooperBench tasks. Data: data/stats.json (scripts/export_stats.py).
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = {
  seconds: (v) => `${Math.round(v)} s`,
  calls: (v) => `${Math.round(v)}`,
  cost: (v) => `$${v.toFixed(3)}`,
  pct: (v) => `${Math.round(v * 100)}%`,
};
// Sequential ramp (one hue, light to dark) for the heatmap.
const RAMP = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'];
const rampColor = (t) => RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.round(t * (RAMP.length - 1))))];
const darkCell = (t) => Math.round(t * (RAMP.length - 1)) >= 6;

let DATA = null;
const tooltip = () => $('#stats-tooltip');
function showTip(html, x, y) {
  const tip = tooltip();
  tip.innerHTML = html;
  tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(window.innerWidth - w - 12, Math.max(12, x + 14))}px`;
  tip.style.top = `${Math.max(12, y - h - 14)}px`;
}
const hideTip = () => { tooltip().hidden = true; };
const methodOf = (id) => DATA.methods.find((m) => m.id === id);

/* ---------- 01 · Overview: one row per method, a bar per metric ---------- */
function buildOverview() {
  const max = { seconds: Math.max(...DATA.summary.map((s) => s.meanSeconds)), calls: Math.max(...DATA.summary.map((s) => s.meanCalls)), cost: Math.max(...DATA.summary.map((s) => s.meanCost)) };
  const meter = (fraction, color, value, sub) => `<div class="meter"><span class="meter-track"><i style="width:${(fraction * 100).toFixed(1)}%;background:${color}"></i></span><span class="meter-value"><b class="mono">${value}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>`;
  $('#kpi-body').innerHTML = DATA.methods.map((m) => {
    const s = DATA.summary.find((x) => x.method === m.id);
    return `<tr><th scope="row"><i class="swatch" style="background:${m.color}" aria-hidden="true"></i>${escapeHTML(m.label)}<small>${s.rounds.length} rounds · ${s.attempts} attempts</small></th>
      <td>${meter(s.passes / s.attempts, m.color, `${s.passes}/${s.attempts}`, fmt.pct(s.passes / s.attempts))}</td>
      <td>${meter(s.meanSeconds / max.seconds, m.color, fmt.seconds(s.meanSeconds))}</td>
      <td>${meter(s.meanCalls / max.calls, m.color, fmt.calls(s.meanCalls))}</td>
      <td>${meter(s.meanCost / max.cost, m.color, fmt.cost(s.meanCost))}</td></tr>`;
  }).join('');
}

/* ---------- 02 · Pass rate and time: small multiples, one method highlighted per panel ---------- */
function buildMultiples() {
  const W = 320, H = 244, L = 46, R = 14, T = 14, B = 46;
  const xMax = Math.max(400, Math.ceil(Math.max(...DATA.summary.flatMap((s) => s.roundPoints.map((p) => p.seconds))) / 100) * 100);
  const x = (s) => L + (s / xMax) * (W - L - R);
  const y = (p) => T + (1 - p) * (H - T - B);
  const all = DATA.summary.flatMap((s) => s.roundPoints.map((p) => ({ ...p, method: s.method })));
  const grid = [0, 0.25, 0.5, 0.75, 1].map((p) => `<line class="mg" x1="${L}" x2="${W - R}" y1="${y(p)}" y2="${y(p)}"/><text class="ma" x="${L - 6}" y="${y(p) + 4}" text-anchor="end">${Math.round(p * 100)}</text>`).join('')
    + Array.from({ length: xMax / 100 + 1 }, (_, i) => i * 100).map((s) => `<text class="ma" x="${x(s)}" y="${H - B + 18}" text-anchor="middle">${s}</text>`).join('')
    + `<text class="mt" x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">seconds per task</text><text class="mt" transform="translate(12 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">joint pass %</text>`;
  $('#multiples').innerHTML = DATA.methods.map((m) => {
    const s = DATA.summary.find((v) => v.method === m.id);
    const pts = s.roundPoints.map((p) => ({ ...p, rate: p.passes / 10 }));
    const slope = pts.reduce((a, p) => a + p.seconds * p.rate, 0) / pts.reduce((a, p) => a + p.seconds * p.seconds, 0);
    const xEnd = Math.min(xMax, 1 / slope);
    const context = all.filter((p) => p.method !== m.id).map((p) => `<circle class="ctx" cx="${x(p.seconds)}" cy="${y(p.passes / 10)}" r="4"/>`).join('');
    const dots = pts.map((p, i) => `<g class="pt" tabindex="0" data-tip="${escapeHTML(`<strong>${m.label}</strong><br>Round ${p.round}: ${p.passes}/10 joint passes · ${Math.round(p.seconds)} s per task`)}"><circle class="hit" cx="${x(p.seconds)}" cy="${y(p.rate)}" r="13"/><circle class="dot" cx="${x(p.seconds)}" cy="${y(p.rate)}" r="6.5" style="fill:${m.color}"/></g>`).join('');
    return `<figure class="multiple"><figcaption><i class="swatch" style="background:${m.color}" aria-hidden="true"></i><strong>${escapeHTML(m.label)}</strong><span class="mono">${s.passes}/${s.attempts} · ${fmt.seconds(s.meanSeconds)}</span></figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHTML(m.label)}: ${pts.map((p) => `round ${p.round} ${p.passes} of 10 at ${Math.round(p.seconds)} seconds`).join('; ')}">${grid}
        <line class="fit" x1="${x(0)}" y1="${y(0)}" x2="${x(xEnd)}" y2="${y(slope * xEnd)}" style="stroke:${m.color}"/>${context}${dots}</svg></figure>`;
  }).join('');
  $$('#multiples .pt').forEach((g) => {
    const show = (event) => { const r = g.getBoundingClientRect(); showTip(g.dataset.tip, event?.clientX ?? r.right, event?.clientY ?? r.top); };
    g.addEventListener('pointerenter', show);
    g.addEventListener('pointermove', show);
    g.addEventListener('pointerleave', hideTip);
    g.addEventListener('focus', () => show());
    g.addEventListener('blur', hideTip);
  });
}


/* Shared: show the tooltip for any element carrying data-tip (pointer and keyboard). */
function wireTips(selector) {
  $$(selector).forEach((el) => {
    const show = (event) => { const r = el.getBoundingClientRect(); showTip(el.dataset.tip, event?.clientX ?? r.right, event?.clientY ?? r.top); };
    el.addEventListener('pointerenter', show);
    el.addEventListener('pointermove', show);
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('focus', () => show());
    el.addEventListener('blur', hideTip);
  });
}
const median = (xs) => { const v = [...xs].sort((a, b) => a - b); const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };

/* ---------- 03 · Every attempt: strip plot of time per attempt, pass vs fail ---------- */
function buildStrip() {
  const W = 960, rowH = 78, top = 10, labelW = 272, right = 24, axisH = 48;
  const H = top + DATA.methods.length * rowH + axisH;
  const xMax = Math.ceil(Math.max(...DATA.attempts.map((a) => a.seconds)) / 100) * 100;
  const x = (v) => labelW + (v / xMax) * (W - labelW - right);
  const rounds = (id) => [...new Set(DATA.attempts.filter((a) => a.method === id).map((a) => a.round))].sort((a, b) => a - b);
  let svg = '';
  for (let t = 0; t <= xMax; t += 100) {
    svg += `<line class="sg" x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${top + DATA.methods.length * rowH}"/><text class="sa" x="${x(t)}" y="${top + DATA.methods.length * rowH + 20}" text-anchor="middle">${t}</text>`;
  }
  svg += `<text class="st" x="${(labelW + W - right) / 2}" y="${H - 4}" text-anchor="middle">seconds per task</text>`;
  DATA.methods.forEach((m, i) => {
    const cy = top + i * rowH + rowH / 2;
    const rows = DATA.attempts.filter((a) => a.method === m.id);
    const rs = rounds(m.id);
    const med = median(rows.map((a) => a.seconds));
    svg += `<line class="sr" x1="${labelW}" x2="${W - right}" y1="${cy}" y2="${cy}"/>`;
    svg += `<text class="sl" x="0" y="${cy - 5}">${escapeHTML(m.label)}</text><text class="ss" x="0" y="${cy + 16}">median ${Math.round(med)} s · ${rows.filter((a) => a.passed).length}/${rows.length} passed</text>`;
    svg += `<line class="smed" x1="${x(med)}" x2="${x(med)}" y1="${cy - 22}" y2="${cy + 22}"/>`;
    rows.forEach((a) => {
      const dy = (rs.indexOf(a.round) - (rs.length - 1) / 2) * 11;
      const tip = `<strong>${escapeHTML(m.label)}</strong> · ${escapeHTML(a.task)}, round ${a.round}<br>${a.passed ? '✓ joint pass' : '✕ failed'} · ${fmt.seconds(a.seconds)} · ${fmt.calls(a.calls)} calls · ${fmt.cost(a.cost)}`;
      svg += `<g class="sp" tabindex="0" data-tip="${escapeHTML(tip)}"><circle class="hit" cx="${x(a.seconds)}" cy="${cy + dy}" r="9"/><circle class="${a.passed ? 'pass' : 'fail'}" cx="${x(a.seconds)}" cy="${cy + dy}" r="5" style="--c:${m.color}"/></g>`;
    });
  });
  $('#strip-chart').innerHTML = `<svg class="strip-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Time of every attempt by method, passes filled and failures hollow">${svg}</svg>`;
  wireTips('#strip-chart .sp');
}

/* ---------- 04 · Consistency: tasks solved in every round, some rounds, none ---------- */
function buildConsistency() {
  const CATS = [
    { id: 'all', label: 'solved in every round', color: '#34516a', ink: '#fff' },
    { id: 'some', label: 'solved in some rounds', color: '#7d95a8', ink: 'var(--ink)' },
    { id: 'none', label: 'never solved', color: '#a3b5c3', ink: 'var(--ink)' },
  ];
  $('#cons-key').innerHTML = CATS.map((c) => `<li><i style="background:${c.color}" aria-hidden="true"></i>${c.label}</li>`).join('');
  $('#cons-chart').innerHTML = DATA.methods.map((m) => {
    const byTask = DATA.tasks.map((task) => {
      const rows = DATA.attempts.filter((a) => a.method === m.id && a.task === task);
      const passes = rows.filter((a) => a.passed).length;
      return { task, cat: passes === rows.length ? 'all' : passes === 0 ? 'none' : 'some', passes, n: rows.length };
    });
    const segs = CATS.map((c) => {
      const tasks = byTask.filter((t) => t.cat === c.id);
      if (!tasks.length) return '';
      const tip = `<strong>${escapeHTML(m.label)}</strong> · ${c.label}<br>${tasks.map((t) => `${escapeHTML(t.task)} (${t.passes}/${t.n})`).join(', ')}`;
      return `<span class="cons-seg" tabindex="0" style="flex:${tasks.length};background:${c.color};color:${c.ink}" data-tip="${escapeHTML(tip)}"><b>${tasks.length}</b></span>`;
    }).join('');
    const counts = CATS.map((c) => `${byTask.filter((t) => t.cat === c.id).length} ${c.label}`).join(', ');
    return `<div class="cons-row"><span class="cons-name"><i class="swatch" style="background:${m.color}" aria-hidden="true"></i>${escapeHTML(m.label)}</span><span class="cons-bar" role="img" aria-label="${escapeHTML(m.label)}: ${counts}">${segs}</span></div>`;
  }).join('') + `<div class="cons-axis" aria-hidden="true"><span></span><span class="cons-ticks">${Array.from({ length: 11 }, (_, i) => `<i style="left:${i * 10}%">${i}</i>`).join('')}</span></div>`;
  wireTips('#cons-chart .cons-seg');
}

/* ---------- 05 · Per solved task: total cost and time divided by joint passes ---------- */
function buildPerSolved() {
  const stats = DATA.methods.map((m) => {
    const rows = DATA.attempts.filter((a) => a.method === m.id);
    const passes = rows.filter((a) => a.passed).length;
    const cost = rows.reduce((a, r) => a + r.cost, 0), secs = rows.reduce((a, r) => a + r.seconds, 0);
    return { m, passes, attempts: rows.length, cost, secs, costPer: cost / passes, secsPer: secs / passes };
  });
  const panel = (title, key, text, note) => {
    const max = Math.max(...stats.map((s) => s[key]));
    return `<figure class="solved-card"><figcaption>${title}</figcaption>${stats.map((s) => `<div class="solved-row" tabindex="0" data-tip="${escapeHTML(`<strong>${s.m.label}</strong><br>${note(s)}`)}"><span class="solved-name">${escapeHTML(s.m.label)}</span><span class="solved-track"><i style="width:${(s[key] / max * 100).toFixed(1)}%;background:${s.m.color}"></i></span><b class="mono">${text(s[key])}</b></div>`).join('')}</figure>`;
  };
  $('#solved-grid').innerHTML =
    panel('Cost per solved task', 'costPer', (v) => `$${v.toFixed(2)}`, (s) => `${fmt.cost(s.cost)} total over ${s.attempts} attempts ÷ ${s.passes} joint passes`)
    + panel('Time per solved task', 'secsPer', (v) => `${Math.round(v)} s`, (s) => `${Math.round(s.secs)} s total over ${s.attempts} attempts ÷ ${s.passes} joint passes`);
  wireTips('#solved-grid .solved-row');
}

/* ---------- 06 · By task: heatmap with a metric switch ---------- */
const METRICS = [
  { id: 'passes', label: 'Joint passes', value: (rows) => rows.filter((r) => r.passed).length, text: (v, rows) => `${v}/${rows.length}`, scale: () => [0, 3], legend: (lo, hi) => `${lo} to ${hi} of 3 rounds passed` },
  { id: 'seconds', label: 'Time per task', value: (rows) => mean(rows.map((r) => r.seconds)), text: (v) => fmt.seconds(v), legend: (lo, hi) => `${fmt.seconds(lo)} to ${fmt.seconds(hi)}` },
  { id: 'calls', label: 'Model calls', value: (rows) => mean(rows.map((r) => r.calls)), text: (v) => fmt.calls(v), legend: (lo, hi) => `${fmt.calls(lo)} to ${fmt.calls(hi)} calls` },
  { id: 'cost', label: 'Cost', value: (rows) => mean(rows.map((r) => r.cost)), text: (v) => fmt.cost(v), legend: (lo, hi) => `${fmt.cost(lo)} to ${fmt.cost(hi)}` },
];
let metricId = 'passes';

function buildHeatmap() {
  const metric = METRICS.find((m) => m.id === metricId);
  const cells = DATA.tasks.map((task) => DATA.methods.map((m) => {
    const rows = DATA.attempts.filter((a) => a.task === task && a.method === m.id).sort((a, b) => a.round - b.round);
    return { task, method: m, rows, v: metric.value(rows) };
  }));
  const values = cells.flat().map((c) => c.v);
  const [lo, hi] = metric.scale ? metric.scale() : [0, Math.max(...values)];
  const t = (v) => (hi === lo ? 0 : (v - lo) / (hi - lo));
  const head = `<div class="hm-row hm-head" role="row"><span class="hm-task" role="columnheader">Task</span>${DATA.methods.map((m) => `<span class="hm-col" role="columnheader"><i class="swatch" style="background:${m.color}" aria-hidden="true"></i>${escapeHTML(m.label)}</span>`).join('')}</div>`;
  const body = cells.map((row) => `<div class="hm-row" role="row"><span class="hm-task" role="rowheader">${escapeHTML(row[0].task)}</span>${row.map((c) => {
    const tip = `<strong>${escapeHTML(c.method.label)}</strong> · ${escapeHTML(c.task)}<br>${c.rows.map((r) => `${r.passed ? '✓' : '✕'} round ${r.round}: ${fmt.seconds(r.seconds)}, ${fmt.calls(r.calls)} calls, ${fmt.cost(r.cost)}`).join('<br>')}`;
    return `<span class="hm-cell${darkCell(t(c.v)) ? ' dark' : ''}" role="cell" tabindex="0" style="background:${rampColor(t(c.v))}" data-tip="${escapeHTML(tip)}"><b>${metric.text(c.v, c.rows)}</b><small>${c.rows.map((r) => (r.passed ? '✓' : '✕')).join('')}</small></span>`;
  }).join('')}</div>`).join('');
  $('#heatmap').innerHTML = head + body;
  $('#heat-scale').innerHTML = `<span class="scale-ramp">${RAMP.filter((_, i) => i % 2 === 0).map((c) => `<i style="background:${c}"></i>`).join('')}</span>${escapeHTML(metric.legend(lo, hi))} · ✓ and ✕ mark each round's joint pass`;
  $$('#metric-switch button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.metric === metricId)));
  $$('#heatmap .hm-cell').forEach((cell) => {
    const show = (event) => { const r = cell.getBoundingClientRect(); showTip(cell.dataset.tip, event?.clientX ?? r.right, event?.clientY ?? r.top); };
    cell.addEventListener('pointerenter', show);
    cell.addEventListener('pointermove', show);
    cell.addEventListener('pointerleave', hideTip);
    cell.addEventListener('focus', () => show());
    cell.addEventListener('blur', hideTip);
  });
}

/* ---------- 07 · Data ---------- */
function buildData() {
  const order = Object.fromEntries(DATA.methods.map((m, i) => [m.id, i]));
  const rows = [...DATA.attempts].sort((a, b) => order[a.method] - order[b.method] || a.round - b.round || DATA.tasks.indexOf(a.task) - DATA.tasks.indexOf(b.task));
  $('#attempts-body').innerHTML = rows.map((a) => `<tr><th scope="row">${escapeHTML(methodOf(a.method).label)}</th><td>${a.round}</td><td>${escapeHTML(a.task)}</td><td>${a.passed ? '✓ pass' : '✕ fail'}</td><td class="mono">${fmt.seconds(a.seconds)}</td><td class="mono">${a.calls}</td><td class="mono">${fmt.cost(a.cost)}</td></tr>`).join('');
  $('#measure-list').innerHTML = DATA.measurement.map((m) => `<li>${escapeHTML(m)}</li>`).join('');
}

async function init() {
  try {
    const response = await fetch('./data/stats.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    DATA = await response.json();
  } catch (error) {
    $('#kpi-body').innerHTML = `<tr><td colspan="5" class="loading-copy">The statistics could not load (${escapeHTML(error.message)}).</td></tr>`;
    return;
  }
  $('#metric-switch').innerHTML = METRICS.map((m) => `<button type="button" class="round-button" data-metric="${m.id}" aria-pressed="false">${escapeHTML(m.label)}</button>`).join('');
  $$('#metric-switch button').forEach((b) => b.addEventListener('click', () => { metricId = b.dataset.metric; buildHeatmap(); }));
  buildOverview();
  buildMultiples();
  buildStrip();
  buildConsistency();
  buildPerSolved();
  buildHeatmap();
  buildData();
  window.addEventListener('scroll', hideTip, { passive: true });
}

init();
