/* Irish Aid data viewer — page scripts (each block keeps its own scope) */
(() => {
const fmtM = v => '€' + (Math.abs(v) >= 1e9 ? d3.format(',.2f')(v / 1e9) + 'bn' : Math.abs(v) >= 1e6 ? d3.format(',.2f')(v / 1e6) + 'm' : Math.abs(v) >= 1e3 ? d3.format(',.2f')(v / 1e3) + 'k' : d3.format(',.2f')(v));
const fmtS = v => '€' + (Math.abs(v) >= 1e9 ? d3.format('.1f')(v / 1e9) + 'bn' : Math.abs(v) >= 1e6 ? d3.format(',.0f')(v / 1e6) + 'm' : d3.format(',.0f')(v / 1e3) + 'k');
const fmtPct = v => (v > 0 ? '+' : '') + d3.format('.1%')(v);
const tip = document.getElementById('tip');
function showTip(ev, lines) {
  const root = tip.parentElement.getBoundingClientRect();
  tip.replaceChildren();
  lines.forEach(([cls, text, color]) => {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    if (color) { const s = document.createElement('span'); s.className = 'sw'; s.style.background = color; d.appendChild(s); }
    d.appendChild(document.createTextNode(text));
    tip.appendChild(d);
  });
  tip.style.opacity = 1;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = ev.clientX - root.left + 12, y = ev.clientY - root.top - th - 8;
  if (x + tw > root.width) x = ev.clientX - root.left - tw - 12;
  if (y < 0) y = ev.clientY - root.top + 14;
  tip.style.left = Math.max(0, x) + 'px'; tip.style.top = y + 'px';
}
const hideTip = () => { tip.style.opacity = 0; };
function fail(el) { el.replaceChildren(); const d = document.createElement('div'); d.className = 'fail'; d.textContent = 'Failed to load'; el.appendChild(d); }
function cleanAxis(g) { g.attr('font-size', null).attr('font-family', null); g.selectAll('text').attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--cds-font-size-caption)'); g.selectAll('line,path').attr('stroke', 'var(--cds-chart-axis)'); }
function computed(color) { const s = document.createElement('span'); s.style.color = color; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; }
function select(code) { if (code) dash.setParams({ country: code }); }
function goMap(code) { select(code); const sec = document.getElementById('country'); if (sec && !sec.open) sec.open = true; const m = document.getElementById('map'); m.scrollIntoView({ behavior: 'smooth', block: 'start' }); dash.setLink('map'); }

// ---- years come from the data, so a refresh with more years needs no code change
const yearsAll = () => {
  const t = dash.data(dash.params().src === 'crs' ? 'totals_crs' : 'totals');
  if (t.status !== 'ok') return [];
  let ys = [...new Set(t.data.map(r => Number(r.year)))].filter(Number.isFinite).sort((a, b) => a - b);
  if (dash.params().src === 'crs') { const c = dash.data('country_years_crs'); if (c.status === 'ok') { const last = d3.max(c.data, r => Number(r.year)); ys = ys.filter(y => y <= last); } }
  return ys;
};
const partialYear = () => {
  if (dash.params().src === 'crs') return null;
  const t = dash.data('totals');
  const r = t.status === 'ok' ? t.data.find(x => /incomplete/i.test(x.note || '')) : null;
  return r ? Number(r.year) : null;
};
const ylab = y => (y === partialYear() ? y + '*' : String(y));
const fullYear = () => { const ys = yearsAll().filter(y => y !== partialYear()); return ys[ys.length - 1]; };
// the year range chosen in the bar: {from, to, ys}; by default every year available
const range = () => {
  const all = yearsAll();
  if (!all.length) return { from: null, to: null, ys: [] };
  const p = dash.params();
  let to = Number(p.to), from = Number(p.from);
  if (!all.includes(to)) to = all[all.length - 1];
  if (!all.includes(from)) from = all[0];
  if (from > to) [from, to] = [to, from];
  return { from, to, ys: all.filter(y => y >= from && y <= to) };
};

function vbars(el, rows, opts) {
  el.replaceChildren();
  const W = el.clientWidth || 320, H = opts.height || 260, m = { t: 20, r: 6, b: 24, l: 6 };
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
  const x = d3.scaleBand(rows.map(d => d.year), [m.l, W - m.r]).padding(0.25);
  const y = d3.scaleLinear([0, (d3.max(rows, d => d.eur) || 1) * 1.15], [H - m.b, m.t]);
  const bw = Math.min(32, x.bandwidth());
  const g = svg.append('g');
  g.selectAll('rect').data(rows).join('rect')
    .attr('x', d => x(d.year) + (x.bandwidth() - bw) / 2).attr('width', bw)
    .attr('y', d => y(d.eur)).attr('height', d => Math.max(0, y(0) - y(d.eur))).attr('rx', 3)
    .attr('fill', d => opts.muted && opts.muted(d) ? 'var(--cds-chart-muted)' : '#169b62')
    .on('mousemove', (ev, d) => showTip(ev, [['t', ylab(d.year)], ['', fmtM(d.eur)]]))
    .on('mouseleave', hideTip);
  const labs = g.selectAll('text.v').data(rows.filter(d => d.eur > 0)).join('text').attr('class', 'v')
    .attr('x', d => x(d.year) + x.bandwidth() / 2).attr('y', d => y(d.eur) - 6).attr('text-anchor', 'middle')
    .attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--cds-font-size-caption)').text(d => opts.label(d.eur));
  let ok = true; labs.each(function () { if (this.getComputedTextLength() > x.step() - 2) ok = false; });
  if (!ok) labs.remove();
  const every = Math.ceil(rows.length / Math.max(1, Math.floor(W / 44)));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickSizeOuter(0).tickValues(rows.map(d => d.year).filter((v, i) => (rows.length - 1 - i) % every === 0)).tickFormat(v => "'" + String(v).slice(2)))
    .call(cleanAxis);
}

function hbars(el, rows, series, opts) {
  el.replaceChildren();
  const W = el.clientWidth || 320, rowH = series.length > 1 ? 12 + 8 * series.length : 22;
  const H = rows.length * rowH + 8;
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
  const meas = svg.append('text').style('font-size', 'var(--cds-font-size-caption)');
  let lw = 0; rows.forEach(r => { meas.text(r.label); lw = Math.max(lw, meas.node().getComputedTextLength()); });
  const max = d3.max(rows, r => d3.max(series, s => r[s.key])) || 1;
  let vw = 0; rows.forEach(r => { meas.text(fmtM(r[series[0].key])); vw = Math.max(vw, meas.node().getComputedTextLength()); });
  meas.remove();
  lw = Math.min(lw, W * 0.45);
  // shorten long labels with an ellipsis so they never run off the left edge
  const meas2 = svg.append('text').style('font-size', 'var(--cds-font-size-caption)');
  const fit = (t) => { meas2.text(t); if (meas2.node().getComputedTextLength() <= lw) return t; let s = t; while (s.length > 3) { s = s.slice(0, -1); meas2.text(s + '…'); if (meas2.node().getComputedTextLength() <= lw) return s + '…'; } return s; };
  rows.forEach(r => { r._lab = fit(r.label); });
  meas2.remove();
  const m = { l: lw + 10, r: vw + 10, t: 4, b: 4 };
  const x = d3.scaleLinear([0, max], [m.l, Math.max(m.l + 40, W - m.r)]);
  const y = d3.scaleBand(rows.map(r => r.label), [m.t, H - m.b]).padding(0.2);
  const sub = d3.scaleBand(series.map(s => s.key), [0, y.bandwidth()]).padding(0.1);
  const g = svg.append('g');
  rows.forEach(r => {
    const row = g.append('g').style('cursor', opts.onClick ? 'pointer' : null);
    if (opts.onClick) row.on('click', () => opts.onClick(r));
    row.append('text').attr('x', m.l - 8).attr('y', y(r.label) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--cds-font-size-caption)').text(r._lab || r.label);
    series.forEach(s => {
      row.append('rect').attr('x', x(0)).attr('y', y(r.label) + sub(s.key)).attr('height', sub.bandwidth())
        .attr('width', Math.max(0, x(r[s.key]) - x(0))).attr('rx', 3).attr('fill', s.color)
        .on('mousemove', ev => showTip(ev, [['t', r.label]].concat(series.map(t => ['', (series.length > 1 ? t.name + ': ' : '') + fmtM(r[t.key]), series.length > 1 ? t.color : null]))))
        .on('mouseleave', hideTip);
    });
    row.append('text').attr('x', x(d3.max(series, t => r[t.key])) + 6).attr('y', y(r.label) + y.bandwidth() / 2).attr('dy', '0.35em')
      .attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--cds-font-size-caption)').text(fmtM(r[series[0].key]));
  });
}

// ---- funding switch: all ODA, Irish Aid (Vote 27) only, or other departments and the EU budget
const FUNDS = [['all', 'All ODA', 'All'], ['v27', 'Irish Aid (Vote 27)', 'Vote 27'], ['other', 'Other departments & EU', 'Other']];
const fund = () => { if (dash.params().src === 'crs') return 'all'; const f = dash.params().funding; return FUNDS.some(x => x[0] === f) ? f : 'all'; };
const fundName = f => (FUNDS.find(x => x[0] === (f || fund())) || FUNDS[0])[1];
// datasets and calcs with a funding column are read for the funding chosen; grants carry v27 or other only
const FUNDED = new Set(['totals', 'countries', 'sectors', 'country_years', 'country_sectors', 'grants', 'total_change', 'country_count', 'humanitarian_share', 'country_change']);
// ---- source switch: Ireland's IATI data, or the OECD's Creditor Reporting System (bilateral ODA, about a year behind)
const CRS_IDS = { totals: 'totals_crs', total_change: 'total_change_crs', channels: 'channels_crs', grants: 'grants_crs', grant_text: 'grant_text_crs', countries: 'countries_crs', country_years: 'country_years_crs', country_sectors: 'country_sectors_crs', sectors: 'sectors_crs', country_count: 'country_count_crs', humanitarian_share: 'humanitarian_share_crs', country_change: 'country_change_crs' };
const src = () => dash.params().src === 'crs' ? 'crs' : 'iati';
const sid = id => (src() === 'crs' && CRS_IDS[id]) || id;
const D = id => {
  const r = dash.data(sid(id));
  if (!FUNDED.has(id) || r.status !== 'ok' || !Array.isArray(r.data)) return r;
  const f = fund(), hasAll = r.data.some(x => x.funding === 'all');
  return Object.assign({}, r, { data: r.data.filter(x => x.funding === f || (f === 'all' && !hasAll)) });
};
FUNDED.add('totals_crs'); FUNDED.add('total_change_crs'); FUNDED.add('grants_crs'); FUNDED.add('countries_crs'); FUNDED.add('country_years_crs'); FUNDED.add('country_sectors_crs'); FUNDED.add('sectors_crs'); FUNDED.add('country_count_crs'); FUNDED.add('humanitarian_share_crs'); FUNDED.add('country_change_crs'); FUNDED.add('gender_crs');
const srcseg = document.getElementById('srcseg');
srcseg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => dash.setParams({ src: b.dataset.s === 'crs' ? 'crs' : null })));
// marks name the dataset actually shown: country_years becomes country_years_crs while the CRS is chosen
const markSrc = () => document.querySelectorAll('[data-source]').forEach(el => {
  if (!el.dataset.src0) el.dataset.src0 = el.getAttribute('data-source');
  const want = el.dataset.src0.split(' ').map(sid).join(' ');
  if (el.getAttribute('data-source') !== want) el.setAttribute('data-source', want);
});
dash.onData(() => { srcseg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === src()))); document.documentElement.classList.toggle('ia-crs', src() === 'crs'); markSrc(); });
const fundseg = document.getElementById('fundseg');
FUNDS.forEach(([k, long, short]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = short; b.title = long; b.dataset.f = k; b.addEventListener('click', () => dash.setParams({ funding: k })); fundseg.appendChild(b); });
dash.onData(() => fundseg.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.f === fund())); const off = dash.params().src === 'crs' && b.dataset.f !== 'all'; b.disabled = off; b.title = off ? 'The OECD figures are not split by department; switch Source to IATI' : (FUNDS.find(x => x[0] === b.dataset.f) || [])[1] || ''; }));

// ---- year range: two pickers and quick ranges
const yfrom = document.getElementById('yfrom'), yto = document.getElementById('yto'), ypreset = document.getElementById('ypreset');
const setRange = (from, to) => dash.setParams({ from: Math.min(from, to), to: Math.max(from, to) });
yfrom.addEventListener('change', () => setRange(Number(yfrom.value), range().to));
yto.addEventListener('change', () => setRange(range().from, Number(yto.value)));
ypreset.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  const all = yearsAll(); if (!all.length) return;
  const last = all[all.length - 1], n = Number(b.dataset.n);
  setRange(n ? Math.max(all[0], last - n + 1) : all[0], last);
}));
dash.onData(() => {
  const all = yearsAll(), r = range();
  [yfrom, yto].forEach(sel => {
    if (sel.options.length !== all.length) sel.replaceChildren(...all.map(y => new Option(ylab(y), y)));
  });
  if (r.from !== null) { yfrom.value = r.from; yto.value = r.to; }
  const last = all[all.length - 1];
  ypreset.querySelectorAll('button').forEach(b => {
    const n = Number(b.dataset.n);
    const on = all.length && r.to === last && (n ? r.from === Math.max(all[0], last - n + 1) : r.from === all[0]);
    b.setAttribute('aria-pressed', String(!!on));
  });
});
// imputed figures: the OECD's own imputation, or Ireland's contributions spread by each agency's own spending
const mapYear = () => { const a = yearsAll(), y = Number(dash.params().year); return a.includes(y) ? y : fullYear(); };
const impMethod = () => dash.params().impmethod === 'agency' ? 'agency' : 'oecd';
const imp = () => dash.data(impMethod() === 'agency' ? 'imputed_agency' : 'imputed');
// the Imputed switch in the bar: Off hides imputed figures everywhere; they only exist for all ODA
const impWanted = () => dash.params().imp !== 'off';
const impOn = () => impWanted() && fund() === 'all';
const impall = document.getElementById('impall');
impall.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  if (b.disabled) return;
  dash.setParams(b.dataset.i === 'off' ? { imp: 'off' } : { imp: null, impmethod: b.dataset.i === 'agency' ? 'agency' : null });
}));
dash.onData(() => {
  const on = impOn(), all = fund() === 'all';
  impall.querySelectorAll('button').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.i === 'off' ? !on : on && b.dataset.i === impMethod()));
    b.disabled = b.dataset.i !== 'off' && !all;
    b.title = b.disabled ? 'Imputed figures cover all ODA only; switch Funding to All'
      : b.dataset.i === 'off' ? 'Show only money Ireland\'s own data links to each country'
      : b.dataset.i === 'agency' ? "Add Ireland's share of multilateral spending: Ireland's payments spread by each agency's own country spending"
      : "Add Ireland's share of multilateral spending, as published by the OECD";
  });
  document.documentElement.classList.toggle('ia-impoff', !on);
});
document.querySelectorAll('.ia-methseg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (!b.disabled) dash.setParams({ impmethod: b.dataset.m === 'agency' ? 'agency' : null }); })));
dash.onData(() => document.querySelectorAll('.ia-methseg button').forEach(b => {
  b.setAttribute('aria-pressed', String(b.dataset.m === impMethod()));
  b.disabled = fund() !== 'all';
  b.title = b.disabled ? 'Imputed figures cover all ODA only; switch Funding to All' : (b.dataset.m === 'agency' ? "Ireland's contributions spread by each agency's own country spending" : "The OECD's published imputation");
}));
window.IA = { src, sid, fmtM, fmtS, fmtPct, showTip, hideTip, fail, cleanAxis, computed, select, goMap, vbars, hbars, D, fund, fundName, FUNDS, yearsAll, partialYear, ylab, fullYear, range, impMethod, imp, mapYear, impOn, impWanted };

const yearCols = rows => Object.keys(rows[0] || {}).filter(k => /^eur_\d{4}$/.test(k)).map(k => Number(k.slice(4)));
['', '_crs'].forEach(x => dash.calc('total_change' + x, {
  inputs: ['totals' + x],
  title: 'Change in total ODA on the year before' + (x ? ' (OECD)' : ''),
  description: 'Percentage change in reported ODA compared with the previous year, for each year and funding split.',
  fn: (totals) => ['all', 'v27', 'other'].flatMap(funding => {
    const v = new Map(totals.filter(r => r.funding === funding).map(r => [Number(r.year), Number(r.eur)]));
    return [...v.keys()].filter(y => v.has(y - 1)).map(y => ({ year: y, funding, change: (v.get(y) - v.get(y - 1)) / v.get(y - 1) }));
  })
}));
['', '_crs'].forEach(x => dash.calc('country_count' + x, {
  inputs: ['countries' + x],
  title: 'Countries funded each year' + (x ? ' (OECD CRS)' : ''),
  description: 'Number of countries with spending allocated to them, for each year and funding split.',
  fn: (countries) => ['all', 'v27', 'other'].flatMap(funding => Object.keys(countries[0] || {}).filter(k => /^eur_\d{4}$/.test(k)).map(k => ({
    year: Number(k.slice(4)), funding, count: countries.filter(r => r.funding === funding && r.code !== 'IE' && Number(r[k]) > 0).length })))
}));
['', '_crs'].forEach(x => dash.calc('humanitarian_share' + x, {
  inputs: ['sectors' + x, 'totals' + x],
  title: 'Humanitarian share of ODA' + (x ? ' (OECD CRS)' : ''),
  description: 'Humanitarian sector spending divided by total ODA, for each year and funding split.',
  fn: (sectors, totals) => ['all', 'v27', 'other'].flatMap(funding => totals.filter(r => r.funding === funding).map(t => {
    const y = Number(t.year);
    const hum = sectors.filter(r => r.funding === funding && Number(r.year) === y && r.sector === 'Humanitarian').reduce((s, r) => s + Number(r.eur), 0);
    return { year: y, funding, share: Number(t.eur) ? hum / Number(t.eur) : 0 };
  }))
}));
['', '_crs'].forEach(x => dash.calc('country_change' + x, {
  inputs: ['country_years' + x],
  title: 'Change on previous year, by country' + (x ? ' (OECD CRS)' : ''),
  description: 'Each country’s change in spending from the year before, for each funding split.',
  fn: (country_years) => {
    const v = {};
    country_years.forEach(r => { v[r.funding + '|' + r.code + '|' + r.year] = Number(r.eur); });
    const years = [...new Set(country_years.map(r => Number(r.year)))].sort((a, b) => a - b).slice(1);
    const codes = [...new Set(country_years.map(r => r.code))];
    const out = [];
    ['all', 'v27', 'other'].forEach(funding => codes.forEach(code => years.forEach(year => {
      const now = v[funding + '|' + code + '|' + year] || 0, prev = v[funding + '|' + code + '|' + (year - 1)] || 0;
      if (prev > 0) out.push({ code, year, funding, change: (now - prev) / prev });
    })));
    return out;
  }
}));
})();

(() => {
const { fmtM, showTip, hideTip, fail, computed, select } = window.IA;
const VIEWS = { World: null, Africa: [[-20, -36], [53, 38]], 'Middle East': [[24, 10], [64, 43]], Asia: [[60, -12], [150, 50]], Americas: [[-120, -56], [-30, 33]] };
let view = 'World';
const viewseg = document.getElementById('viewseg');
const mapMode = () => window.IA.impOn() ? 'imputed' : 'direct';
const ystrip = document.getElementById('ystrip');
Object.keys(VIEWS).forEach(k => { const b = document.createElement('button'); b.textContent = k; b.dataset.v = k; b.addEventListener('click', () => { view = k; drawMap(); }); viewseg.appendChild(b); });
const mapYear = () => { const all = window.IA.yearsAll(), y = Number(dash.params().year); return all.includes(y) ? y : window.IA.fullYear(); };
const stepYear = d => { const all = window.IA.yearsAll(), i = all.indexOf(mapYear()); const n = all[Math.min(all.length - 1, Math.max(0, i + d))]; if (n !== undefined) dash.setParams({ year: n }); };
document.getElementById('yprev').addEventListener('click', () => stepYear(-1));
document.getElementById('ynext').addEventListener('click', () => stepYear(1));

function drawMap() {
  const el = document.getElementById('c-map');
  const O = dash.data('outlines'), Y = window.IA.D('country_years');
  const all = window.IA.yearsAll(), year = mapYear(), sel = dash.params().country;
  const mode = mapMode();
  const I = window.IA.imp();
  const impOf = new Map(I.status === 'ok' && mode === 'imputed' ? I.data.filter(r => Number(r.year) === year).map(r => [r.code, Number(r.eur)]) : []);
  // one button per year; only the chosen year is highlighted
  if (ystrip.children.length !== all.length) {
    ystrip.replaceChildren(...all.map(y => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.y = y; b.textContent = window.IA.ylab(y); b.addEventListener('click', () => dash.setParams({ year: y })); return b; }));
  }
  ystrip.querySelectorAll('button').forEach(b => { const on = Number(b.dataset.y) === year; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on && ystrip.scrollWidth > ystrip.clientWidth) ystrip.scrollLeft = b.offsetLeft - ystrip.offsetLeft - (ystrip.clientWidth - b.offsetWidth) / 2; });
  ystrip.classList.toggle('over', ystrip.scrollWidth > ystrip.clientWidth + 1);
  document.getElementById('yprev').disabled = year === all[0];
  document.getElementById('ynext').disabled = year === all[all.length - 1];
  viewseg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === view)));
  if (O.status === 'error' || Y.status === 'error') { el.classList.remove('dash-skeleton'); fail(el); return; }
  if (O.status !== 'ok' || Y.status !== 'ok') { el.replaceChildren(); el.classList.add('dash-skeleton'); return; }
  el.classList.remove('dash-skeleton');
  el.replaceChildren();
  const direct = new Map(Y.data.filter(r => Number(r.year) === year).map(r => [r.code, Number(r.eur)]));
  const val = new Map([...new Set([...direct.keys(), ...impOf.keys()])].map(c => [c, (direct.get(c) || 0) + (impOf.get(c) || 0)]));

  const nameOf = new Map(Y.data.map(r => [r.code, r.country]));
  if (I.status === 'ok') I.data.forEach(r => { if (!nameOf.has(r.code)) nameOf.set(r.code, r.country); });
  // cells can arrive as text, so parse the outline geometry if needed
  const geomOf = r => {
    let g = r.geom !== undefined ? r.geom : r.geometry;
    if (typeof g === 'string') { try { g = JSON.parse(g); } catch (e) { g = null; } }
    if (!g && r['geometry.type']) {
      let c = r['geometry.coordinates'];
      if (typeof c === 'string') { try { c = JSON.parse(c); } catch (e) { c = null; } }
      g = { type: r['geometry.type'], coordinates: c };
    }
    return g && Array.isArray(g.coordinates) ? g : null;
  };
  const feats = O.data.map(r => ({ type: 'Feature', id: r.code, properties: { name: r.name }, geometry: geomOf(r) })).filter(f => f.geometry);
  if (!feats.length) { fail(el); return; }
  const W = el.clientWidth || 600, H = Math.round(W * (view === 'World' ? 0.5 : 0.62));
  el.style.minHeight = H + 'px';
  // Natural Earth projection, computed by hand (this page's d3 has no geo module)
  const ne = (lon, lat) => {
    const l = lon * Math.PI / 180, f = lat * Math.PI / 180, f2 = f * f, f4 = f2 * f2;
    return [l * (0.8707 - 0.131979 * f2 + f4 * (-0.013791 + f4 * (0.003971 * f2 - 0.001529 * f4))),
      -f * (1.007226 + f2 * (0.015085 + f4 * (-0.044475 + 0.028874 * f2 - 0.005916 * f4)))];
  };
  const rings = g => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  const grow = ([x, y]) => { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; };
  if (VIEWS[view]) {
    const [[x0, y0], [x1, y1]] = VIEWS[view];
    for (let i = 0; i <= 10; i++) { const t = x0 + (x1 - x0) * i / 10, u = y0 + (y1 - y0) * i / 10; grow(ne(t, y0)); grow(ne(t, y1)); grow(ne(x0, u)); grow(ne(x1, u)); }
  } else {
    feats.forEach(ft => rings(ft.geometry).forEach(r => r.forEach(pt => grow(ne(pt[0], pt[1])))));
  }
  const k = Math.min((W - 8) / (bx1 - bx0), (H - 8) / (by1 - by0));
  const tx = (W - k * (bx1 - bx0)) / 2 - k * bx0, ty = (H - k * (by1 - by0)) / 2 - k * by0;
  const path = ft => rings(ft.geometry).map(r => 'M' + r.map(pt => { const [x, y] = ne(pt[0], pt[1]); return (k * x + tx).toFixed(1) + ',' + (k * y + ty).toFixed(1); }).join('L') + 'Z').join('');
  const vals = [...val.entries()].filter(([c, v]) => v > 0 && c !== 'IE').map(([, v]) => v);
  const lo = d3.min(vals) || 1, hi = d3.max(vals) || 1;
  const sc = d3.scaleLog([Math.max(lo, 1e4), hi], [0.12, 1]).clamp(true);
  const ramp = d3.interpolateRgb(computed('var(--color-bg)'), '#0b7a52');
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`).style('display', 'block');
  svg.append('defs').append('clipPath').attr('id', 'ia-clip').append('rect').attr('width', W).attr('height', H);
  const g = svg.append('g').attr('clip-path', 'url(#ia-clip)');
  g.selectAll('path').data(feats).join('path')
    .attr('class', d => 'c' + (d.id === sel ? ' sel' : '')).attr('fill-rule', 'evenodd')
    .attr('d', path)
    .attr('fill', d => d.id === 'IE' && val.get('IE') > 0 ? '#c99a2e' : val.get(d.id) > 0 ? ramp(sc(val.get(d.id))) : 'var(--cds-chart-grid)')
    .on('mousemove', (ev, d) => {
      const dv = direct.get(d.id) || 0, iv = impOf.get(d.id) || 0;
      const lines = [['t', nameOf.get(d.id) || d.properties.name]];
      if (!(dv > 0) && !(iv > 0)) lines.push(['', 'No spending recorded in ' + year]);
      else if (mode === 'imputed') lines.push(['', 'Direct: ' + fmtM(dv)], ['', 'Imputed: ' + fmtM(iv)], ['t', 'Total ' + fmtM(dv + iv) + ' in ' + year]);
      else lines.push(['', fmtM(dv) + ' in ' + year]);
      showTip(ev, lines);
    })
    .on('mouseleave', hideTip)
    .on('click', (ev, d) => { hideTip(); select(d.id); });
  g.selectAll('path.sel').raise();
  document.getElementById('lg-ie').hidden = !(val.get('IE') > 0);
  document.getElementById('map-note').textContent = (mode === 'imputed' ? 'Direct spending plus Ireland\'s imputed share of multilateral spending, ' + (window.IA.impMethod() === 'agency' ? 'from each agency\'s own spending' : 'from the OECD\'s figures') + ' (see Caveats). ' : 'Direct country-allocated spending. ') + 'Click a country for its breakdown; small island states are in the table below.';
  document.getElementById('lg-min').textContent = fmtM(Math.max(lo, 1e4));
  document.getElementById('lg-max').textContent = fmtM(hi);
  document.getElementById('lg-ramp').style.background = `linear-gradient(90deg, ${ramp(0.12)}, ${ramp(1)})`;
}
dash.onData(drawMap);
})();

(() => {
const { fmtM: fM, fmtPct, fail: failP, vbars, hbars } = window.IA;
// direct spend (solid) with Ireland's imputed share of multilateral spending stacked on top (hatched)
function stackbars(el, rows, py) {
  el.replaceChildren();
  const W = el.clientWidth || 320, H = 160, m = { t: 20, r: 6, b: 24, l: 6 };
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
  const pid = 'ia-hatch-' + Math.random().toString(36).slice(2, 7);
  const pat = svg.append('defs').append('pattern').attr('id', pid).attr('width', 5).attr('height', 5).attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
  pat.append('rect').attr('width', 5).attr('height', 5).attr('fill', '#c99a2e').attr('opacity', 0.18);
  pat.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 5).attr('stroke', '#c99a2e').attr('stroke-width', 2.2);
  const x = d3.scaleBand(rows.map(d => d.year), [m.l, W - m.r]).padding(0.25);
  const y = d3.scaleLinear([0, (d3.max(rows, d => d.eur + d.imp) || 1) * 1.15], [H - m.b, m.t]);
  const bw = Math.min(32, x.bandwidth());
  const g = svg.append('g');
  rows.forEach(d => {
    const bx = x(d.year) + (x.bandwidth() - bw) / 2, grp = g.append('g');
    grp.append('rect').attr('x', bx).attr('width', bw).attr('y', y(d.eur)).attr('height', Math.max(0, y(0) - y(d.eur))).attr('rx', 2).attr('fill', d.year === py ? '#7fbf9f' : '#169b62');
    if (d.imp > 0) grp.append('rect').attr('x', bx).attr('width', bw).attr('y', y(d.eur + d.imp)).attr('height', Math.max(0, y(d.eur) - y(d.eur + d.imp))).attr('rx', 2)
      .attr('fill', `url(#${pid})`).attr('stroke', '#c99a2e').attr('stroke-width', 0.8);
    grp.append('rect').attr('x', x(d.year)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.t - m.b).attr('fill', 'transparent')
      .on('mousemove', ev => window.IA.showTip(ev, [['t', window.IA.ylab(d.year)], ['', 'Direct: ' + fM(d.eur), '#169b62'], ['', 'Imputed: ' + fM(d.imp), '#c99a2e'], ['t', 'Total ' + fM(d.eur + d.imp)]]))
      .on('mouseleave', window.IA.hideTip);
  });
  const every = Math.ceil(rows.length / Math.max(1, Math.floor(W / 44)));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickSizeOuter(0).tickValues(rows.map(d => d.year).filter((v, i) => (rows.length - 1 - i) % every === 0)).tickFormat(v => "'" + String(v).slice(2)))
    .call(window.IA.cleanAxis);
}
dash.onData(() => {
  const Y = window.IA.D('country_years'), S = window.IA.D('country_sectors'), CH = window.IA.D('country_change'), IMP = window.IA.imp();
  const p = dash.params(), code = p.country;
  const all = window.IA.yearsAll(), year = all.includes(Number(p.year)) ? Number(p.year) : window.IA.fullYear();
  const rg = window.IA.range(), fw = window.IA.fund(), py = window.IA.partialYear();
  const nameEl = document.getElementById('p-name');
  const yval = document.getElementById('p-yval'), chg = document.getElementById('p-chg');
  const tr = document.getElementById('c-ptrend'), sc = document.getElementById('c-psec');
  document.getElementById('p-ylab').textContent = year === py ? year + ' to date' : String(year || '—');
  document.getElementById('p-clab').textContent = 'Change on ' + (year - 1);
  document.querySelectorAll('#p-trend-h .grange').forEach(e => { e.textContent = rg.from === null ? '—' : rg.from + '–' + rg.to; });
  yval.setAttribute('data-where', `code=${encodeURIComponent(code || '')}&year=${year}&funding=${fw}`);
  const ival = document.getElementById('p-ival'), showImp = window.IA.impOn() && code !== 'IE';
  ival.parentElement.hidden = !showImp;
  document.querySelector('#panel .pfig').classList.toggle('three', showImp);
  document.getElementById('p-leg').hidden = !showImp;
  const impRows = IMP.status === 'ok' ? IMP.data.filter(r => r.code === code) : [];
  const impBy = new Map(impRows.map(r => [Number(r.year), Number(r.eur)]));
  const impRow = impRows.find(r => Number(r.year) === year);
  ival.setAttribute('data-where', `code=${encodeURIComponent(code || '')}&year=${year}`);
  ival.textContent = IMP.status === 'ok' ? fM(impBy.get(year) || 0) : '—';
  document.getElementById('p-ilab').textContent = window.IA.impMethod() === 'agency' ? 'Imputed (agency spending)' : impRow && /Estimate/.test(impRow.method) ? 'Imputed (OECD, estimate)' : 'Imputed (OECD figures)';
  const pnote = document.getElementById('p-note');
  pnote.hidden = code !== 'IE';
  pnote.textContent = code === 'IE' ? 'The cost of supporting refugees in their first year in Ireland, which OECD rules count as ODA. It is spent in Ireland, so it is shown here rather than spread across other countries.' : '';
  chg.setAttribute('data-where', `code=${encodeURIComponent(code || '')}&year=${year}&funding=${fw}`);
  if (Y.status === 'ok') {
    const rows = Y.data.filter(r => r.code === code);
    const name = rows.length ? rows[0].country : (code ? code : '—');
    const span = all.length ? all[0] + '–' + all[all.length - 1] : '';
    const iname = impRows.length ? impRows[0].country : null;
    nameEl.textContent = rows.length ? name + (fw === 'all' ? '' : ' · ' + window.IA.fundName(fw))
      : (showImp && iname ? iname + ' · imputed only' : (code ? name + ' · no ' + (fw === 'all' ? '' : window.IA.fundName(fw) + ' ') + 'spending recorded ' + span : 'Click a country'));
    const byYear = new Map(rows.map(r => [Number(r.year), Number(r.eur)]));
    yval.textContent = fM(byYear.get(year) || 0);
    tr.classList.remove('dash-skeleton');
    if (rows.length || (showImp && impRows.length)) {
      if (showImp) stackbars(tr, rg.ys.map(y => ({ year: y, eur: byYear.get(y) || 0, imp: impBy.get(y) || 0 })), py);
      else vbars(tr, rg.ys.map(y => ({ year: y, eur: byYear.get(y) || 0 })), { height: 150, muted: d => d.year === py, label: v => window.IA.fmtS(v) });
    } else tr.replaceChildren();
  } else if (Y.status === 'error') { failP(tr); yval.textContent = '—'; }
  else { tr.replaceChildren(); tr.classList.add('dash-skeleton'); yval.textContent = '—'; }
  if (CH.status === 'ok') {
    const r = CH.data.find(x => x.code === code && Number(x.year) === year);
    chg.classList.remove('up', 'down');
    if (r) { chg.textContent = fmtPct(r.change); chg.classList.add(r.change >= 0 ? 'up' : 'down'); }
    else chg.textContent = '—';
  } else chg.textContent = '—';
  if (S.status === 'ok') {
    sc.classList.remove('dash-skeleton');
    // older bundles have one year of country sectors and no year column
    const hasY = S.data.some(r => r.year !== undefined && r.year !== '');
    const sy = hasY ? year : window.IA.fullYear();
    document.getElementById('p-sec-h').textContent = 'By sector · ' + window.IA.ylab(sy);
    const rows = S.data.filter(r => r.code === code && (!hasY || Number(r.year) === year)).map(r => ({ label: r.sector, a: Number(r.eur) })).sort((a, b) => b.a - a.a);
    if (rows.length) { sc.style.minHeight = ''; hbars(sc, rows, [{ key: 'a', name: window.IA.ylab(sy), color: '#169b62' }], {}); }
    else { sc.replaceChildren(); const d = document.createElement('div'); d.className = 'empty'; d.textContent = 'No country-allocated spending in ' + sy + '.'; sc.appendChild(d); }
  } else if (S.status === 'error') { failP(sc); }
  else { sc.replaceChildren(); sc.classList.add('dash-skeleton'); }
});
})();

(() => {
const { fmtM: fm2, fmtS: fs2, fmtPct: fp2, hbars: hb2, fail: f2, goMap: gm2, showTip: st2, hideTip: ht2, cleanAxis: ca2 } = window.IA;
const C_TO = '#169b62', C_FROM = '#c99a2e';
function legend(el, series) {
  el.replaceChildren();
  series.forEach(s => { const sp = document.createElement('span'); sp.style.setProperty('--sw', s.color); sp.textContent = s.name; el.appendChild(sp); });
}

// trend chart over the chosen range; with all ODA shown, each bar is split:
// Irish Aid (Vote 27) solid, other departments & EU lighter
let gapYears = new Set();
function drawTrend(el, rows) {
  el.replaceChildren();
  const W = el.clientWidth || 360, H = 250, m = { t: 22, r: 6, b: 26, l: 6 };
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
  const x = d3.scaleBand(rows.map(d => d.year), [m.l, W - m.r]).padding(rows.length > 8 ? 0.18 : 0.28);
  const y = d3.scaleLinear([0, (d3.max(rows, d => d.eur) || 1) * 1.15], [H - m.b, m.t]);
  const bw = Math.min(56, x.bandwidth());
  const py = window.IA.partialYear();
  const g = svg.append('g');
  rows.forEach(d => {
    const grp = g.append('g');
    const fill = d.year === py ? '#7fbf9f' : C_TO;
    const bx = x(d.year) + (x.bandwidth() - bw) / 2;
    grp.append('rect').attr('x', x(d.year)).attr('y', m.t).attr('width', x.bandwidth()).attr('height', H - m.b - m.t).attr('fill', 'transparent');
    if (d.v27 !== undefined) {
      grp.append('rect').attr('x', bx).attr('width', bw).attr('y', y(d.eur)).attr('height', y(0) - y(d.eur)).attr('rx', 3).attr('fill', fill).attr('opacity', 0.38);
      grp.append('rect').attr('x', bx).attr('width', bw).attr('y', y(d.v27)).attr('height', y(0) - y(d.v27)).attr('rx', 3).attr('fill', fill);
    } else {
      grp.append('rect').attr('x', bx).attr('width', bw).attr('y', y(d.eur)).attr('height', y(0) - y(d.eur)).attr('rx', 3).attr('fill', fill);
    }
    grp.append('text').attr('class', 'v').attr('x', x(d.year) + x.bandwidth() / 2).attr('y', y(d.eur) - 6).attr('text-anchor', 'middle')
      .attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--cds-font-size-caption)').text(fs2(d.eur));
    const split = d.v27 !== undefined ? [['', 'Irish Aid (Vote 27): ' + fm2(d.v27)], ['', 'Other departments & EU: ' + fm2(d.eur - d.v27)]] : [];
    grp.on('mousemove', ev => st2(ev, [['t', window.IA.ylab(d.year)], ['', fm2(d.eur)]].concat(split, d.note ? [['t', d.note]] : []))).on('mouseleave', ht2);
  });
  // drop the value labels when they would overlap
  let ok = true; g.selectAll('text.v').each(function () { if (this.getComputedTextLength() > x.step() - 2) ok = false; });
  if (!ok) g.selectAll('text.v').remove();
  const every = Math.ceil(rows.length / Math.max(1, Math.floor(W / 46)));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickSizeOuter(0).tickValues(rows.map(d => d.year).filter((v, i) => (rows.length - 1 - i) % every === 0)).tickFormat(y => window.IA.ylab(y) + (gapYears.has(y) ? '†' : '')))
    .call(ca2);
}

let sortKey = null, sortDir = -1;
function drawTable() {
  const C = window.IA.D('countries');
  const { from, to } = window.IA.range();
  const tbl = document.getElementById('t-countries');
  const head = tbl.querySelector('thead tr');
  head.replaceChildren();
  if (from === null) return;
  const one = from === to;
  const IMPD = window.IA.imp(), showImp = window.IA.impOn() && IMPD.status === 'ok';
  const impTo = new Map(showImp ? IMPD.data.filter(r => Number(r.year) === to).map(r => [r.code, Number(r.eur)]) : []);
  const cols = [['code', 'Code', 'code opt', 'code'], ['country', 'Country', '', 'country'], ['to', window.IA.ylab(to), 'n', 'eur_' + to]]
    .concat(showImp ? [['imp', 'Imputed ' + window.IA.ylab(to), 'n imp', null]] : [])
    .concat(one ? [] : [['from', window.IA.ylab(from), 'n opt', 'eur_' + from], ['chg', 'Change', 'n opt2', null], ['sum', 'Total ' + from + '–' + to, 'n opt', null]]);
  const sk = cols.some(c => c[0] === sortKey) ? sortKey : 'to';
  cols.forEach(([k, label, cls, field]) => {
    const th = document.createElement('th'); if (cls) th.className = cls;
    if (field) th.setAttribute('data-field', field);
    if (k === sk) th.setAttribute('aria-sort', sortDir < 0 ? 'descending' : 'ascending');
    const b = document.createElement('button'); b.textContent = label;
    b.addEventListener('click', () => { sortDir = (k === sk) ? -sortDir : (k === 'code' || k === 'country' ? 1 : -1); sortKey = k; drawTable(); });
    th.appendChild(b); head.appendChild(th);
  });
  const tb = tbl.querySelector('tbody');
  tb.replaceChildren();
  if (C.status !== 'ok') return;
  const sel = dash.params().country;
  const q = document.getElementById('q').value.trim().toLowerCase();
  const span = Object.keys(C.data[0] || {}).filter(k => /^eur_\d{4}$/.test(k)).map(k => Number(k.slice(4))).filter(y => y >= from && y <= to);
  const rows = C.data.map(r => {
    const a = Number(r['eur_' + to]) || 0, b = Number(r['eur_' + from]) || 0;
    return { r, to: a, from: b, imp: impTo.get(r.code) || 0, chg: b > 0 ? (a - b) / b : (a > 0 ? Infinity : 0), sum: d3.sum(span, y => Number(r['eur_' + y]) || 0) };
  }).filter(o => o.sum > 0 && (!q || o.r.country.toLowerCase().includes(q) || o.r.code.toLowerCase().includes(q)));
  rows.sort((a, b) => (sk === 'code' || sk === 'country') ? sortDir * String(a.r[sk]).localeCompare(String(b.r[sk])) : sortDir * ((a[sk] === Infinity ? 1e18 : a[sk]) - (b[sk] === Infinity ? 1e18 : b[sk])));
  rows.forEach(o => {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(o.r.code) + ',' + encodeURIComponent(o.r.funding);
    tr.dataset.code = o.r.code;
    if (o.r.code === sel) tr.className = 'sel';
    const cells = [['code opt', o.r.code], ['', o.r.country], ['n', fm2(o.to)]].concat(showImp ? [['n imp', o.r.code === 'IE' ? '—' : fm2(o.imp)]] : [])
      .concat(one ? [] : [['n opt', fm2(o.from)], ['n opt2', o.chg === Infinity ? 'new' : (o.from > 0 ? fp2(o.chg) : '—')], ['n opt', fm2(o.sum)]]);
    cells.forEach(([c, t]) => { const td = document.createElement('td'); if (c) td.className = c; td.textContent = t; tr.appendChild(td); });
    tb.appendChild(tr);
  });
}
document.querySelector('#t-countries tbody').addEventListener('click', ev => { const tr = ev.target.closest('tr[data-code]'); if (tr) gm2(tr.dataset.code); });
document.getElementById('q').addEventListener('input', drawTable);

dash.onData(() => {
  const rg = window.IA.range(), { from, to } = rg, one = from === to, ylab = window.IA.ylab, py = window.IA.partialYear();
  document.querySelectorAll('.gy').forEach(e => { e.textContent = to === null ? '—' : ylab(to); });
  document.querySelectorAll('.gspan').forEach(e => { e.textContent = to === null ? '—' : (one ? ylab(to) : ylab(to) + ' vs ' + ylab(from)); });
  document.querySelectorAll('.grange').forEach(e => { e.textContent = to === null ? '—' : (one ? ylab(to) : from + '–' + ylab(to)); });
  document.querySelectorAll('.pnote').forEach(e => { e.textContent = py ? '*' + py + ' reflects data published to date.' : ''; });
  const gp = document.getElementById('g-partial');
  gp.textContent = py ? py + ' figures may be incomplete.' : ''; gp.hidden = !(py && rg.ys.includes(py));
  const T = window.IA.D('totals'), C = window.IA.D('countries'), S = window.IA.D('sectors');
  const F = window.IA.fund(), fname = window.IA.fundName(F);
  document.getElementById('five-h').textContent = F === 'all' ? 'Total ODA' : fname;
  document.getElementById('k-total-lab').textContent = F === 'all' ? 'Total ODA reported' : F === 'v27' ? 'Irish Aid (Vote 27)' : 'Other departments & EU';
  document.getElementById('tk-pre').textContent = F === 'all' ? 'Ireland reported' : F === 'v27' ? 'Irish Aid (Vote 27) spent' : 'Other departments and the EU budget share accounted for';
  document.getElementById('tk-post').textContent = F === 'all' ? 'in ODA for' : F === 'v27' ? 'in' : 'of Ireland\'s ODA in';
  document.getElementById('k-hum-sub').textContent = F === 'all' ? 'of all ODA that year, incl. food aid' : 'of this spending that year, incl. food aid';
  document.getElementById('sec-note').textContent = F === 'v27'
    ? 'Grouped from OECD DAC sector codes. "Unallocated" here is mainly Irish Aid\'s core contributions to the UN and other multilaterals.'
    : F === 'other' ? 'Grouped from OECD DAC sector codes. Most of this is the EU budget share, refugees hosted in Ireland and contributions to development banks.'
    : 'Grouped from OECD DAC sector codes. "Unallocated" is mainly Ireland\'s share of the EU budget and core contributions to multilaterals.';
  const keys = document.getElementById('five-keys'); keys.replaceChildren();
  if (F === 'all') [['Irish Aid (Vote 27)', 1], ['Other departments & EU', 0.38]].forEach(([t, op]) => { const s = document.createElement('span'); s.style.setProperty('--sw', C_TO); s.style.setProperty('--op', op); s.textContent = t; keys.appendChild(s); });

  const ch = window.IA.D('total_change'), cc = window.IA.D('country_count'), hs = window.IA.D('humanitarian_share');
  const set = (id, text, cls) => { const el = document.getElementById(id); el.classList.remove('dash-skeleton', 'up', 'down'); if (cls) el.classList.add(cls); el.textContent = text; };
  const where = (id, w) => document.getElementById(id).setAttribute('data-where', w);
  if (to !== null) ['k-total', 'tk-total', 'k-change', 'k-count', 'k-hum'].forEach(id => where(id, 'year=' + to + '&funding=' + F));
  // the small line under each tile gives the first year of the range, so the change over the period is visible
  const more = (id, text) => { const el = document.getElementById(id); el.textContent = one ? '' : text; el.hidden = one || !text; };
  const tot = new Map(T.status === 'ok' ? T.data.map(r => [Number(r.year), Number(r.eur)]) : []);

  const c5 = document.getElementById('c-five');
  if (T.status === 'ok' && to !== null) {
    c5.classList.remove('dash-skeleton');
    const raw = dash.data('totals');
    gapYears = new Set((raw.status === 'ok' ? raw.data : []).filter(r => r.funding === 'all' && /^(Data gap|Gap filled)/.test(r.note || '')).map(r => Number(r.year)));
    const gn = document.getElementById('gap-note'), gaps = [...gapYears].filter(y => rg.ys.includes(y)).sort();
    gn.hidden = !gaps.length;
    gn.replaceChildren();
    if (gaps.length) {
      gn.append('† ' + gaps.join(' and ') + ': the published data was incomplete, so figures from the annual report have been added. ');
      const a = document.createElement('a'); a.href = '#cv-gaps'; a.textContent = 'See the caveats';
      a.addEventListener('click', ev => { ev.preventDefault(); dash.setParams({ page: 'caveats' }); dash.setLink('caveats'); setTimeout(() => document.getElementById('cv-gaps').scrollIntoView({ block: 'start' }), 80); });
      gn.append(a);
    }
    const v27 = new Map(raw.status === 'ok' ? raw.data.filter(r => r.funding === 'v27').map(r => [Number(r.year), Number(r.eur)]) : []);
    drawTrend(c5, T.data.map(r => ({ year: Number(r.year), eur: Number(r.eur), note: r.note, v27: F === 'all' && v27.has(Number(r.year)) ? v27.get(Number(r.year)) : undefined }))
      .filter(r => rg.ys.includes(r.year)).sort((a, b) => a.year - b.year));
    set('k-total', fm2(tot.get(to))); set('tk-total', fm2(tot.get(to)));
    const a = tot.get(to), b = tot.get(from);
    more('k-total-more', ylab(from) + ': ' + fm2(b) + (b ? ' · ' + fp2((a - b) / b) + ' over the period' : ''));
  } else if (T.status === 'error') { c5.classList.remove('dash-skeleton'); f2(c5); set('k-total', '—'); set('tk-total', '—'); }
  else { c5.replaceChildren(); c5.classList.add('dash-skeleton'); }

  const chr = ch.status === 'ok' ? ch.data.find(r => Number(r.year) === to) : null;
  if (chr) set('k-change', fp2(chr.change) + ' vs ' + (to - 1), chr.change >= 0 ? 'up' : 'down'); else set('k-change', '—');
  const ccm = new Map(cc.status === 'ok' ? cc.data.map(r => [Number(r.year), r.count]) : []);
  set('k-count', ccm.has(to) ? d3.format(',')(ccm.get(to)) : '—');
  more('k-count-more', ccm.has(from) ? ylab(from) + ': ' + d3.format(',')(ccm.get(from)) : '');
  const hsm = new Map(hs.status === 'ok' ? hs.data.map(r => [Number(r.year), r.share]) : []);
  set('k-hum', hsm.has(to) ? d3.format('.1%')(hsm.get(to)) : '—');
  more('k-hum-more', hsm.has(from) ? ylab(from) + ': ' + d3.format('.1%')(hsm.get(from)) : '');

  if (C.status === 'ok' && to !== null) {
    const topOf = y => [...C.data].filter(r => r.code !== 'IE').sort((a, b) => (Number(b['eur_' + y]) || 0) - (Number(a['eur_' + y]) || 0))[0];
    const top = topOf(to);
    ['k-top', 'k-topv'].forEach(id => where(id, 'code=' + top.code + '&funding=' + F));
    document.getElementById('k-topv').setAttribute('data-field', 'eur_' + to);
    set('k-top', top.country); set('k-topv', fm2(Number(top['eur_' + to]) || 0));
    const tf = topOf(from);
    more('k-top-more', tf && Number(tf['eur_' + from]) > 0 ? ylab(from) + ': ' + tf.country : '');
  } else { set('k-top', '—'); set('k-topv', '—'); }

  const series = to === null ? [] : [{ key: 'y' + to, name: ylab(to), color: C_TO }].concat(one ? [] : [{ key: 'y' + from, name: ylab(from), color: C_FROM }]);
  const pair = one ? [to] : [to, from];
  ['g-legend-sec', 'g-legend-top', 'g-legend-ch'].forEach(id => legend(document.getElementById(id), series));

  const csec = document.getElementById('c-sec');
  if (S.status === 'ok' && to !== null) {
    csec.classList.remove('dash-skeleton');
    const by = {};
    S.data.filter(r => pair.includes(Number(r.year))).forEach(r => { (by[r.sector] = by[r.sector] || { label: r.sector })['y' + r.year] = Number(r.eur); });
    const rows = Object.values(by).map(r => { pair.forEach(y => { r['y' + y] = r['y' + y] || 0; }); return r; }).sort((a, b) => b['y' + to] - a['y' + to]);
    hb2(csec, rows, series, {});
  } else if (S.status === 'error') { csec.classList.remove('dash-skeleton'); f2(csec); }
  else { csec.replaceChildren(); csec.classList.add('dash-skeleton'); }

  const ctop = document.getElementById('c-top');
  if (C.status === 'ok' && to !== null) {
    ctop.classList.remove('dash-skeleton');
    const rows = C.data.map(r => { const o = { code: r.code, label: r.country }; pair.forEach(y => { o['y' + y] = Number(r['eur_' + y]) || 0; }); return o; })
      .filter(r => r['y' + to] > 0 && r.code !== 'IE').sort((p, q) => q['y' + to] - p['y' + to]).slice(0, 15);
    hb2(ctop, rows, series, { onClick: r => gm2(r.code) });
  } else if (C.status === 'error') { ctop.classList.remove('dash-skeleton'); f2(ctop); }
  else { ctop.replaceChildren(); ctop.classList.add('dash-skeleton'); }

  const cch = document.getElementById('c-ch'), CHN = window.IA.D('channels');
  if (CHN.status === 'ok' && to !== null) {
    cch.classList.remove('dash-skeleton');
    const by = {};
    CHN.data.filter(r => pair.includes(Number(r.year))).forEach(r => { (by[r.channel] = by[r.channel] || { label: r.channel, f: r.funding })['y' + r.year] = Number(r.eur); });
    const rows = Object.values(by).map(r => { pair.forEach(y => { r['y' + y] = r['y' + y] || 0; }); return r; })
      .filter(r => F === 'all' || r.f === F).sort((a, b) => b['y' + to] - a['y' + to]);
    hb2(cch, rows, series, {});
  } else if (CHN.status === 'error') { cch.classList.remove('dash-skeleton'); f2(cch); }
  else { cch.replaceChildren(); cch.classList.add('dash-skeleton'); }

  drawTable();
});
})();

(() => {
const { fmtM: fmG } = window.IA;
// the line under a grant's description: what it is, its identifier and where to read the full record
window.IA.grantMeta = (meta, r, lead) => {
  if (window.IA.src() === 'crs') {
    meta.append(lead + (r.id ? ' · OECD CRS record ' + r.id : '') + (r.gender && r.gender !== 'Not screened' ? ' · Gender marker: ' + r.gender.toLowerCase() : ''));
    return;
  }
  const aid = 'XM-DAC-21-1-' + r.id;
  meta.append(lead + ' · Activity ' + aid + ' · ');
  const link = document.createElement('a'); link.href = 'https://d-portal.org/ctrack.html#view=act&aid=' + encodeURIComponent(aid); link.target = '_blank'; link.rel = 'noopener'; link.textContent = 'full record on d-portal';
  meta.appendChild(link);
};
const gOpen = new Set();
let gBy = 'category';
let gTouched = false;
const fmtEur = d3.format(',');
const gExp = new Set();
function drawGrants() {
  const G = window.IA.D('grants'), Y = window.IA.D('country_years'), GT = dash.data(window.IA.sid('grant_text'));
  const desc = new Map(GT.status === 'ok' ? GT.data.map(r => [r.id, r.description]) : []);
  const crsG = window.IA.src() === 'crs';
  const body = document.getElementById('g-body');
  const code = dash.params().country;
  const q = document.getElementById('gq').value.trim().toLowerCase();
  if (G.status === 'error') { body.classList.remove('dash-skeleton'); window.IA.fail(body); return; }
  if (G.status !== 'ok') { body.replaceChildren(); body.classList.add('dash-skeleton'); return; }
  body.classList.remove('dash-skeleton');
  body.replaceChildren();
  const name = (Y.status === 'ok' && (Y.data.find(r => r.code === code) || {}).country) || code || '';
  // grants follow the year chosen on the map; older bundles carry one year and no year column
  const hasY = G.data.some(r => r.year !== undefined && r.year !== '');
  const yr = window.IA.mapYear(), have = hasY || yr === window.IA.fullYear();
  const yl = window.IA.ylab(yr);
  const all = have ? G.data.filter(r => r.code === code && (!hasY || Number(r.year) === yr)).map(r => ({ ...r, eur: Number(r.eur), desc: desc.get(crsG ? r.tid : r.id) || '' })) : [];
  const rows = all.filter(r => !q || [r.title, r.category, r.recipient || '', r.desc].some(t => t.toLowerCase().includes(q)));
  const gf = window.IA.fund();
  document.getElementById('g-title').textContent = (name ? 'Grants in ' + name + ' · ' + yl : 'Grants · ' + yl) + (gf === 'all' ? '' : ' · ' + window.IA.fundName(gf));
  const total = d3.sum(all, r => r.eur);
  document.getElementById('g-sub').textContent = all.length
    ? all.length + ' grant lines totalling ' + fmG(total) + ', grouped by ' + (gBy === 'recipient' ? 'recipient' : 'sector') + '. Tap a grant to read its description; change the year on the map.'
    : 'Click a country on the map to list its grants; change the year on the map.';
  if (!rows.length) {
    const d = document.createElement('div'); d.className = 'ia-gempty';
    d.textContent = !have ? 'Grant details for ' + yr + ' are not loaded in this version yet.'
      : all.length ? 'No grants match your search.' : (code ? 'No country-allocated grants recorded for ' + name + ' in ' + yr + '.' : 'Click a country on the map.');
    body.appendChild(d); return;
  }
  const groups = d3.rollups(rows, v => v.sort((a, b) => b.eur - a.eur), r => gBy === 'recipient' ? r.recipient : r.category)
    .map(([cat, list]) => ({ cat, list, sum: d3.sum(list, r => r.eur) }))
    .sort((a, b) => b.sum - a.sum);
  if (!gTouched) gOpen.clear();
  groups.forEach(g => {
    const det = document.createElement('details');
    det.className = 'ia-gcat';
    if (gOpen.has(g.cat) || q) det.open = true;
    det.addEventListener('toggle', () => { gTouched = true; det.open ? gOpen.add(g.cat) : gOpen.delete(g.cat); });
    const sum = document.createElement('summary');
    const cn = document.createElement('span'); cn.className = 'cn'; cn.textContent = g.cat;
    const ct = document.createElement('span'); ct.className = 'ct';
    ct.textContent = g.list.length + (g.list.length === 1 ? ' grant · ' : ' grants · ') + fmG(g.sum);
    sum.append(cn, ct);
    det.appendChild(sum);
    const t = document.createElement('table');
    t.setAttribute('data-source', window.IA.sid('grants'));
    t.setAttribute('data-row-key', 'key');
    const th = document.createElement('thead'); const hr = document.createElement('tr');
    [['title', 'Grant', ''], [gBy === 'recipient' ? 'category' : 'recipient', gBy === 'recipient' ? 'Sector' : 'Recipient', 'rc'], ['eur', yl, 'n']].forEach(([f, label, cls]) => {
      const c = document.createElement('th'); c.setAttribute('data-field', f); if (cls) c.className = cls; c.textContent = label; hr.appendChild(c);
    });
    th.appendChild(hr); t.appendChild(th);
    const tb = document.createElement('tbody');
    g.list.forEach(r => {
      const tr = document.createElement('tr'); tr.dataset.key = r.key; tr.className = 'g'; tr.tabIndex = 0;
      tr.setAttribute('aria-expanded', String(gExp.has(r.key)));
      const a = document.createElement('td'); a.className = 't'; a.textContent = r.title;
      const c = document.createElement('td'); c.className = 'rc'; c.textContent = gBy === 'recipient' ? r.category : r.recipient;
      const b = document.createElement('td'); b.className = 'n'; b.textContent = fmG(r.eur);
      tr.append(a, c, b); tb.appendChild(tr);
      // the description row, shown when the grant is tapped
      const dr = document.createElement('tr'); dr.className = 'gd'; dr.dataset.key = r.key; dr.hidden = !gExp.has(r.key);
      const dc = document.createElement('td'); dc.colSpan = 3;
      const p = document.createElement('span');
      if (r.desc) p.textContent = r.desc; else { p.className = 'ia-gd-none'; p.textContent = 'No description published beyond the title.'; }
      const meta = document.createElement('span'); meta.className = 'ia-gd-meta';
      window.IA.grantMeta(meta, r, gBy === 'recipient' ? 'Sector: ' + r.category : (crsG ? 'Partner type: ' : 'Recipient: ') + (r.recipient || 'not published'));
      dc.append(p, meta); dr.appendChild(dc);
      if (gExp.has(r.key)) tr.classList.add('open');
      const toggle = () => { const on = dr.hidden; dr.hidden = !on; tr.classList.toggle('open', on); tr.setAttribute('aria-expanded', String(on)); on ? gExp.add(r.key) : gExp.delete(r.key); };
      tr.addEventListener('click', toggle);
      tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
      tb.appendChild(dr);
    });
    t.appendChild(tb); det.appendChild(t); body.appendChild(det);
  });
}
let gLast = null;
[['g-by-cat', 'category'], ['g-by-rec', 'recipient']].forEach(([id, v]) => document.getElementById(id).addEventListener('click', () => {
  gBy = v; gTouched = false;
  document.getElementById('g-by-cat').setAttribute('aria-pressed', String(v === 'category'));
  document.getElementById('g-by-rec').setAttribute('aria-pressed', String(v === 'recipient'));
  drawGrants();
}));
document.getElementById('gq').addEventListener('input', drawGrants);
document.getElementById('g-open').addEventListener('click', () => { gTouched = true; document.querySelectorAll('#g-body details').forEach(d => { d.open = true; }); });
document.getElementById('g-close').addEventListener('click', () => { gTouched = true; document.querySelectorAll('#g-body details').forEach(d => { d.open = false; }); });
dash.onData(() => {
  const code = dash.params().country + '|' + window.IA.mapYear();
  if (code !== gLast) { gLast = code; gTouched = false; gExp.clear(); }
  drawGrants();
});
})();

(() => {
// redraw charts at their real size whenever a section is opened
['global', 'country'].forEach(id => {
  const d = document.getElementById(id);
  d.addEventListener('toggle', () => {
    const open = ['global', 'country'].filter(k => document.getElementById(k).open).join(',');
    dash.setParams({ sections: open });
    if (d.open) dash.setLink(id);
  });
});
dash.onData(() => {
  const p = dash.params().sections;
  if (typeof p === 'string') ['global', 'country'].forEach(k => { const d = document.getElementById(k); const want = p.split(',').includes(k); if (d.open !== want) d.open = want; });
});
})();

(() => {
// sticky bar: country picker and jump links
const csel = document.getElementById('csel');
csel.addEventListener('change', () => { if (csel.value) window.IA.goMap(csel.value); });
const jump = (id, sec) => ev => { ev.preventDefault(); const d = document.getElementById(sec); if (d && !d.open) d.open = true; const el = document.getElementById(id); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); dash.setLink(id); };
document.getElementById('j-global').addEventListener('click', jump('global', 'global'));
document.getElementById('j-country').addEventListener('click', jump('country', 'country'));
dash.onData(() => {
  const Y = window.IA.D('country_years');
  if (Y.status !== 'ok') return;
  const names = [...new Map(Y.data.map(r => [r.code, r.country])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  if (csel.options.length !== names.length + 1) {
    csel.replaceChildren(new Option('Choose…', ''), ...names.map(([c, n]) => new Option(n, c)));
  }
  csel.value = dash.params().country || '';
});
})();

(() => {
// two pages: the dashboard and the plain-English caveats
const pgMain = document.getElementById('pg-main'), pgCv = document.getElementById('caveats'), pgCt = document.getElementById('contact'), pgGs = document.getElementById('grantsearch'), pgIm = document.getElementById('imputed'), pgNw = document.getElementById('news'), iaRoot = document.querySelector('.ia');
const pageNow = () => { const p = dash.params().page; return p === 'caveats' || p === 'contact' || p === 'grants' || p === 'imputed' || p === 'news' ? p : null; };
const showPage = () => {
  const p = pageNow();
  pgMain.hidden = !!p; pgCv.hidden = p !== 'caveats'; pgCt.hidden = p !== 'contact'; pgGs.hidden = p !== 'grants'; pgIm.hidden = p !== 'imputed'; pgNw.hidden = p !== 'news';
  iaRoot.classList.toggle('cv-mode', !!p && p !== 'grants' && p !== 'imputed'); iaRoot.classList.toggle('gs-mode', p === 'grants' || p === 'imputed');
  document.getElementById('j-grants').setAttribute('aria-current', p === 'grants' ? 'page' : 'false');
  document.getElementById('j-caveats').setAttribute('aria-current', p === 'caveats' ? 'page' : 'false');
  document.getElementById('j-contact').setAttribute('aria-current', p === 'contact' ? 'page' : 'false');
  document.getElementById('j-news').setAttribute('aria-current', p === 'news' ? 'page' : 'false');
  if (p === 'news') document.dispatchEvent(new Event('ia-news-shown'));
};
document.querySelectorAll('.cv-open').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); dash.setParams({ page: 'caveats' }); dash.setLink('caveats'); window.scrollTo({ top: 0 });
}));
document.querySelectorAll('.gs-open').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); dash.setParams({ page: 'grants' }); dash.setLink('grantsearch'); window.scrollTo({ top: 0 });
}));
document.querySelectorAll('.im-open').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); dash.setParams({ page: 'imputed' }); dash.setLink('imputed'); window.scrollTo({ top: 0 });
}));
if (location.hash === '#imputed') dash.setParams({ page: 'imputed' });
document.querySelectorAll('.nw-open').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); dash.setParams({ page: 'news' }); dash.setLink('news'); window.scrollTo({ top: 0 });
}));
if (location.hash === '#news') dash.setParams({ page: 'news' });
document.querySelectorAll('.ct-open').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); dash.setParams({ page: 'contact' }); dash.setLink('contact'); window.scrollTo({ top: 0 });
}));
document.querySelectorAll('.cv-back').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); dash.setParams({ page: null }); dash.setLink('global'); window.scrollTo({ top: 0 });
}));
document.querySelectorAll('.ia-cv-toc a').forEach(a => a.addEventListener('click', ev => {
  ev.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
}));
['j-global', 'j-country', 'j-themes'].forEach(id => document.getElementById(id).addEventListener('click', () => { if (pageNow()) { dash.setParams({ page: null }); } }, true));
dash.onData(showPage);
})();

(() => {
// caveats page: this viewer's totals beside Annex 3 of the annual report
dash.onData(() => {
  const O = dash.data('official'), T = dash.data('totals');
  const tb = document.querySelector('#t-compare tbody');
  if (O.status !== 'ok' || T.status !== 'ok') { if (O.status === 'error' || T.status === 'error') { tb.classList.remove('dash-skeleton'); window.IA.fail(tb); } return; }
  tb.classList.remove('dash-skeleton');
  const here = f => new Map(T.data.filter(r => r.funding === f).map(r => [Number(r.year), Number(r.eur)]));
  const all = here('all'), v27 = here('v27'), fm = window.IA.fmtM;
  // money missing from the published data and filled in to match the report
  const G = dash.data('gap_fills'), gf = G.status === 'ok' ? G.data : [];
  const added = (y, f) => d3.sum(gf.filter(g => Number(g.year) === y && (f === 'all' || g.funding === f)), g => Number(g.eur));
  const diffCell = (a, b) => {
    const td = document.createElement('td'); td.className = 'n';
    if (!(a > 0) || !(b > 0)) { td.textContent = '—'; return td; }
    const d = a - b, ok = Math.abs(d) < 2e6;
    td.textContent = ok ? 'match' : (d > 0 ? '+' : '−') + fm(Math.abs(d));
    td.classList.add(ok ? 'ok' : 'off'); return td;
  };
  tb.replaceChildren(...O.data.map(r => {
    const y = Number(r.year), oda = Number(r.oda_eur), ex = Number(r.oda_less_ukraine_idrc_eur) || 0, ia = Number(r.irish_aid_eur);
    const tr = document.createElement('tr'); tr.dataset.key = r.year;
    const c = (t, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = t; return td; };
    const odaTd = c(fm(oda), 'n');
    if (ex) { const sp = document.createElement('span'); sp.className = 'sub'; sp.textContent = fm(ex) + ' without Ukrainian refugee costs'; odaTd.appendChild(sp); }
    const hereTd = (m, f) => {
      const td = c(m.has(y) ? fm(m.get(y)) : '—', 'n'), a = added(y, f);
      if (a > 0) { const sp = document.createElement('span'); sp.className = 'sub add'; sp.textContent = 'incl. ' + fm(a) + ' added'; td.appendChild(sp); }
      return td;
    };
    tr.append(c(String(y)), odaTd, hereTd(all, 'all'), diffCell(all.get(y), oda), c(fm(ia), 'n'), hereTd(v27, 'v27'), diffCell(v27.get(y), ia));
    return tr;
  }));
  { const h = [...tb.closest('table').querySelectorAll('thead th')].map(t => t.textContent.trim()); tb.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => td.setAttribute('data-label', h[i] || ''))); }
});
})();

(() => {
// caveats page: how much of each year's total is placed in a country, and how
dash.onData(() => {
  const A = dash.data('attribution'), tb = document.querySelector('#t-attrib tbody');
  if (A.status !== 'ok') { if (A.status === 'error') { tb.classList.remove('dash-skeleton'); window.IA.fail(tb); } return; }
  tb.classList.remove('dash-skeleton');
  const fm = window.IA.fmtM;
  tb.replaceChildren(...A.data.map(r => {
    const tr = document.createElement('tr'); tr.dataset.key = r.year;
    const tot = Number(r.total_eur);
    const c = (t, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = t; return td; };
    const pc = v => fm(Number(v)) + ' (' + d3.format('.0%')(Number(v) / tot) + ')';
    tr.append(c(window.IA.ylab(Number(r.year))), c(fm(tot), 'n'), c(pc(r.direct_countries_eur), 'n'), c(pc(r.refugees_ireland_eur), 'n'),
      c(pc(r.imputed_countries_eur), 'n imp'), c(pc(r.not_attributed_eur), 'n'), c(r.imputed_source === 'OECD' ? 'OECD figures' : 'Estimate from OECD 2024'));
    return tr;
  }));
  { const h = [...tb.closest('table').querySelectorAll('thead th')].map(t => t.textContent.trim()); tb.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => td.setAttribute('data-label', h[i] || ''))); }
});
})();

(() => {
// contact page: the query is sent through Web3Forms, which emails it on; no address appears on the page (the access key is public by design).
// Anywhere else (the Claude dashboard, a file copy) the form can't send, so it points to the public site instead.
(() => {
  const SITE = 'https://fineganmark.github.io/irish-aid-viewer/';
  const KEY = 'd5769b59-95e3-4277-90f1-0f73c5db58a6';
  const LIVE = /\.(github\.io|pages\.dev|netlify\.app)$/.test(location.hostname);
  const $ = id => document.getElementById(id);
  const form = $('ct-form'), send = $('ct-send'), msg = $('ct-msg'), status = $('ct-status'), count = $('ct-count');
  let refTouched = false, sending = false;
  if (location.hash === '#contact') dash.setParams({ page: 'contact' });
  $('ct-ref').addEventListener('input', () => { refTouched = true; });
  const update = () => {
    const ok = msg.value.trim().length > 0;
    count.textContent = d3.format(',')(msg.value.length) + ' / 1,500';
    send.setAttribute('aria-disabled', String(LIVE && (!ok || sending)));
  };
  ['ct-name', 'ct-email', 'ct-topic', 'ct-ref', 'ct-msg'].forEach(id => { $(id).addEventListener('input', update); $(id).addEventListener('change', update); });
  if (!LIVE) {
    send.textContent = 'Open the contact form';
    $('ct-form').querySelector('.ia-ct-to').textContent = 'Messages can only be sent from the public site, which opens in a new tab.';
  }
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!LIVE) { window.open(SITE + '#contact', '_blank', 'noopener'); return; }
    if (sending) return;
    if (!msg.value.trim()) { status.textContent = 'Please write your query first.'; msg.focus(); return; }
    sending = true; update(); status.textContent = 'Sending…';
    try {
      const data = Object.fromEntries(new FormData(form));
      if (data.botcheck) throw new Error('bot');
      delete data.botcheck;
      Object.assign(data, { access_key: KEY, subject: 'Irish Aid data viewer: ' + data.topic + (data.relates_to ? ' (' + data.relates_to + ')' : ''), from_name: 'Irish Aid data viewer' });
      const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok || !res.success) throw new Error(res.message || r.status);
      status.textContent = 'Thank you, your message has been sent.';
      msg.value = ''; $('ct-name').value = ''; $('ct-email').value = '';
    } catch (e) {
      status.textContent = 'Sorry, the message could not be sent. Please check your connection and try again.';
    }
    sending = false; update();
  });
  // suggest the country being viewed, until the viewer types their own
  dash.onData(() => {
    if (refTouched) return;
    const code = dash.params().country, Y = window.IA.D('country_years');
    const nm = Y.status === 'ok' ? (Y.data.find(r => r.code === code) || {}).country : null;
    $('ct-ref').value = nm || '';
    update();
  });
  update();
})();
})();

(() => {
// news page: live headlines from Google News searches, gov.ie and ReliefWeb (news.js, public site only).
// The feeds are read through the site's own /feeds/ address (relay.js: saved copies on GitHub Pages, a live relay on Netlify).
(() => {
  const SITE = 'https://fineganmark.github.io/irish-aid-viewer/#news';
  const root = document.getElementById('news-root') || document.getElementById('nw-root');
  const LIVE = window.AidRelay ? AidRelay.live : false;
  if (!window.AidNews) {
    root.innerHTML = '<p class="an-note">Live news is on the public site: <a href="' + SITE + '" target="_blank" rel="noopener">open the news page</a>.</p>';
    return;
  }
  const G = AidNews.gnews;
  const RW = q => ({ url: (window.AidRelay ? AidRelay.url : String)('/feeds/reliefweb/updates/rss.xml?search=' + encodeURIComponent(q)), home: 'https://reliefweb.int/updates?search=' + encodeURIComponent(q), publisher: 'ReliefWeb' });
  const feeds = [
    Object.assign({ id: 'irishaid', label: 'Irish Aid in the news', short: 'Irish Aid', about: 'Google News search for "Irish Aid"' }, G('"Irish Aid"')),
    Object.assign({ id: 'ireland', label: "Ireland's aid and humanitarian funding", short: 'Irish ODA', about: 'Google News search for Ireland with overseas, development or humanitarian aid' },
      G('Ireland ("overseas aid" OR "development aid" OR "humanitarian aid" OR "humanitarian funding" OR "official development assistance" OR "Minister of State for International Development")')),
    Object.assign({ id: 'govie', label: 'gov.ie announcements', short: 'gov.ie', about: 'Google News search of gov.ie for aid and development announcements' },
      G('site:gov.ie ("Irish Aid" OR humanitarian OR "international development" OR "development cooperation")')),
    Object.assign({ id: 'reliefweb', label: 'ReliefWeb', short: 'ReliefWeb', about: 'reports and updates mentioning Irish Aid, from the UN’s humanitarian information service' }, RW('"Irish Aid"'))
  ];
  const news = AidNews.mount(root, { feeds, live: LIVE, site: SITE, maxAgeDays: 180 });
  document.addEventListener('ia-news-shown', () => news.show());
  if (!document.getElementById('news').hidden) news.show();
})();
})();

(() => {
// caveats page: each agency in one year, paid and placed
(() => {
  const sel = document.getElementById('ag-year'); let chosen = null;
  sel.addEventListener('change', () => { chosen = Number(sel.value); draw(); });
  function draw() {
    const A = dash.data('agency_contributions'), tb = document.querySelector('#t-agencies tbody');
    if (A.status !== 'ok') { if (A.status === 'error') { tb.classList.remove('dash-skeleton'); window.IA.fail(tb); } return; }
    tb.classList.remove('dash-skeleton');
    const ys = [...new Set(A.data.map(r => Number(r.year)))].sort((a, b) => a - b);
    if (sel.options.length !== ys.length) sel.replaceChildren(...ys.map(y => new Option(window.IA.ylab(y), y)));
    const y = ys.includes(chosen) ? chosen : (ys.includes(window.IA.fullYear()) ? window.IA.fullYear() : ys[ys.length - 1]);
    sel.value = y;
    const fm = window.IA.fmtM;
    const rows = A.data.filter(r => Number(r.year) === y).sort((a, b) => Number(b.contributed_eur) - Number(a.contributed_eur));
    tb.replaceChildren(...rows.map(r => {
      const tr = document.createElement('tr'); tr.dataset.key = r.year + ',' + r.agency_code;
      const c = (t, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = t; return td; };
      const paid = Number(r.contributed_eur), placed = Number(r.placed_eur);
      const routed = Number(r.routed_eur || 0);
      tr.append(c(r.agency), c(r.agency_code, 'code'), c(fm(paid), 'n'), c(fm(placed) + (paid ? ' (' + d3.format('.0%')(placed / paid) + ')' : ''), 'n imp'), c(routed ? fm(routed) : '—', 'n'), c(r.pattern_year || 'None', 'n'));
      return tr;
    }));
    const h = [...tb.closest('table').querySelectorAll('thead th')].map(t => t.textContent.trim());
    tb.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => td.setAttribute('data-label', h[i] || '')));
  }
  dash.onData(draw);
})();
})();

(() => {
// the build-up table folds away; its hint says what a tap will do
(() => { const d = document.getElementById('ib-det'), h = d.querySelector('.ia-collapse-hint');
  const set = () => { h.textContent = d.open ? 'Hide table' : 'Show table'; }; d.addEventListener('toggle', set); set(); })();
})();

(() => {
// caveats page: the agency method year by year, beside the OECD method
dash.onData(() => {
  const A = dash.data('agency_contributions'), T = dash.data('attribution'), tb = document.querySelector('#t-agency tbody');
  if (A.status !== 'ok' || T.status !== 'ok') { if (A.status === 'error' || T.status === 'error') { tb.classList.remove('dash-skeleton'); window.IA.fail(tb); } return; }
  tb.classList.remove('dash-skeleton');
  const fm = window.IA.fmtM, oecd = new Map(T.data.map(r => [Number(r.year), Number(r.imputed_countries_eur)]));
  const ys = [...new Set(A.data.map(r => Number(r.year)))].sort((a, b) => a - b);
  tb.replaceChildren(...ys.map(y => {
    const rows = A.data.filter(r => Number(r.year) === y), paid = d3.sum(rows, r => Number(r.contributed_eur)), placed = d3.sum(rows, r => Number(r.placed_eur));
    const tr = document.createElement('tr'); tr.dataset.key = String(y);
    const c = (t, cls) => { const td = document.createElement('td'); if (cls) td.className = cls; td.textContent = t; return td; };
    tr.append(c(window.IA.ylab(y)), c(fm(paid), 'n'), c(fm(placed) + ' (' + d3.format('.0%')(placed / paid) + ')', 'n imp'), c(fm(paid - placed), 'n'), c(oecd.has(y) ? fm(oecd.get(y)) : '—', 'n'));
    return tr;
  }));
  { const h = [...tb.closest('table').querySelectorAll('thead th')].map(t => t.textContent.trim()); tb.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => td.setAttribute('data-label', h[i] || ''))); }
});
})();

(() => {
// country view: how the imputed figure is built, year by year
dash.onData(() => {
  const fm2 = window.IA.fmtM;
  const IMP = window.IA.imp(), CY = window.IA.D('country_years'), AG = window.IA.impMethod() === 'agency';
  const code = dash.params().country, rg = window.IA.range(), py = window.IA.partialYear();
  document.getElementById('t-impbuild').classList.toggle('agency', AG);
  document.getElementById('ib-h3').textContent = AG ? 'Main agencies' : 'OECD figure';
  const what = document.getElementById('ib-what'); what.innerHTML = '';
  const wb = document.createElement('b'); wb.textContent = 'Imputed';
  what.append(wb, AG
    ? ' (agency spending) is the money Ireland gave to agencies without naming a country (core funding, global appeals and pooled funds), spread across countries the way each agency spent its own money that year, as the agencies reported to the OECD. "Main agencies" are the biggest sources of this country\'s figure.'
    : ' (OECD figures) is Ireland\'s share of what the EU, the World Bank and other development banks, UN agencies and global funds spent in this country, as worked out by the OECD. The OECD publishes it in US dollars; we convert it to euro at that year\'s average ECB exchange rate.');
  const tb = document.querySelector('#t-impbuild tbody'), tf = document.querySelector('#t-impbuild tfoot');
  const empty = document.getElementById('ib-empty'), notes = document.getElementById('ib-notes'), tbl = document.getElementById('t-impbuild');
  if (IMP.status !== 'ok' || CY.status !== 'ok') {
    if (IMP.status === 'error' || CY.status === 'error') { tb.classList.remove('dash-skeleton'); tb.replaceChildren(); empty.hidden = false; empty.textContent = 'This table could not be loaded.'; }
    return;
  }
  tb.classList.remove('dash-skeleton');
  const imp = IMP.data.filter(r => r.code === code), dir = CY.data.filter(r => r.code === code && r.funding === 'all');
  const name = (dir[0] || imp[0] || {}).country || code || '—';
  document.getElementById('ib-name').textContent = name;
  const show = (msg) => { tbl.hidden = !!msg; notes.hidden = !!msg; empty.hidden = !msg; empty.textContent = msg || ''; };
  tb.replaceChildren(); tf.replaceChildren();
  if (code === 'IE') return show('Refugees hosted in Ireland are a cost Ireland pays at home, so nothing is imputed here. Ireland\'s share of multilateral spending is shown under the countries where it was spent.');
  if (!code) return show('Pick a country on the map or in the table to see how its figure is built.');
  if (rg.from === null) return show('No years selected.');
  const iBy = new Map(imp.map(r => [Number(r.year), r])), dBy = new Map(dir.map(r => [Number(r.year), Number(r.eur)]));
  if (!rg.ys.some(y => iBy.has(y) || dBy.has(y))) return show('Nothing recorded for ' + name + ' in ' + rg.from + '–' + rg.to + ', direct or imputed.');
  show(null);
  const usd = v => 'US$' + (v >= 1 ? d3.format(',.2f')(v) + 'm' : d3.format(',.0f')(v * 1000) + 'k');
  let sd = 0, si = 0, est = null;
  rg.ys.forEach(y => {
    const r = iBy.get(y), d = dBy.get(y) || 0, i = r ? Number(r.eur) : 0, t = d + i;
    sd += d; si += i;
    const isEst = r && !AG && Number(r.scale) !== 1;
    if (isEst) est = r;
    const tr = document.createElement('tr'); tr.dataset.key = String(y); if (isEst) tr.className = 'est';
    const how = r && AG ? (r.main_channels || '') : r ? (isEst ? usd(Number(r.oecd_usd_m)) + ' (' + r.oecd_year + ') ÷ ' + d3.format('.4f')(Number(r.usd_per_eur)) + ' × ' + d3.format('.3f')(Number(r.scale)) : usd(Number(r.oecd_usd_m)) + ' ÷ ' + d3.format('.4f')(Number(r.usd_per_eur))) : '';
    const cells = [
      ['', window.IA.ylab(y) + (isEst ? ' (est.)' : ''), 'year'],
      ['n', d ? fm2(d) : '—', 'eur'],
      AG ? ['opt chan', r ? (r.main_channels || '—') : '—', 'main_channels'] : ['n opt', r ? usd(Number(r.oecd_usd_m)) + (isEst ? ' (' + r.oecd_year + ')' : '') : '—', 'oecd_usd_m'],
      ['n opt c-rate', r && !AG ? d3.format('.4f')(Number(r.usd_per_eur)) + (isEst ? ' × ' + d3.format('.3f')(Number(r.scale)) : '') : '—', 'usd_per_eur'],
      ['n imp', null, 'eur'],
      ['n', t ? fm2(t) : '—', null],
      ['n opt2', t ? d3.format('.0%')(i / t) : '—', null]
    ];
    cells.forEach(([c, txt, f]) => {
      const td = document.createElement('td'); td.className = c; if (f) td.setAttribute('data-field', f);
      if (txt === null) { const b = document.createElement('b'); b.textContent = r ? fm2(i) : '—'; td.appendChild(b); if (how) { const s = document.createElement('span'); s.className = 'how'; s.textContent = how; td.appendChild(s); } }
      else td.textContent = txt;
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  });
  if (rg.ys.length > 1) {
    const tr = document.createElement('tr');
    [['', 'Total ' + rg.from + '–' + rg.to], ['n', fm2(sd)], ['n opt', ''], ['n opt c-rate', ''], ['n imp', fm2(si)], ['n', fm2(sd + si)], ['n opt2', sd + si ? d3.format('.0%')(si / (sd + si)) : '—']]
      .forEach(([c, t]) => { const td = document.createElement('td'); td.className = c; td.textContent = t; tr.appendChild(td); });
    tf.appendChild(tr);
  }
  const e = document.getElementById('ib-est');
  e.hidden = !est && !(AG && py && rg.ys.includes(py));
  e.innerHTML = '';
  if (AG && py && rg.ys.includes(py)) {
    const b = document.createElement('b'); b.textContent = window.IA.ylab(py) + ' uses last year\'s patterns. ';
    e.append(b, 'Agencies have not yet reported their ' + py + ' spending to the OECD, so Ireland\'s ' + py + ' contributions are spread using each agency\'s ' + (py - 1) + ' pattern.');
  }
  if (est) {
    const b = document.createElement('b'); b.textContent = window.IA.ylab(Number(est.year)) + ' is an estimate. ';
    e.append(b, 'The OECD has not yet published ' + est.year + ', so we take its ' + est.oecd_year + ' figure for ' + name + ' and scale it by the change in Ireland\'s core contributions to multilaterals between ' + est.oecd_year + ' and ' + est.year + ' (× ' + d3.format('.3f')(Number(est.scale)) + ').');
  }
});
})();

(() => {
// ---- Imputed figures, step by step: every number behind a country's imputed figure, for both methods
(() => {
const $ = id => document.getElementById(id);
const fm = window.IA.fmtM, ylab = y => window.IA.ylab(y);
const eu = v => '€' + d3.format(',.0f')(v);
const usd = v => 'US$' + (v >= 1000 ? d3.format(',.2f')(v / 1000) + 'bn' : v >= 1 ? d3.format(',.2f')(v) + 'm' : d3.format(',.0f')(v * 1000) + 'k');
const pc = v => !(v > 0) ? '0%' : v >= 0.01 ? d3.format('.2%')(v) : d3.format('.2~r')(v * 100) + '%';
const XL = {
  X_REFUGEE: ['Refugee costs in Ireland', 'Spent in Ireland, so not imputed to any other country.'],
  X_IBRD: ['World Bank IBRD, IFC and MIGA', 'Deliberately not placed in countries by this method.'],
  X_OTHER: ['Human rights bodies and other funds not placed', 'Deliberately not placed in countries by this method: for example OHCHR, and the Fund for Responding to Loss and Damage, which has no country spending in the OECD data.'],
  NONE: ['Not matched to a multilateral agency', 'Regional and global programmes, NGO, research and fellowship grants, administration, and organisations the method does not recognise (for example ICRC, OCHA, IOM and the UN regular budget).']
};
const page = $('imputed');
const get = id => { const r = dash.data(id); return r.status === 'ok' && Array.isArray(r.data) ? r.data : null; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
const td = (text, cls) => el('td', cls, text);
const labels = tbl => { const h = [...tbl.querySelectorAll('thead th')].map(t => t.textContent.trim()); tbl.querySelectorAll('tbody tr, tfoot tr').forEach(tr => [...tr.children].forEach((c, i) => { if (!c.colSpan || c.colSpan === 1) c.setAttribute('data-label', h[i] || ''); })); };
const dportal = aid => 'https://d-portal.org/ctrack.html#view=act&aid=' + encodeURIComponent(aid);

// indexes, built once per dataset
let IX = null;
const index = () => {
  const D = get('imputed_agency_detail'), C = get('agency_contributions'), L = get('agency_lines'), O = get('imputed'), A = get('imputed_agency'), K = get('imputed_core');
  if (!D || !C || !L || !O || !A || !K) return null;
  if (IX && IX.D === D) return IX;
  const grp = (rows, key) => { const m = new Map(); rows.forEach(r => { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return m; };
  const names = new Map();
  [O, A].forEach(rows => rows.forEach(r => { if (!names.has(r.code)) names.set(r.code, r.country); }));
  const CY = window.IA.D('country_years');
  if (CY.status === 'ok') CY.data.forEach(r => names.set(r.code, r.country));
  IX = {
    D, names,
    det: grp(D, r => r.code + '|' + r.year), detAg: grp(D, r => r.year + '|' + r.agency_code),
    con: new Map(C.map(r => [r.year + '|' + r.agency_code, r])), conY: grp(C, r => r.year),
    lines: grp(L, r => r.year + '|' + r.agency_code), linesY: grp(L, r => r.year),
    oecd: new Map(O.map(r => [r.code + '|' + r.year, r])), agency: new Map(A.map(r => [r.code + '|' + r.year, r])),
    core: new Map(K.map(r => [Number(r.year), r])),
    agName: c => XL[c] ? XL[c][0] : ((C.find(r => r.agency_code === c) || {}).agency || c)
  };
  return IX;
};
const code = () => dash.params().country || '';
const year = () => { const ys = window.IA.yearsAll(), y = Number(dash.params().imyear); return ys.includes(y) ? y : window.IA.mapYear(); };
const open = new Set();

// pickers
$('im-country').addEventListener('change', e => dash.setParams({ country: e.target.value || null }));
$('im-year').addEventListener('change', e => dash.setParams({ imyear: Number(e.target.value) }));
$('im-agency').addEventListener('change', e => dash.setParams({ imagency: e.target.value || null }));
const goAgency = c => { dash.setParams({ imagency: c }); $('im-lookup').scrollIntoView({ behavior: 'smooth', block: 'start' }); };

// the country's agency-method working for one year: [{code, name, paid, spread, cUsd, tUsd, share, part, routed, est, py}]
const working = (X, c, y) => {
  const rows = (X.det.get(c + '|' + y) || []).map(r => {
    const k = X.con.get(y + '|' + r.agency_code) || {};
    const paid = Number(k.contributed_eur) || 0, routedAll = Number(k.routed_eur) || 0, routed = Number(r.routed_eur) || 0;
    const cUsd = Number(r.agency_country_usd_m) || 0, tUsd = Number(k.agency_total_usd_m) || 0;
    const spread = paid - routedAll, share = tUsd ? cUsd / tUsd : 0;
    return { code: r.agency_code, name: X.agName(r.agency_code), paid, spread, routedAll, routed, cUsd, tUsd, share, part: Number(r.eur), spreadPart: Number(r.eur) - routed, est: k.total_estimated === '1', py: Number(k.pattern_year) };
  });
  return rows.sort((a, b) => b.part - a.part);
};

function render() {
  if (page.hidden) return;
  const X = index();
  const c = code(), y = year(), ys = window.IA.yearsAll();
  if (!X) {
    const any = ['imputed_agency_detail', 'agency_contributions', 'agency_lines', 'imputed_core'].some(id => dash.data(id).status === 'error');
    $('im-using').textContent = any ? 'The detailed working is not included in this copy of the viewer.' : 'Loading…';
    return;
  }
  // pickers
  const cs = [...X.names.entries()].filter(([k]) => k !== 'IE' && [...ys].some(yy => X.oecd.has(k + '|' + yy) || X.agency.has(k + '|' + yy))).sort((a, b) => a[1].localeCompare(b[1]));
  const csel = $('im-country');
  if (csel.options.length !== cs.length + 1) csel.replaceChildren(new Option('Choose a country…', ''), ...cs.map(([k, n]) => new Option(n, k)));
  csel.value = cs.some(([k]) => k === c) ? c : '';
  const ysel = $('im-year');
  if (ysel.options.length !== ys.length) ysel.replaceChildren(...ys.map(v => new Option(ylab(v), v)));
  ysel.value = y;
  const name = X.names.get(c) || c;
  const AG = window.IA.impMethod() === 'agency';
  document.querySelectorAll('#imputed .im-cn').forEach(e => { e.textContent = name || '—'; });
  document.querySelectorAll('#imputed .im-yl').forEach(e => { e.textContent = ylab(y); });
  $('im-using').textContent = !window.IA.impWanted() ? 'Imputed figures are switched off in the rest of the viewer. This page still shows both methods.'
    : window.IA.fund() !== 'all' ? 'Imputed figures cover all ODA only, so the rest of the viewer shows them only with Funding set to All.'
    : 'The rest of the viewer is using the ' + (AG ? 'agency' : 'OECD') + ' method (Imputed in the bar above).';
  $('im-a-tag').textContent = AG && window.IA.impOn() ? 'in use' : '';
  $('im-o-tag').textContent = !AG && window.IA.impOn() ? 'in use' : '';
  renderYear(X, y);
  renderLookup(X, y);
  if (!c || c === 'IE') {
    const msg = c === 'IE' ? 'Refugees hosted in Ireland are a cost Ireland pays at home, so nothing is imputed to Ireland. Choose another country.' : 'Choose a country above to see its working.';
    ['im-flow', 'im-a-steps', 'im-o-steps'].forEach(id => $(id).replaceChildren());
    $('im-example').textContent = msg;
    ['t-im-agency', 't-im-compare'].forEach(id => { $(id).querySelector('tbody').replaceChildren(); $(id).querySelector('tfoot').replaceChildren(); });
    $('im-a-check').textContent = ''; $('im-a-notes').replaceChildren(); $('im-o-notes').replaceChildren(); $('im-o-corewrap').hidden = true;
    return;
  }
  const W = working(X, c, y);
  renderIdea(X, c, name, y, W);
  renderAgency(X, c, name, y, W);
  renderOecd(X, c, name, y);
  renderCompare(X, c, y, ys);
}

function renderIdea(X, c, name, y, W) {
  const f = $('im-flow'), ex = $('im-example');
  f.replaceChildren();
  const t = W.find(w => !w.routed && w.share > 0);
  if (!t) { ex.textContent = 'No agency spending was matched to ' + name + ' in ' + ylab(y) + ', so there is no example to show for that year. Try another year.'; return; }
  const node = (big, small, cls) => { const d = el('div', 'node' + (cls ? ' ' + cls : '')); d.append(el('b', null, big), el('span', null, small)); return d; };
  const arr = txt => { const d = el('div', 'arr'); d.append(el('span', null, txt)); return d; };
  f.append(
    node('Ireland', 'pays ' + t.name + ' ' + fm(t.spread) + ' in ' + ylab(y) + ', naming no country'),
    arr(fm(t.spread)),
    node(t.name, 'spends ' + usd(t.tUsd) + ' in all' + (t.py !== y ? ' (' + t.py + ' figures)' : '') + ', ' + usd(t.cUsd) + ' of it in ' + name),
    arr(pc(t.share) + ' of it'),
    node(name, fm(t.part) + ' counted as Ireland\'s imputed aid through ' + t.name, 'gold')
  );
  const total = d3.sum(W, w => w.part);
  ex.textContent = 'In ' + ylab(y) + ' Ireland paid ' + t.name + ' ' + fm(t.spread) + ' without naming a country. ' + t.name + ' reported spending ' + usd(t.tUsd) + (t.py !== y ? ' in ' + t.py + ' (its latest reported year)' : ' that year') +
    ', ' + usd(t.cUsd) + ' of it in ' + name + ': ' + pc(t.share) + ' of the total. So ' + pc(t.share) + ' of Ireland\'s ' + fm(t.spread) + ', ' + fm(t.part) + ', is counted as reaching ' + name + ' through ' + t.name + '. ' +
    (W.length > 1 ? 'Doing the same for all ' + W.length + ' agencies gives ' + fm(total) + ' for ' + name + ' in ' + ylab(y) + ' (the agency method, below).' : 'That is the whole agency-method figure for ' + name + ' in ' + ylab(y) + '.');
}

function linesRow(X, w, y, c, cols) {
  const tr = el('tr', 'ia-im-sub'); const cell = el('td'); cell.colSpan = cols;
  let L = X.lines.get(y + '|' + w.code) || [];
  L = w.isRouted ? L.filter(l => l.routed_to === c) : L.filter(l => !l.routed_to);
  const ul = el('ul');
  L.slice().sort((a, b) => Number(b.eur) - Number(a.eur)).forEach(l => {
    const li = el('li'), a = el('a', null, l.title || l.aid); a.href = dportal(l.aid); a.target = '_blank'; a.rel = 'noopener';
    li.append(a, el('span', 'amt', eu(Number(l.eur))));
    ul.appendChild(li);
  });
  cell.append(el('p', null, (w.isRouted ? 'Payment naming ' + (X.names.get(c) || c) + ' in its title, counted there in full:' : L.length + ' payment line' + (L.length === 1 ? '' : 's') + ' in Ireland\'s data matched to ' + w.name + ' in ' + ylab(y) + (w.routedAll && !w.isRouted ? ' (not counting ' + fm(w.routedAll) + ' in payments whose titles name one country)' : '') + ':')), ul);
  tr.appendChild(cell);
  return tr;
}

let lastCsv = null;
function renderAgency(X, c, name, y, W) {
  const tbl = $('t-im-agency'), tb = tbl.querySelector('tbody'), tf = tbl.querySelector('tfoot');
  tb.replaceChildren(); tf.replaceChildren();
  const yl = ylab(y), fig = X.agency.get(c + '|' + y);
  const yLines = X.linesY.get(String(y)) || [], yTot = d3.sum(yLines, l => Number(l.eur));
  const agLines = yLines.filter(l => !/^(X_|NONE)/.test(l.agency_code)), agTot = d3.sum(agLines, l => Number(l.eur));
  const nAg = new Set(agLines.map(l => l.agency_code)).size;
  const total = d3.sum(W, w => w.part);
  const steps = [
    ['Ireland\'s payments with no country. ', 'In ' + yl + ' Ireland\'s data has ' + d3.format(',')(yLines.length) + ' payment lines worth ' + fm(yTot) + ' that are not linked to a country. ' + d3.format(',')(agLines.length) + ' of them, worth ' + fm(agTot) + ', went to ' + nAg + ' multilateral agencies, recognised from the organisation receiving the money or the payment\'s title. The rest is listed under "Where the money went", below.'],
    ['Each agency\'s spending. ', 'Each agency reports to the OECD how much it spent in every country, and in total including regional and global spending (column B and C, in US dollars). If an agency has not reported ' + y + ' yet, its nearest earlier year is used; if it started reporting later, its first year.'],
    ['The agency\'s share for ' + name + '. ', 'Its spending in ' + name + ' divided by all its spending (column D). Only shares are taken from the dollar figures, so no exchange rate is needed.'],
    ['Ireland\'s part. ', 'What Ireland paid the agency × the agency\'s share for ' + name + '. A payment whose title names ' + name + ' and no other country is counted in ' + name + ' in full.'],
    ['The total. ', W.length ? 'Adding up every agency\'s part gives ' + eu(total) + ' for ' + name + ' in ' + yl + '.' : 'No agency\'s part reaches ' + name + ' in ' + yl + '.']
  ];
  $('im-a-steps').replaceChildren(...steps.map(([b, t]) => { const li = el('li'); li.append(el('b', null, b), t); return li; }));
  const csv = [['country', 'year', 'method', 'agency', 'ireland_paid_eur', 'agency_spent_in_country_usd_m', 'agency_spent_total_usd_m', 'share', 'ireland_part_eur', 'pattern_year', 'note']];
  if (!W.length) {
    const tr = el('tr'); const cell = td('No agency-method figure for ' + name + ' in ' + yl + ': none of the agencies Ireland paid reported spending there, or the parts came to less than €10,000, which the viewer leaves out.'); cell.colSpan = 6; tr.appendChild(cell); tb.appendChild(tr);
    $('im-a-check').textContent = '';
  }
  const rows = [];
  W.forEach(w => {
    if (w.spreadPart > 0.5) rows.push(Object.assign({}, w, { isRouted: false, a: w.spread, d: w.share, p: w.spreadPart }));
    if (w.routed > 0) rows.push(Object.assign({}, w, { isRouted: true, a: w.routed, d: 1, p: w.routed }));
  });
  rows.sort((a, b) => b.p - a.p);
  rows.forEach(w => {
    const key = w.code + (w.isRouted ? ':r' : '');
    const tr = el('tr', 'ia-im-click'); tr.dataset.key = w.code; tr.tabIndex = 0; tr.setAttribute('aria-expanded', String(open.has(key)));
    const nm = td(null); nm.append(el('span', 'ia-im-caret', open.has(key) ? '▾' : '▸'), document.createTextNode(' ' + w.name + (w.isRouted ? ': payment naming ' + name : '')));
    if (!w.isRouted && w.py && w.py !== y) nm.append(el('span', 'ia-im-flag', w.py + ' pattern'));
    if (!w.isRouted && w.est) nm.append(el('span', 'ia-im-flag', 'total estimated'));
    tr.append(nm, td(eu(w.a), 'n'), td(w.isRouted ? '—' : usd(w.cUsd), 'n'), td(w.isRouted ? '—' : usd(w.tUsd), 'n'), td(w.isRouted ? '100%' : pc(w.d), 'n'), td(eu(w.p), 'n imp'));
    const toggle = () => { if (open.has(key)) open.delete(key); else open.add(key); render(); };
    tr.addEventListener('click', toggle);
    tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
    tb.appendChild(tr);
    if (open.has(key)) tb.appendChild(linesRow(X, w, y, c, 6));
    csv.push([c, y, 'agency', w.name + (w.isRouted ? ' (payment naming the country)' : ''), Math.round(w.a), w.isRouted ? '' : w.cUsd, w.isRouted ? '' : w.tUsd, w.isRouted ? 1 : w.d, Math.round(w.p), w.isRouted ? '' : w.py, w.est && !w.isRouted ? 'agency total estimated' : '']);
  });
  if (W.length) {
    const tr = el('tr'); const l = td('Total: ' + rows.length + ' part' + (rows.length === 1 ? '' : 's')); l.colSpan = 5; tr.append(l, td(eu(total), 'n imp')); tf.appendChild(tr);
    const shown = fig ? Number(fig.eur) : 0, ok = fig && Math.abs(Math.round(total / 1000) * 1000 - shown) <= 1000;
    $('im-a-check').className = 'ia-im-check ' + (ok ? 'ok' : 'off');
    $('im-a-check').textContent = fig ? (ok ? '✓ Adds up: the parts total ' + eu(total) + ', which rounds to ' + eu(shown) + ', the agency-method figure the viewer shows for ' + name + ' in ' + yl + '.' : 'The parts total ' + eu(total) + '; the viewer shows ' + eu(shown) + '.') : 'The parts total ' + eu(total) + '.';
  }
  labels(tbl);
  const notes = [
    'Shares are rounded for display; every sum uses the full figures, which is why A × D can differ from the last column by a few euro.',
    'Tap an agency to see the payment lines that make up column A, each linked to its record in Ireland\'s IATI data on d-portal.org.'
  ];
  if (rows.some(w => w.py && w.py !== y && !w.isRouted)) notes.push('"' + rows.find(w => w.py && w.py !== y && !w.isRouted).py + ' pattern": that agency had not reported ' + y + ' spending to the OECD, so its spending pattern from that year is used.');
  if (rows.some(w => w.est && !w.isRouted)) notes.push('"Total estimated": the agency reported country spending but no total for all recipients, so its total is estimated from its usual ratio of country to total spending in other years.');
  $('im-a-notes').replaceChildren(...notes.map(t => el('li', null, t)));
  lastCsv = { name: c + '-' + y, rows: csv };
}

function renderOecd(X, c, name, y) {
  const r = X.oecd.get(c + '|' + y), yl = ylab(y), steps = $('im-o-steps'), notes = $('im-o-notes');
  steps.replaceChildren(); notes.replaceChildren(); $('im-o-corewrap').hidden = true;
  const li = (b, t) => { const e = el('li'); e.append(el('b', null, b), t); steps.appendChild(e); };
  li('What the OECD does. ', 'For every organisation it counts as multilateral, the OECD takes Ireland\'s share of the core funding the organisation received and multiplies it by what the organisation spent in each country, then adds up across organisations. It publishes the result for each country, not the working, so the viewer uses the published figure as it is.');
  if (!r) { li('Figure. ', 'The OECD records no imputed multilateral aid from Ireland to ' + name + ' in ' + (y > d3.max([...X.core.values()], k => Number(k.oecd_year)) ? d3.max([...X.core.values()], k => Number(k.oecd_year)) : yl) + '.'); return; }
  const oy = Number(r.oecd_year), u = Number(r.oecd_usd_m), rate = Number(r.usd_per_eur), base = u * 1e6 / rate;
  const k = Number(r.scale) === 1 ? 1 : Number((X.core.get(y) || r).scale), usd4 = v => 'US$' + d3.format(',.4f')(v) + 'm';
  li('The OECD figure. ', 'Ireland\'s imputed multilateral aid to ' + name + ' in ' + oy + ': ' + usd(u) + ' (DAC2A, measure 106, current US dollars).');
  li('Into euro. ', 'The ECB\'s average rate for ' + oy + ' was ' + d3.format('.4f')(rate) + ' US dollars per euro, so ' + usd4(u) + ' ÷ ' + d3.format('.4f')(rate) + ' = ' + eu(base) + '.');
  const csv = lastCsv ? lastCsv.rows : null;
  if (k !== 1) {
    const K0 = X.core.get(oy), K1 = X.core.get(y);
    li('Estimating ' + y + '. ', 'The OECD has not published ' + y + ' yet. Its ' + oy + ' figure is scaled by how much Ireland\'s core contributions to multilaterals changed between ' + oy + ' and ' + y + ' (table below): ' + eu(base) + ' × ' + d3.format('.5f')(k) + ' = ' + eu(base * k) + '. This assumes each organisation spread its money across countries in ' + y + ' as it did in ' + oy + '.');
    if (K0 && K1) {
      $('im-o-corewrap').hidden = false;
      $('im-core-y0').textContent = oy; $('im-core-y1').textContent = ylab(y);
      const rowsK = [['Total ODA', 'total_eur', ''], ['less money linked to countries', 'direct_countries_eur', '− '], ['less refugees hosted in Ireland', 'refugees_eur', '− '], ['less administration', 'admin_eur', '− ']];
      const tb = $('t-im-core').querySelector('tbody');
      tb.replaceChildren(...rowsK.map(([l, f, s]) => { const tr = el('tr'); tr.append(td(l), td(s + eu(Number(K0[f])), 'n'), td(s + eu(Number(K1[f])), 'n')); return tr; }));
      const t1 = el('tr', 'tot'); t1.append(td('= core contributions'), td(eu(Number(K0.core_eur)), 'n'), td(eu(Number(K1.core_eur)), 'n')); tb.appendChild(t1);
      const t2 = el('tr', 'tot'); const l2 = td('Scaling factor: ' + ylab(y) + ' ÷ ' + oy); t2.append(l2, td('', 'n'), td('× ' + d3.format('.5f')(Number(K1.scale)), 'n')); tb.appendChild(t2);
      labels($('t-im-core'));
    }
  }
  const calc = base * k, shown = Number(r.eur), ok = Math.abs(calc - shown) <= Math.max(100, shown * 1e-4);
  li('The figure. ', eu(shown) + ' for ' + name + ' in ' + yl + (k !== 1 ? ' (estimate)' : '') + '. ' + (ok ? '✓ Matches the sum above.' : 'The sum above gives ' + eu(calc) + '.'));
  const K = X.core.get(y);
  const A = get('attribution'), at = A ? A.find(a => Number(a.year) === y) : null;
  const nl = [];
  if (K && Number(K.oecd_all_usd_m)) nl.push('Across all recipients the OECD imputes ' + usd(Number(K.oecd_all_usd_m)) + ' of Ireland\'s aid in ' + oy + ' (' + fm(Number(K.oecd_all_usd_m) * 1e6 / rate * k) + (k !== 1 ? ' after scaling' : '') + ')' + (at ? '; ' + fm(Number(at.imputed_countries_eur)) + ' of it is placed in named countries and ' + fm(Number(at.imputed_unallocated_eur)) + ' is regional, global or unspecified.' : '.'));
  notes.replaceChildren(...nl.map(t => el('li', null, t)));
  if (csv) csv.push([c, y, 'oecd', 'OECD imputed multilateral ODA, ' + oy, '', u, '', '', Math.round(shown), oy, 'US$ ÷ ' + rate + (k !== 1 ? ' × ' + k + ' (estimate)' : '')]);
}

function renderCompare(X, c, y, ys) {
  const tbl = $('t-im-compare'), tb = tbl.querySelector('tbody'), tf = tbl.querySelector('tfoot');
  const CY = window.IA.D('country_years');
  const dir = new Map(CY.status === 'ok' ? CY.data.filter(r => r.code === c && r.funding === 'all').map(r => [Number(r.year), Number(r.eur)]) : []);
  tb.replaceChildren(); tf.replaceChildren();
  let so = 0, sa = 0, sd = 0;
  ys.forEach(yy => {
    const o = X.oecd.get(c + '|' + yy), a = X.agency.get(c + '|' + yy), ov = o ? Number(o.eur) : 0, av = a ? Number(a.eur) : 0, d = dir.get(yy) || 0;
    so += ov; sa += av; sd += d;
    const tr = el('tr', 'ia-im-click' + (yy === y ? ' on' : '')); tr.dataset.key = String(yy); tr.tabIndex = 0;
    tr.append(td(ylab(yy) + (o && Number(o.scale) !== 1 ? ' (est.)' : '')), td(d ? fm(d) : '—', 'n opt'), td(o ? fm(ov) : '—', 'n imp'), td(a ? fm(av) : '—', 'n imp'),
      td(o || a ? (av - ov >= 0 ? '+' : '−') + fm(Math.abs(av - ov)) + (ov ? ' (' + (av >= ov ? '+' : '−') + d3.format('.0%')(Math.abs(av / ov - 1)) + ')' : '') : '—', 'n'));
    const go = () => dash.setParams({ imyear: yy });
    tr.addEventListener('click', go); tr.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
    tb.appendChild(tr);
  });
  const tr = el('tr'); tr.append(td('Total ' + ys[0] + '–' + ys[ys.length - 1]), td(fm(sd), 'n opt'), td(fm(so), 'n imp'), td(fm(sa), 'n imp'), td((sa - so >= 0 ? '+' : '−') + fm(Math.abs(sa - so)), 'n')); tf.appendChild(tr);
  labels(tbl);
}

function renderYear(X, y) {
  const tbl = $('t-im-year'), tb = tbl.querySelector('tbody'), tf = tbl.querySelector('tfoot');
  const C = (X.conY.get(String(y)) || []).slice().sort((a, b) => Number(b.contributed_eur) - Number(a.contributed_eur));
  const yLines = X.linesY.get(String(y)) || [];
  tb.replaceChildren(); tf.replaceChildren();
  let paid = 0, placed = 0;
  const row = (codeA, nm, p, py, pl, note) => {
    paid += p; placed += pl;
    const tr = el('tr', 'ia-im-click'); tr.dataset.key = codeA; tr.tabIndex = 0;
    const n = td(nm); if (note) n.appendChild(el('span', 'ia-im-sub2', note));
    tr.append(n, td(fm(p), 'n'), td(py || '—', 'n opt'), td(pl ? fm(pl) : '—', 'n imp'), td(fm(p - pl), 'n opt'), td(p ? d3.format('.0%')(pl / p) : '—', 'n opt2'));
    tr.addEventListener('click', () => goAgency(codeA)); tr.addEventListener('keydown', ev => { if (ev.key === 'Enter') goAgency(codeA); });
    tb.appendChild(tr);
  };
  C.forEach(r => row(r.agency_code, r.agency, Number(r.contributed_eur), r.pattern_year ? (Number(r.pattern_year) === y ? String(y) : r.pattern_year) : '', Number(r.placed_eur), r.pattern_year ? '' : 'no country spending reported to the OECD'));
  ['X_REFUGEE', 'X_IBRD', 'X_OTHER', 'NONE'].forEach(k => {
    const v = d3.sum(yLines.filter(l => l.agency_code === k), l => Number(l.eur));
    if (v > 0) row(k, XL[k][0], v, '', 0, XL[k][1]);
  });
  const tr = el('tr'); tr.append(td('All payments not linked to a country'), td(fm(paid), 'n'), td('', 'n opt'), td(fm(placed), 'n imp'), td(fm(paid - placed), 'n opt'), td(paid ? d3.format('.0%')(placed / paid) : '—', 'n opt2')); tf.appendChild(tr);
  labels(tbl);
  const A = get('attribution'), at = A ? A.find(a => Number(a.year) === y) : null;
  const AGr = get('imputed_agency'), agSum = AGr ? d3.sum(AGr.filter(r => Number(r.year) === y), r => Number(r.eur)) : 0;
  const nl = ['Check: the agency-method figures for every country in ' + ylab(y) + ' add up to ' + fm(agSum) + ', the same as "Placed in countries" above apart from rounding and country-years under €10,000, which the viewer leaves out.'];
  if (at) nl.push('For comparison, the OECD method places ' + fm(Number(at.imputed_countries_eur)) + ' of Ireland\'s ' + ylab(y) + ' aid in named countries' + (at.imputed_source === 'OECD' ? '.' : ' (estimate).'));
  $('im-y-notes').replaceChildren(...nl.map(t => el('li', null, t)));
}

function renderLookup(X, y) {
  const C = (X.conY.get(String(y)) || []).slice().sort((a, b) => a.agency.localeCompare(b.agency));
  const yLines = X.linesY.get(String(y)) || [];
  const extra = ['X_REFUGEE', 'X_IBRD', 'X_OTHER', 'NONE'].filter(k => yLines.some(l => l.agency_code === k));
  const opts = C.map(r => [r.agency_code, r.agency]).concat(extra.map(k => [k, XL[k][0]]));
  const sel = $('im-agency');
  const sig = y + ':' + opts.length;
  if (sel.dataset.sig !== sig) { sel.replaceChildren(...opts.map(([k, n]) => new Option(n, k))); sel.dataset.sig = sig; }
  let ag = dash.params().imagency;
  if (!opts.some(o => o[0] === ag)) ag = (C.slice().sort((a, b) => Number(b.contributed_eur) - Number(a.contributed_eur))[0] || {}).agency_code || (opts[0] || [])[0];
  sel.value = ag || '';
  const k = X.con.get(y + '|' + ag), nm = X.agName(ag);
  const L = (X.lines.get(y + '|' + ag) || []).slice().sort((a, b) => Number(b.eur) - Number(a.eur));
  const tot = d3.sum(L, l => Number(l.eur));
  const sum = $('im-ag-sum');
  if (XL[ag]) sum.textContent = 'In ' + ylab(y) + ', ' + d3.format(',')(L.length) + ' payment lines worth ' + fm(tot) + ' were not matched to an agency that reports country spending. ' + XL[ag][1];
  else if (k) {
    const py = Number(k.pattern_year), tUsd = Number(k.agency_total_usd_m), D = X.detAg.get(y + '|' + ag) || [];
    const cUsd = d3.sum(D, r => Number(r.agency_country_usd_m) || 0);
    sum.textContent = 'In ' + ylab(y) + ' Ireland paid ' + nm + ' ' + fm(Number(k.contributed_eur)) + ' in ' + L.length + ' payment line' + (L.length === 1 ? '' : 's') + '. ' +
      (py ? nm + '\'s spending pattern comes from ' + py + (py === y ? '' : ' (its nearest reported year)') + ': ' + usd(tUsd) + ' in all' + (k.total_estimated === '1' ? ' (estimated)' : '') + ', of which ' + usd(cUsd) + ' (' + pc(tUsd ? cUsd / tUsd : 0) + ') in countries that appear in this viewer. So ' + fm(Number(k.placed_eur)) + ' of Ireland\'s payments is placed in countries' + (Number(k.routed_eur) ? ', including ' + fm(Number(k.routed_eur)) + ' in payments whose titles name one country' : '') + ', and ' + fm(Number(k.contributed_eur) - Number(k.placed_eur)) + ' stays regional, global or administrative.'
        : nm + ' does not report its country spending to the OECD in this data, so none of it is placed in a country.');
  } else sum.textContent = '';
  const lt = $('t-im-lines').querySelector('tbody');
  lt.replaceChildren(...L.slice(0, 300).map(l => {
    const tr = el('tr'), c1 = td(null), a = el('a', null, l.title || l.aid); a.href = dportal(l.aid); a.target = '_blank'; a.rel = 'noopener'; c1.appendChild(a);
    if (l.routed_to) c1.appendChild(el('span', 'ia-im-flag', 'names ' + (X.names.get(l.routed_to) || l.routed_to)));
    tr.append(c1, td(eu(Number(l.eur)), 'n')); return tr;
  }));
  if (L.length > 300) { const tr = el('tr'); const c1 = td('Plus ' + (L.length - 300) + ' smaller lines.'); c1.colSpan = 2; tr.appendChild(c1); lt.appendChild(tr); }
  labels($('t-im-lines'));
  const wt = $('t-im-where').querySelector('tbody');
  const D = (X.detAg.get(y + '|' + ag) || []).slice().sort((a, b) => Number(b.eur) - Number(a.eur));
  $('im-ag-py').textContent = k && k.pattern_year ? (Number(k.pattern_year) === y ? String(y) : k.pattern_year + ' pattern') : '—';
  const tUsd = k ? Number(k.agency_total_usd_m) : 0;
  if (!D.length) { const tr = el('tr'); const c1 = td('Not placed in any country.'); c1.colSpan = 4; tr.appendChild(c1); wt.replaceChildren(tr); }
  else wt.replaceChildren(...D.map(r => {
    const tr = el('tr', 'ia-im-click'); tr.tabIndex = 0;
    const cu = Number(r.agency_country_usd_m) || 0;
    tr.append(td(X.names.get(r.code) || r.code), td(usd(cu), 'n opt'), td(Number(r.routed_eur) && !cu ? 'named' : pc(tUsd ? cu / tUsd : 0), 'n'), td(eu(Number(r.eur)), 'n imp'));
    const go = () => { dash.setParams({ country: r.code }); $('im-pick').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    tr.addEventListener('click', go); tr.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
    return tr;
  }));
  labels($('t-im-where'));
}

$('im-a-open').addEventListener('click', () => {
  const X = index(); if (!X) return;
  const W = working(X, code(), year());
  const keys = W.flatMap(w => (w.spreadPart > 0.5 ? [w.code] : []).concat(w.routed > 0 ? [w.code + ':r'] : []));
  const allOpen = keys.length && keys.every(k => open.has(k));
  keys.forEach(k => { if (allOpen) open.delete(k); else open.add(k); });
  $('im-a-open').textContent = allOpen ? 'Show all payment lines' : 'Hide payment lines';
  render();
});
$('im-csv').addEventListener('click', () => {
  if (!lastCsv) return;
  const q = v => { const s = String(v === undefined || v === null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const blob = new Blob(['﻿' + lastCsv.rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'imputed-working-' + lastCsv.name + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
});
// the build-up table on the country view: tap a year to open its working
$('t-impbuild').querySelector('tbody').addEventListener('click', ev => {
  const tr = ev.target.closest('tr[data-key]'); if (!tr) return;
  dash.setParams({ page: 'imputed', imyear: Number(tr.dataset.key) }); dash.setLink('imputed'); window.scrollTo({ top: 0 });
});
dash.onData(render);
// the PDF overview (report.js) builds its agency-method working from these, so it matches this page exactly
window.IA_IMPWORK = { index, working, XL };
})();
})();

(() => {
// header: when the data was last updated (the most recent source date)
dash.onData(() => {
  const I = dash.data('data_info'), el = document.getElementById('upd-date');
  if (I.status !== 'ok' || !I.data.length) { if (I.status === 'error') { el.classList.remove('dash-skeleton'); el.textContent = '—'; } return; }
  const latest = I.data.reduce((a, r) => (r.date > a.date ? r : a), I.data[0]);
  const d = new Date(latest.date + 'T12:00:00Z');
  el.classList.remove('dash-skeleton');
  el.setAttribute('data-where', 'item=' + latest.item);
  el.textContent = isNaN(d) ? latest.date : d.toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' });
  el.parentElement.title = I.data.map(r => r.label + ': ' + r.date).join('\n');
});
})();

(() => {
// ---- Thematic and regional overview: groups of countries (regions and fragility) and themes
const TH = {
  SSA: { kind: 'Region', name: 'Sub-Saharan Africa', desc: 'All 49 sub-Saharan countries on the OECD DAC list. Irish Aid\'s partner countries are mostly here.' },
  LDC: { kind: 'Country group', name: 'Least developed countries', desc: 'The 44 countries on the UN list of least developed countries, as used by the OECD now. Countries that graduated earlier (such as Bhutan or São Tomé and Príncipe) are left out for every year.' },
  FRAGILE: { kind: 'Fragility', name: 'Fragile contexts', desc: 'The 43 contexts the OECD rates as highly fragile in States of Fragility 2025 (not counting the 18 extremely fragile ones). The 2025 list is applied to every year.' },
  EXTREME: { kind: 'Fragility', name: 'Extremely fragile contexts', desc: 'The 18 contexts the OECD rates as extremely fragile in States of Fragility 2025, such as Somalia, South Sudan, Afghanistan, Yemen and Sudan. The 2025 list is applied to every year.' },
  EDU: { kind: 'Theme', name: 'Education', sectors: ['Education'], desc: 'OECD DAC education sectors (111–114): basic, secondary, post-secondary and general education.' },
  HEA: { kind: 'Theme', name: 'Health', sectors: ['Health', 'Population & reproductive health'], desc: 'OECD DAC health sectors (121–123) plus population and reproductive health (130), which covers HIV/AIDS and family planning.' },
  HUM: { kind: 'Theme', name: 'Humanitarian', sectors: ['Humanitarian'], desc: 'OECD DAC humanitarian sectors: emergency response, reconstruction, disaster preparedness (720–740) and development food assistance (520).' },
  GEN: { kind: 'Theme', name: 'Gender equality', desc: 'Spending the OECD\'s gender equality policy marker scores as principal (gender equality is the main objective) or significant (an important but secondary objective). The marker is only in the OECD CRS, so this theme uses CRS data whichever source is chosen, up to the latest CRS year.' }
};
const GROUPS = ['SSA', 'LDC', 'FRAGILE', 'EXTREME'], THEMES = ['EDU', 'HEA', 'HUM', 'GEN'];
window.IATH = { TH, GROUPS, THEMES };
dash.calc('th_years', {
  inputs: ['country_groups', 'country_years', 'country_years_crs', 'imputed', 'imputed_agency', 'sectors', 'sectors_crs', 'gender_crs'],
  title: 'Regions and themes by year',
  description: 'For each group of countries and each theme: spending by year, source and funding split, with imputed shares, the total it is measured against and the change on the year before.',
  fn: (country_groups, country_years, country_years_crs, imputed, imputed_agency, sectors, sectors_crs, gender_crs) => {
    const members = {}; country_groups.forEach(r => { (members[r.group] = members[r.group] || new Set()).add(r.code); });
    const THS = { EDU: ['Education'], HEA: ['Health', 'Population & reproductive health'], HUM: ['Humanitarian'] };
    const sum = (rows, f) => rows.reduce((s, r) => s + (f ? f(r) : Number(r.eur)), 0);
    const impBy = rows => { const m = {}; rows.forEach(r => { m[r.code + '|' + r.year] = Number(r.eur); }); return m; };
    const IO = impBy(imputed), IA = impBy(imputed_agency);
    const out = [];
    [['iati', country_years, sectors], ['crs', country_years_crs, sectors_crs]].forEach(([source, CY, SE]) => {
      const years = [...new Set(CY.map(r => Number(r.year)))].sort((a, b) => a - b);
      ['all', 'v27', 'other'].forEach(funding => {
        const cy = CY.filter(r => r.funding === funding && r.code !== 'IE'), se = SE.filter(r => r.funding === funding);
        Object.keys(members).forEach(key => years.forEach(year => {
          const rows = cy.filter(r => Number(r.year) === year);
          const inG = rows.filter(r => members[key].has(r.code));
          const codes = [...members[key]];
          const io = funding === 'all' ? codes.reduce((s, c) => s + (IO[c + '|' + year] || 0), 0) : 0;
          const ia = funding === 'all' ? codes.reduce((s, c) => s + (IA[c + '|' + year] || 0), 0) : 0;
          const direct = sum(inG), base = sum(rows);
          out.push({ key, year, source, funding, direct, imp_oecd: io, imp_agency: ia, total_oecd: direct + io, total_agency: direct + ia, base, share: base ? direct / base : 0, countries: inG.filter(r => Number(r.eur) > 0).length });
        }));
        Object.keys(THS).forEach(key => years.forEach(year => {
          const rows = se.filter(r => Number(r.year) === year);
          const direct = sum(rows.filter(r => THS[key].includes(r.sector))), base = sum(rows);
          out.push({ key, year, source, funding, direct, base, share: base ? direct / base : 0 });
        }));
        const g = gender_crs.filter(r => r.funding === funding && r.code === '');
        [...new Set(g.map(r => Number(r.year)))].forEach(year => {
          const rows = g.filter(r => Number(r.year) === year);
          const p = sum(rows.filter(r => r.marker === 'Principal')), s = sum(rows.filter(r => r.marker === 'Significant')), base = sum(rows.filter(r => r.marker !== 'Not screened'));
          out.push({ key: 'GEN', year, source, funding, direct: p + s, principal: p, significant: s, base, share: base ? (p + s) / base : 0 });
        });
      });
    });
    const prev = {}; out.forEach(r => { prev[[r.key, r.source, r.funding, r.year].join('|')] = r.direct; });
    out.forEach(r => { const p = prev[[r.key, r.source, r.funding, r.year - 1].join('|')]; r.change = p ? (r.direct - p) / p : null; });
    return out;
  }
});
})();

(() => {
const { TH, GROUPS, THEMES } = window.IATH;
const { fmtM: tM, fmtS: tS, fmtPct: tP, hbars: tH, fail: tF, showTip: tT, hideTip: tHT, cleanAxis: tCA, ylab: tY } = window.IA;
const thKey = () => { const k = dash.params().theme; return TH[k] ? k : 'SSA'; };
document.querySelectorAll('#th-pick button').forEach(b => b.addEventListener('click', () => dash.setParams({ theme: b.dataset.t })));
const pct = v => d3.format('.1%')(v);
function setMark(el, srcIds, field, where) {
  const want = srcIds.split(' ').map(window.IA.sid).join(' ');
  el.dataset.src0 = srcIds; el.setAttribute('data-source', want);
  if (field) el.setAttribute('data-field', field); else el.removeAttribute('data-field');
  if (where) el.setAttribute('data-where', where); else el.removeAttribute('data-where');
}
// stacked bars: series [{key, name, color, hatch}]
function thStack(el, rows, series, py) {
  el.replaceChildren();
  const W = el.clientWidth || 320, H = 220, m = { t: 20, r: 6, b: 24, l: 6 };
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
  const pid = 'th-hatch-' + Math.random().toString(36).slice(2, 7);
  const pat = svg.append('defs').append('pattern').attr('id', pid).attr('width', 5).attr('height', 5).attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
  pat.append('rect').attr('width', 5).attr('height', 5).attr('fill', '#c99a2e').attr('opacity', 0.18);
  pat.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 5).attr('stroke', '#c99a2e').attr('stroke-width', 2.2);
  const tot = d => series.reduce((s, x) => s + (d[x.key] || 0), 0);
  const x = d3.scaleBand(rows.map(d => d.year), [m.l, W - m.r]).padding(0.25);
  const y = d3.scaleLinear([0, (d3.max(rows, tot) || 1) * 1.15], [H - m.b, m.t]);
  const bw = Math.min(34, x.bandwidth()), g = svg.append('g');
  rows.forEach(d => {
    const bx = x(d.year) + (x.bandwidth() - bw) / 2; let acc = 0;
    series.forEach(s => {
      const v = d[s.key] || 0; if (v <= 0) return;
      g.append('rect').attr('x', bx).attr('width', bw).attr('y', y(acc + v)).attr('height', Math.max(0, y(acc) - y(acc + v))).attr('rx', 2)
        .attr('fill', s.hatch ? `url(#${pid})` : (d.year === py ? '#7fbf9f' : s.color)).attr('stroke', s.hatch ? '#c99a2e' : null).attr('stroke-width', s.hatch ? 0.8 : null);
      acc += v;
    });
    if (acc > 0 && W / rows.length > 40) g.append('text').attr('x', x(d.year) + x.bandwidth() / 2).attr('y', y(acc) - 6).attr('text-anchor', 'middle').attr('fill', 'var(--color-fg-muted)').style('font-size', 'var(--cds-font-size-caption)').text(tS(acc));
    g.append('rect').attr('x', x(d.year)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.t - m.b).attr('fill', 'transparent')
      .on('mousemove', ev => tT(ev, [['t', tY(d.year)]].concat(series.map(s => ['', s.name + ': ' + tM(d[s.key] || 0), s.hatch ? '#c99a2e' : s.color])).concat(series.length > 1 ? [['t', 'Total ' + tM(tot(d))]] : [])))
      .on('mouseleave', tHT);
  });
  const every = Math.ceil(rows.length / Math.max(1, Math.floor(W / 44)));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickSizeOuter(0).tickValues(rows.map(d => d.year).filter((v, i) => (rows.length - 1 - i) % every === 0)).tickFormat(v => "'" + String(v).slice(2)))
    .call(tCA);
}
function legendTH(el, series) {
  el.replaceChildren();
  series.forEach(s => { const sp = document.createElement('span'); if (s.hatch) sp.className = 'hatch'; else sp.style.setProperty('--sw', s.color); sp.textContent = s.name; el.appendChild(sp); });
}
function emptyTH(el, text) { el.replaceChildren(); const d = document.createElement('div'); d.className = 'empty'; d.textContent = text; el.appendChild(d); }

dash.onData(() => {
  const key = thKey(), T = TH[key], isG = GROUPS.includes(key), isGen = key === 'GEN';
  document.querySelectorAll('#th-pick button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === key)));
  const fw = window.IA.fund(), rg = window.IA.range(), py = window.IA.partialYear();
  // gender uses the CRS whatever the source; everything else follows the source switch
  const source = isGen ? 'crs' : window.IA.src();
  const showImp = isG && window.IA.impOn(), AG = window.IA.impMethod() === 'agency';
  const TY = dash.data('th_years');
  document.getElementById('th-kind').textContent = T.kind + (fw === 'all' ? '' : ' · ' + window.IA.fundName(fw)) + ' · ' + (source === 'crs' ? 'OECD CRS' : 'IATI');
  document.getElementById('th-title').textContent = T.name;
  document.getElementById('th-desc').textContent = T.desc;
  const tiles = [1, 2, 3, 4].map(i => ({ l: document.getElementById('th-k' + i + 'l'), b: document.getElementById('th-k' + i), s: document.getElementById('th-k' + i + 's') }));
  const trend = document.getElementById('c-th-trend'), top = document.getElementById('c-th-top'), note = document.getElementById('th-note');
  if (TY.status !== 'ok') {
    tiles.forEach(t => { t.b.textContent = '—'; t.b.classList.add('dash-skeleton'); });
    if (TY.status === 'error') { tF(trend); tF(top); } else { trend.replaceChildren(); top.replaceChildren(); }
    return;
  }
  const rows = TY.data.filter(r => r.key === key && r.source === source && r.funding === fw);
  const have = new Set(rows.map(r => Number(r.year)));
  const ys = rg.ys.filter(y => have.has(y));
  const year = ys.length ? ys[ys.length - 1] : null;
  const row = rows.find(r => Number(r.year) === year);
  const where = (f) => `key=${key}&year=${year}&source=${source}&funding=${fw}`;
  const put = (t, lab, val, field, sub) => { t.l.textContent = lab; t.b.textContent = val; t.b.classList.remove('dash-skeleton'); setMark(t.b, 'th_years', field, where()); t.s.textContent = sub || ''; t.l.parentElement.hidden = false; };
  tiles.forEach(t => { t.l.parentElement.hidden = false; });
  if (!row) { tiles.forEach(t => { t.b.textContent = '—'; }); emptyTH(trend, 'No data for this range.'); top.replaceChildren(); return; }
  const yl = tY(year), chg = row.change == null ? 'no figure for ' + (year - 1) : tP(row.change) + ' on ' + (year - 1);
  if (isG) {
    put(tiles[0], 'Direct spend · ' + yl, tM(row.direct), 'direct', chg);
    if (showImp) {
      put(tiles[1], 'Imputed via multilaterals · ' + yl, tM(AG ? row.imp_agency : row.imp_oecd), AG ? 'imp_agency' : 'imp_oecd', AG ? 'from each agency\'s own spending' : 'from the OECD\'s figures');
      put(tiles[2], 'Total incl. imputed · ' + yl, tM(AG ? row.total_agency : row.total_oecd), AG ? 'total_agency' : 'total_oecd', 'direct plus imputed');
    } else { tiles[1].l.parentElement.hidden = true; tiles[2].l.parentElement.hidden = true; }
    put(tiles[3], 'Share of country spending · ' + yl, pct(row.share), 'share', row.countries + ' countries funded');
  } else {
    put(tiles[0], (isGen ? 'Gender-marked spending · ' : 'Spending · ') + yl, tM(row.direct), 'direct', chg);
    put(tiles[1], (isGen ? 'Share of screened bilateral ODA' : 'Share of ' + (source === 'crs' ? 'bilateral ODA' : 'all ODA reported in IATI')) + ' · ' + yl, pct(row.share), 'share', isGen ? 'principal and significant, of spending the marker was applied to' : 'all sectors, in this source');
    if (isGen) {
      put(tiles[2], 'Principal objective · ' + yl, tM(row.principal), 'principal', 'gender equality is the main aim');
      put(tiles[3], 'Significant objective · ' + yl, tM(row.significant), 'significant', 'an important secondary aim');
    } else {
      const first = rows.find(r => Number(r.year) === ys[0]);
      put(tiles[2], 'In ' + tY(ys[0]), tM(first ? first.direct : 0), 'direct', 'first year of the range');
      tiles[2].b.setAttribute('data-where', `key=${key}&year=${ys[0]}&source=${source}&funding=${fw}`);
      const span = ys.length > 1 && first && first.direct ? Math.pow(row.direct / first.direct, 1 / (ys.length - 1)) - 1 : null;
      tiles[3].l.parentElement.hidden = span === null;
      if (span !== null) { tiles[3].l.textContent = 'Average yearly growth'; tiles[3].b.textContent = tP(span); tiles[3].b.classList.remove('dash-skeleton'); setMark(tiles[3].b, 'th_years', null, null); tiles[3].s.textContent = tY(ys[0]) + ' to ' + yl; }
    }
  }
  // trend
  document.getElementById('th-trend-h').textContent = 'By year · ' + (ys.length ? ys[0] + '–' + ys[ys.length - 1] : '—');
  const series = isG ? [{ key: 'direct', name: 'Direct spend', color: '#169b62' }].concat(showImp ? [{ key: 'imp', name: 'Imputed: share of multilateral spending', hatch: true }] : [])
    : isGen ? [{ key: 'principal', name: 'Principal', color: '#0b5d43' }, { key: 'significant', name: 'Significant', color: '#6fbf96' }]
    : [{ key: 'direct', name: T.name, color: '#169b62' }];
  legendTH(document.getElementById('th-leg'), series.length > 1 ? series : []);
  setMark(trend, 'th_years');
  const trows = ys.map(y => { const r = rows.find(x => Number(x.year) === y) || {}; return { year: y, direct: r.direct || 0, imp: AG ? r.imp_agency || 0 : r.imp_oecd || 0, principal: r.principal || 0, significant: r.significant || 0 }; });
  trend.classList.remove('dash-skeleton');
  thStack(trend, trows, series, py);
  // largest countries in the last year of the range
  const nmap = {};
  const CY = window.IA.D('country_years');
  if (CY.status === 'ok') CY.data.forEach(r => { nmap[r.code] = r.country; });
  let bars = [], bseries = [], bsrc = '';
  if (isG) {
    const CG = dash.data('country_groups'), IMP = window.IA.imp();
    const mem = new Set(CG.status === 'ok' ? CG.data.filter(r => r.group === key).map(r => r.code) : []);
    const ib = {}; if (showImp && IMP.status === 'ok') IMP.data.filter(r => Number(r.year) === year && mem.has(r.code)).forEach(r => { ib[r.code] = Number(r.eur); nmap[r.code] = nmap[r.code] || r.country; });
    const db = {}; if (CY.status === 'ok') CY.data.filter(r => Number(r.year) === year && mem.has(r.code)).forEach(r => { db[r.code] = Number(r.eur); });
    bars = [...new Set(Object.keys(db).concat(Object.keys(ib)))].map(c => ({ code: c, label: nmap[c] || c, a: db[c] || 0, b: ib[c] || 0 }));
    bars.sort((p, q) => (q.a + q.b) - (p.a + p.b));
    bseries = [{ key: 'a', name: 'Direct', color: '#169b62' }].concat(showImp ? [{ key: 'b', name: 'Imputed', color: '#c99a2e' }] : []);
    bsrc = 'country_groups country_years' + (showImp ? (AG ? ' imputed_agency' : ' imputed') : '');
    document.getElementById('th-top-n').textContent = 'Largest ' + (showImp ? 'by direct plus imputed spending' : 'by direct spending') + ', ' + yl + '. Click a bar to open that country.';
  } else if (isGen) {
    const G = window.IA.D('gender_crs');
    if (G.status === 'ok') {
      const by = {};
      G.data.filter(r => Number(r.year) === year && r.code && r.funding === fw && (r.marker === 'Principal' || r.marker === 'Significant')).forEach(r => { const o = by[r.code] = by[r.code] || { code: r.code, a: 0, b: 0 }; if (r.marker === 'Principal') o.a += Number(r.eur); else o.b += Number(r.eur); });
      bars = Object.values(by).map(o => Object.assign(o, { label: nmap[o.code] || o.code })).sort((p, q) => (q.a + q.b) - (p.a + p.b));
    }
    bseries = [{ key: 'a', name: 'Principal', color: '#0b5d43' }, { key: 'b', name: 'Significant', color: '#6fbf96' }];
    bsrc = 'gender_crs';
    document.getElementById('th-top-n').textContent = 'Largest gender-marked country spending, ' + yl + '. Click a bar to open that country.';
  } else {
    const S = window.IA.D('country_sectors');
    if (S.status === 'ok') {
      const by = {};
      S.data.filter(r => Number(r.year) === year && T.sectors.includes(r.sector) && r.code !== 'IE').forEach(r => { by[r.code] = (by[r.code] || 0) + Number(r.eur); });
      bars = Object.entries(by).map(([c, v]) => ({ code: c, label: nmap[c] || c, a: v })).sort((p, q) => q.a - p.a);
    }
    bseries = [{ key: 'a', name: T.name, color: '#169b62' }];
    bsrc = 'country_sectors';
    document.getElementById('th-top-n').textContent = 'Largest country-allocated ' + T.name.toLowerCase() + ' spending, ' + yl + '. Spending not tied to one country (global funds, regional programmes) is in the totals but not here. Click a bar to open that country.';
  }
  document.getElementById('th-top-h').textContent = 'Largest countries · ' + yl;
  setMark(top, bsrc);
  top.classList.remove('dash-skeleton');
  bars = bars.filter(b => bseries.some(s => b[s.key] > 0)).slice(0, 12);
  if (bars.length) tH(top, bars, bseries, { onClick: r => window.IA.goMap(r.code) });
  else emptyTH(top, 'No country-allocated spending in ' + yl + '.');
  // notes
  const notes = [];
  if (isGen && window.IA.src() === 'iati') notes.push('Gender equality uses OECD CRS figures even with IATI chosen, because Ireland\'s IATI data does not carry the gender marker.');
  if (source === 'crs' && !isGen) notes.push('OECD CRS figures cover bilateral ODA (including earmarked funding through multilaterals) but not core contributions to multilaterals, and run to the latest year the OECD has published.');
  if (isG && fw !== 'all' && window.IA.impWanted()) notes.push('Imputed figures cover all ODA only; switch Funding to All to add them.');
  if (isG && !window.IA.impWanted()) notes.push('Imputed figures are switched off (Imputed in the bar above), so these are direct spending only.');
  if (key === 'FRAGILE' || key === 'EXTREME') notes.push('Fragility lists change between OECD editions; this view applies the 2025 list to every year, so earlier years show today\'s fragile contexts rather than those listed at the time.');
  note.hidden = !notes.length; note.textContent = notes.join(' ');
});

// at-a-glance table
dash.onData(() => {
  const TY = dash.data('th_years'), body = document.querySelector('#t-th-all tbody');
  const fw = window.IA.fund(), rg = window.IA.range(), cur = thKey(), AG = window.IA.impMethod() === 'agency';
  body.replaceChildren();
  if (TY.status !== 'ok') { body.classList.add('dash-skeleton'); return; }
  body.classList.remove('dash-skeleton');
  let lastY = null;
  const add = (label) => { const tr = document.createElement('tr'); tr.className = 'grp'; const td = document.createElement('td'); td.colSpan = 5; td.textContent = label; tr.appendChild(td); body.appendChild(tr); };
  [['Regions and groups', GROUPS], ['Themes', THEMES]].forEach(([lab, keys]) => {
    add(lab);
    keys.forEach(k => {
      const source = k === 'GEN' ? 'crs' : window.IA.src();
      const rows = TY.data.filter(r => r.key === k && r.source === source && r.funding === fw);
      const have = new Set(rows.map(r => Number(r.year))), ys = rg.ys.filter(y => have.has(y));
      const L = rows.find(r => Number(r.year) === ys[ys.length - 1]), F = rows.find(r => Number(r.year) === ys[0]);
      const val = r => !r ? 0 : GROUPS.includes(k) && window.IA.impOn() ? (AG ? r.total_agency : r.total_oecd) : r.direct;
      if (L) lastY = Math.max(lastY || 0, Number(L.year));
      const tr = document.createElement('tr'); tr.dataset.key = k; if (k === cur) tr.className = 'on';
      tr.addEventListener('click', () => { dash.setParams({ theme: k }); document.getElementById('th-main').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      const cells = [TH[k].name + (k === 'GEN' && window.IA.src() === 'iati' ? ' (CRS)' : ''), L ? tM(val(L)) : '—', F ? tM(val(F)) : '—', L && F && val(F) ? tP(val(L) / val(F) - 1) : '—', L ? pct(L.share) : '—'];
      cells.forEach((c, i) => { const td = document.createElement('td'); if (i) td.className = 'n' + (i === 2 ? ' opt' : ''); td.textContent = c; tr.appendChild(td); });
      body.appendChild(tr);
    });
  });
  document.getElementById('th-all-y').textContent = rg.from === null ? '—' : rg.from + '–' + (lastY || rg.to);
  const hs = document.querySelectorAll('#t-th-all th');
  hs[1].textContent = 'Last year'; hs[2].textContent = 'First year';
  document.getElementById('th-all-n').textContent = 'Groups are direct spending' + (window.IA.impOn() ? ' plus imputed (' + (AG ? 'agency spending' : 'OECD figures') + ')' : '') + '; their share is of all country-allocated spending. Themes are sector spending; their share is of all spending in the source. Change compares the first and last years of the range. Click a row to open it above.';
});
})();

(() => {
// ---- what changes when the OECD CRS is chosen
document.getElementById('srcnote-back').addEventListener('click', () => dash.setParams({ src: null }));
const secNote0 = document.getElementById('sec-note').textContent, gSub0 = document.getElementById('g-sub').textContent;
dash.onData(() => {
  const crs = window.IA.src() === 'crs', C = dash.data('country_years_crs');
  const last = C.status === 'ok' ? d3.max(C.data, r => Number(r.year)) : null;
  document.getElementById('srcnote').hidden = !crs;
  document.getElementById('srcnote-t').textContent = 'Ireland\'s aid as reported to the OECD' + (last ? ', 2014 to ' + last + ' (the latest year with project detail)' : '') + ': totals and the bilateral/multilateral split from the OECD DAC1 table, everything else from the Creditor Reporting System (CRS), project by project. The OECD figures are not split by department, so Funding is fixed at All.';
  document.getElementById('sec-note').textContent = crs ? 'Grouped from OECD DAC sector codes, from the OECD CRS: bilateral ODA only, so core contributions to multilaterals and Ireland\'s EU budget share are not included.' : secNote0;
  const chn = document.querySelector('#channels .note'); if (chn) { if (!chn.dataset.t0) chn.dataset.t0 = chn.textContent; chn.textContent = crs ? 'Ireland\'s ODA split as the OECD reports it (DAC1 table): bilateral aid, core contributions to multilateral organisations, and the cost of hosting refugees in Ireland.' : chn.dataset.t0; }
});
})();

(() => {
// ---- grant search: every grant line in the chosen source, filtered and sorted in the browser
(() => {
const { fmtM: gsM, fmtS: gsS, hbars: gsH, vbars: gsV, fail: gsF } = window.IA;
const $ = id => document.getElementById(id);
const F = { q: $('gs-q'), from: $('gs-from'), to: $('gs-to'), place: $('gs-place'), group: $('gs-group'), sector: $('gs-sector'), rec: $('gs-rec'), min: $('gs-min'), gen: $('gs-gen') };
let sortBy = 'eur', shown = 100, last = [], open = new Set(), filled = '';
const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
let cacheKey = '', cache = null;
// rows of the chosen source, with names and descriptions joined on, built once per source and funding
function rowsNow() {
  const crs = window.IA.src() === 'crs';
  const G = window.IA.D('grants'), T = dash.data(window.IA.sid('grant_text')), CY = window.IA.D('country_years'), CG = dash.data('country_groups');
  if (G.status !== 'ok') return { status: G.status };
  const key = window.IA.src() + '|' + window.IA.fund() + '|' + T.status + '|' + CY.status + '|' + CG.status + '|' + G.data.length;
  if (key === cacheKey) return cache;
  const names = {}; if (CY.status === 'ok') CY.data.forEach(r => { names[r.code] = r.country; });
  const desc = new Map(T.status === 'ok' ? T.data.map(r => [r.id, r.description]) : []);
  const groups = {}; if (CG.status === 'ok') CG.data.forEach(r => { (groups[r.group] = groups[r.group] || new Set()).add(r.code); });
  const rows = G.data.map(r0 => {
    const r = /^(null|none|n\/a)$/i.test(r0.recipient || '') ? Object.assign({}, r0, { recipient: '' }) : r0;
    const d = desc.get(crs ? r.tid : r.id) || '';
    const place = r.code ? (names[r.code] || r.code) : (r.place && r.place !== 'Not country-specific' ? r.place + ' (not one country)' : 'Not country-specific');
    return Object.assign({}, r, { y: Number(r.year), e: Number(r.eur), placeName: place, desc: d, hay: norm([r.title, r.recipient, r.category, place, d].join(' ')) });
  });
  cache = { status: 'ok', rows, groups, crs }; cacheKey = key;
  return cache;
}
function opts(sel, list, keepFirst) {
  const v = sel.value;
  sel.replaceChildren(...(keepFirst ? [new Option(keepFirst, '')] : []), ...list.map(([val, lab]) => new Option(lab, val)));
  if ([...sel.options].some(o => o.value === v)) sel.value = v;
}
function fillFilters(C) {
  const ys = [...new Set(C.rows.map(r => r.y))].sort((a, b) => a - b);
  const key = window.IA.src() + ys.join(',') + C.rows.length;
  if (key === filled) return;
  const keepFrom = F.from.value, keepTo = F.to.value;
  opts(F.from, ys.map(y => [y, window.IA.ylab(y)]));
  opts(F.to, ys.map(y => [y, window.IA.ylab(y)]));
  F.from.value = ys.includes(Number(keepFrom)) ? keepFrom : ys[0]; F.to.value = ys.includes(Number(keepTo)) ? keepTo : ys[ys.length - 1];
  const places = d3.rollups(C.rows.filter(r => r.code), v => v[0].placeName, r => r.code).sort((a, b) => a[1].localeCompare(b[1]));
  opts(F.place, [['__none', 'Not country-specific']].concat(places), 'All');
  opts(F.sector, [...new Set(C.rows.map(r => r.category))].sort().map(s => [s, s]), 'All');
  const recs = d3.rollups(C.rows, v => d3.sum(v, r => r.e), r => r.recipient || 'Not published').sort((a, b) => b[1] - a[1]);
  opts(F.rec, recs.map(([n]) => [n, n]), 'All');
  $('gs-rec-l').firstChild.textContent = C.crs ? 'Partner type' : 'Recipient';
  $('gs-th-rec').textContent = C.crs ? 'Partner type' : 'Recipient';
  $('gs-gen-l').hidden = !C.crs;
  filled = key;
}
function match(C) {
  const q = norm(F.q.value.trim()), words = q.split(/\s+/).filter(Boolean);
  const from = Number(F.from.value), to = Number(F.to.value), lo = Math.min(from, to), hi = Math.max(from, to);
  const pl = F.place.value, gp = F.group.value, sec = F.sector.value, rec = F.rec.value, min = Number(F.min.value) || 0, gen = C.crs ? F.gen.value : '';
  const mem = gp && gp !== 'NONE' ? C.groups[gp] || new Set() : null;
  return C.rows.filter(r => r.y >= lo && r.y <= hi && r.e >= min
    && (!pl || (pl === '__none' ? !r.code : r.code === pl))
    && (!gp || (gp === 'NONE' ? !r.code : mem.has(r.code)))
    && (!sec || r.category === sec) && (!rec || (r.recipient || 'Not published') === rec)
    && (!gen || (gen === 'pm' ? r.gender === 'Principal' || r.gender === 'Significant' : r.gender === gen))
    && words.every(w => r.hay.includes(w)));
}
function sortRows(rows) {
  const s = rows.slice();
  if (sortBy === 'year') s.sort((a, b) => b.y - a.y || b.e - a.e);
  else if (sortBy === 'title') s.sort((a, b) => a.title.localeCompare(b.title) || b.e - a.e);
  else s.sort((a, b) => b.e - a.e);
  return s;
}
function draw() {
  if (pageHidden()) return;
  const C = rowsNow(), tb = document.querySelector('#t-gs tbody');
  ['gs-n', 'gs-sum', 'gs-top'].forEach(id => { const el = $(id); el.dataset.src0 = 'grants'; el.setAttribute('data-source', window.IA.sid('grants')); });
  ['gs-years', 'gs-secs', 't-gs'].forEach(id => { const el = $(id); el.dataset.src0 = 'grants'; el.setAttribute('data-source', window.IA.sid('grants')); });
  $('gs-lead').textContent = window.IA.src() === 'crs'
    ? 'Every project line Ireland reported to the OECD Creditor Reporting System, 2014 to the latest year published, including regional and global lines. Core contributions to multilaterals appear as one line a year, because the CRS does not list them. The CRS names the type of partner (NGO, multilateral, public sector) rather than the organisation.'
    : 'Every grant line in Ireland\'s IATI data, for every country and year, including spending that is not tied to one country (core contributions, global programmes, refugee costs in Ireland). Filter by year, place, sector, recipient and size, then tap a grant to read its description.';
  if (C.status !== 'ok') { tb.replaceChildren(); if (C.status === 'error') gsF(tb); return; }
  fillFilters(C);
  const rows = match(C); last = rows;
  const tot = d3.sum(rows, r => r.e);
  $('gs-n').textContent = d3.format(',')(rows.length); $('gs-n-s').textContent = 'of ' + d3.format(',')(C.rows.length) + ' lines' + (window.IA.fund() === 'all' ? '' : ' · ' + window.IA.fundName());
  $('gs-sum').textContent = gsM(tot);
  const lo = Math.min(Number(F.from.value), Number(F.to.value)), hi = Math.max(Number(F.from.value), Number(F.to.value));
  $('gs-sum-s').textContent = lo === hi ? 'in ' + window.IA.ylab(lo) : window.IA.ylab(lo) + ' to ' + window.IA.ylab(hi);
  const byRec = d3.rollups(rows, v => d3.sum(v, r => r.e), r => r.recipient || 'Not published').sort((a, b) => b[1] - a[1]);
  $('gs-top').textContent = byRec.length ? byRec[0][0] : '—';
  $('gs-top-s').textContent = byRec.length ? gsM(byRec[0][1]) + (tot ? ' · ' + d3.format('.0%')(byRec[0][1] / tot) + ' of the total' : '') : '';
  // charts
  const ys = d3.range(lo, hi + 1);
  const byY = new Map(d3.rollups(rows, v => d3.sum(v, r => r.e), r => r.y));
  const yc = $('gs-years');
  if (rows.length) gsV(yc, ys.map(y => ({ year: y, eur: byY.get(y) || 0 })), { height: 180, label: v => gsS(v) }); else yc.replaceChildren();
  const sc = $('gs-secs');
  const bySec = d3.rollups(rows, v => d3.sum(v, r => r.e), r => r.category).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, a]) => ({ label, a }));
  if (bySec.length) gsH(sc, bySec, [{ key: 'a', name: 'Total', color: '#169b62' }], {}); else sc.replaceChildren();
  // results
  $('gs-res-h').textContent = rows.length ? (rows.length > shown ? 'Grants · showing ' + d3.format(',')(shown) + ' of ' + d3.format(',')(rows.length) : 'Grants · ' + d3.format(',')(rows.length)) : 'Grants';
  document.querySelectorAll('#gs-sort button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === sortBy)));
  tb.replaceChildren();
  if (!rows.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.className = 'ia-gs-empty'; td.textContent = 'No grants match these filters.'; tr.appendChild(td); tb.appendChild(tr); $('gs-more').hidden = true; return; }
  sortRows(rows).slice(0, shown).forEach(r => {
    const tr = document.createElement('tr'); tr.className = 'g'; tr.dataset.key = r.key; tr.tabIndex = 0;
    const cells = [window.IA.ylab(r.y), r.title, r.placeName, r.recipient || 'Not published', r.category, gsM(r.e)];
    const cls = ['', 't', 'opt', 'opt', 'opt2', 'n'];
    cells.forEach((c, i) => { const td = document.createElement('td'); if (cls[i]) td.className = cls[i]; td.textContent = c; tr.appendChild(td); });
    const dr = document.createElement('tr'); dr.className = 'gd'; dr.hidden = !open.has(r.key);
    const dc = document.createElement('td'); dc.colSpan = 6;
    const p = document.createElement('span'); p.textContent = r.desc || 'No description published beyond the title.';
    const meta = document.createElement('span'); meta.className = 'ia-gd-meta';
    window.IA.grantMeta(meta, r, r.placeName + ' · ' + r.category + ' · ' + (r.recipient || 'recipient not published') + (r.funding === 'v27' ? ' · Irish Aid (Vote 27)' : r.funding === 'other' ? ' · other ODA' : ''));
    dc.append(p, meta); dr.appendChild(dc);
    tr.classList.toggle('open', open.has(r.key));
    const tog = () => { const on = dr.hidden; dr.hidden = !on; tr.classList.toggle('open', on); on ? open.add(r.key) : open.delete(r.key); };
    tr.addEventListener('click', tog); tr.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tog(); } });
    tb.append(tr, dr);
  });
  $('gs-more').hidden = rows.length <= shown;
}
const pageHidden = () => $('grantsearch').hidden;
let t0 = null;
F.q.addEventListener('input', () => { clearTimeout(t0); t0 = setTimeout(() => { shown = 100; draw(); }, 180); });
Object.entries(F).filter(([k]) => k !== 'q').forEach(([, el]) => el.addEventListener('change', () => { shown = 100; draw(); }));
document.querySelectorAll('#gs-sort button').forEach(b => b.addEventListener('click', () => { sortBy = b.dataset.s; shown = 100; draw(); }));
$('gs-more').addEventListener('click', () => { shown += 100; draw(); });
$('gs-reset').addEventListener('click', () => {
  F.q.value = ''; ['place', 'group', 'sector', 'rec', 'gen'].forEach(k => { F[k].value = ''; }); F.min.value = '0';
  F.from.value = F.from.options[0] ? F.from.options[0].value : ''; F.to.value = F.to.options.length ? F.to.options[F.to.options.length - 1].value : '';
  shown = 100; draw();
});
$('gs-csv').addEventListener('click', () => {
  const esc = v => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const head = ['year', 'country_or_place', 'title', window.IA.src() === 'crs' ? 'partner_type' : 'recipient', 'sector', 'eur', 'funding', 'id', 'description'];
  const body = sortRows(last).map(r => [r.y, r.placeName, r.title, r.recipient, r.category, r.e, r.funding, r.id, r.desc].map(esc).join(','));
  const blob = new Blob(['﻿' + [head.join(',')].concat(body).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'irish-aid-grants-' + (window.IA.src() === 'crs' ? 'oecd' : 'iati') + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
});
dash.onData(draw);
})();
})();
