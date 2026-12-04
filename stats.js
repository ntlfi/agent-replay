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
  const W = 320, H = 236, L = 42, R = 14, T = 14, B = 38;
  const xMax = Math.max(400, Math.ceil(Math.max(...DATA.summary.flatMap((s) => s.roundPoints.map((p) => p.seconds))) / 100) * 100);
  const x = (s) => L + (s / xMax) * (W - L - R);
  const y = (p) => T + (1 - p) * (H - T - B);
  const all = DATA.summary.flatMap((s) => s.roundPoints.map((p) => ({ ...p, method: s.method })));
  const grid = [0, 0.25, 0.5, 0.75, 1].map((p) => `<line class="mg" x1="${L}" x2="${W - R}" y1="${y(p)}" y2="${y(p)}"/><text class="ma" x="${L - 6}" y="${y(p) + 4}" text-anchor="end">${Math.round(p * 100)}</text>`).join('')
    + Array.from({ length: xMax / 100 + 1 }, (_, i) => i * 100).map((s) => `<text class="ma" x="${x(s)}" y="${H - B + 16}" text-anchor="middle">${s}</text>`).join('')
    + `<text class="mt" x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">seconds per task</text><text class="mt" transform="translate(11 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">joint pass %</text>`;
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

/* ---------- 03 · By task: heatmap with a metric switch ---------- */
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

/* ---------- 04 · Data ---------- */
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
  buildHeatmap();
  buildData();
  window.addEventListener('scroll', hideTip, { passive: true });
}

init();
