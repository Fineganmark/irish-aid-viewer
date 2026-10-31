/* Irish Aid data viewer — small runtime that loads the bundled data and
   gives the page scripts the same `dash` helpers they were written against. */
(function () {
  'use strict';
  var RAW = window.IA_DATA || {};
  var META = RAW.meta || {};

  // Year settings come from the data bundle, so a data refresh moves them on.
  var years = (META.years || []).map(Number);
  window.IA_CFG = {
    years: years,
    latest: Number(META.latest),
    full: Number(META.full),
    partial: !!META.partial,
    snapshot: META.snapshot || '',
    defaultCountry: META.default_country || ''
  };

  var SOURCES = {
    totals: { csv: 'totals' },
    countries: { csv: 'countries' },
    sectors: { csv: 'sectors_by_year' },
    country_years: { csv: 'country_years' },
    country_sectors: { csv: 'country_sectors' },
    grants: { csv: 'grants' },
    channels: { csv: 'channels' },
    official: { csv: 'official' },
    imputed: { csv: 'imputed' },
    attribution: { csv: 'attribution' },
    data_info: { csv: 'data_info' },
    gap_fills: { csv: 'gap_fills' },
    imputed_agency: { csv: 'imputed_agency' },
    agency_contributions: { csv: 'agency_contributions' },
    grant_text: { csv: 'grant_text' },
    countries_crs: { csv: 'countries_crs' },
    country_years_crs: { csv: 'country_years_crs' },
    country_sectors_crs: { csv: 'country_sectors_crs' },
    sectors_crs: { csv: 'sectors_by_year_crs' },
    gender_crs: { csv: 'gender_crs' },
    country_groups: { csv: 'country_groups' },
    totals_crs: { csv: 'totals_crs' },
    channels_crs: { csv: 'channels_crs' },
    grants_crs: { csv: 'grants_crs' },
    grant_text_crs: { csv: 'grant_text_crs' },
    imputed_agency_detail: { csv: 'imputed_agency_detail' },
    agency_lines: { csv: 'agency_lines' },
    imputed_core: { csv: 'imputed_core' },
    outlines: { json: 'outlines' }
  };

  // The grant tables live in data/data-grants.js (about 80% of the data). Only signed-in users see
  // them, so the page loads that file after sign-in (gate.js calls IA_needGrants) instead of on
  // every visit. Until it arrives they report 'loading' and the grant views show a placeholder.
  var LAZY = { grants: 1, grant_text: 1, grants_crs: 1, grant_text_crs: 1 };
  var grantsAsked = false;
  window.IA_needGrants = function () {
    if (grantsAsked || typeof RAW.grants === 'string') return;
    grantsAsked = true;
    var el = document.createElement('script');
    el.src = window.IA_GRANTS_SRC || 'data/data-grants.js';
    el.onerror = function () { grantsAsked = false; window.IA_grantsFailed = true; schedule(); waiting.splice(0).forEach(function (f) { f(); }); };
    document.head.appendChild(el);
  };
  var waiting = [];
  window.IA_grantsLoaded = function () { RAW = window.IA_DATA; schedule(); waiting.splice(0).forEach(function (f) { f(); }); };
  // a promise that settles once the grant tables are in (or could not be loaded)
  window.IA_grantsReady = function () {
    return new Promise(function (res) {
      if (typeof RAW.grants === 'string' || window.IA_grantsFailed) return res();
      waiting.push(res); window.IA_needGrants();
    });
  };

  var cache = {};
  function load(id) {
    if (cache[id]) return cache[id];
    var s = SOURCES[id];
    if (!s) return { status: 'missing', data: [], columns: [], message: 'Unknown source ' + id };
    if (s.csv && LAZY[s.csv] && typeof RAW[s.csv] !== 'string') {
      return window.IA_grantsFailed ? { status: 'error', data: [], columns: [], message: 'Grant data could not be loaded' } : { status: 'loading', data: [], columns: [] };
    }
    try {
      if (s.csv && typeof RAW[s.csv] === 'string') {
        var rows = d3.csvParse(RAW[s.csv]);
        cache[id] = { status: 'ok', data: rows, columns: rows.columns || [] };
      } else if (s.json && RAW[s.json]) {
        cache[id] = { status: 'ok', data: RAW[s.json], columns: [] };
      } else {
        cache[id] = { status: 'error', data: [], columns: [], message: 'Data file not found' };
      }
    } catch (e) {
      cache[id] = { status: 'error', data: [], columns: [], message: String(e) };
    }
    return cache[id];
  }

  var calcs = {};
  var calcCache = {};
  function runCalc(id) {
    if (calcCache[id]) return calcCache[id];
    var c = calcs[id];
    var inputs = c.inputs.map(function (k) { return calcs[k] ? runCalc(k) : load(k); });
    var bad = inputs.filter(function (x) { return x.status !== 'ok'; })[0];
    if (bad) return { status: bad.status, data: [], columns: [] };
    try {
      var out = c.fn.apply(null, inputs.map(function (x) { return x.data; }));
      calcCache[id] = { status: 'ok', data: out, columns: [] };
    } catch (e) {
      calcCache[id] = { status: 'error', data: [], columns: [], message: String(e) };
    }
    return calcCache[id];
  }

  var DEFAULTS = {
    country: window.IA_CFG.defaultCountry,
    year: window.IA_CFG.full,
    sections: 'global,country',
    funding: 'all'
  };
  var STORE = 'irish-aid-viewer:params';
  var params = Object.assign({}, DEFAULTS);
  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && saved.snapshot === window.IA_CFG.snapshot) params = Object.assign(params, saved.params || {});
  } catch (e) { /* storage unavailable: use defaults */ }

  var callbacks = [];
  var scheduled = false;
  function runAll() {
    scheduled = false;
    callbacks.forEach(function (fn) {
      try { fn(); } catch (e) { if (window.console) console.error(e); }
    });
  }
  function schedule() { if (!scheduled) { scheduled = true; requestAnimationFrame(runAll); } }

  window.dash = {
    data: function (id) { return calcs[id] ? runCalc(id) : load(id); },
    onData: function (fn) { callbacks.push(fn); try { fn(); } catch (e) { if (window.console) console.error(e); } },
    calc: function (id, def) { calcs[id] = def; },
    loader: function () {},
    params: function () { return Object.assign({}, params); },
    setParams: function (p) {
      Object.keys(p).forEach(function (k) { if (p[k] === null || p[k] === undefined) delete params[k]; else params[k] = p[k]; });
      try { var keep = Object.assign({}, params); delete keep.page; localStorage.setItem(STORE, JSON.stringify({ snapshot: window.IA_CFG.snapshot, params: keep })); } catch (e) { /* ignore */ }
      schedule();
    },
    resetParams: function () { params = Object.assign({}, DEFAULTS); schedule(); },
    setLink: function (name) { try { history.replaceState(null, '', '#' + name); } catch (e) { /* ignore */ } },
    refresh: function () {},
    colors: ['#169b62', '#c99a2e', '#5bb89a', '#a88a3c', '#7f8f89', '#3a7ca5', '#b05a3c', '#6c5b9e']
  };

  var lastW = window.innerWidth;
  window.addEventListener('resize', function () {
    if (Math.abs(window.innerWidth - lastW) > 4) { lastW = window.innerWidth; schedule(); }
  });

  // fill in year labels and the data date written into the page
  document.addEventListener('DOMContentLoaded', function () {
    // no sign-in on this copy (opened from disk, single file): load the grants straight away
    if (!document.getElementById('ia-gate')) window.IA_needGrants();
    var cfg = window.IA_CFG;
    document.querySelectorAll('.iy-latest').forEach(function (e) { e.textContent = cfg.latest; });
    document.querySelectorAll('.iy-full').forEach(function (e) { e.textContent = cfg.full; });
    document.querySelectorAll('.iy-snap').forEach(function (e) { e.textContent = cfg.snapshot; });
    document.querySelectorAll('.iy-partial').forEach(function (e) { e.hidden = !cfg.partial; });
  });
})();
