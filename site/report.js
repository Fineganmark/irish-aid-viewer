/* Irish Aid data viewer — country PDF overview (restricted).
   Adds a "PDF overview" button to the country panel. It shows only for signed-in users whose email address is a
   document in the Firestore collection reportUsers (Mark adds and removes them in the Firebase console; see
   releases/v25/SETUP-reports.md). The PDF is built in the browser with jsPDF, which is loaded only when the
   button is pressed. Country facts come from the World Bank API at that moment (directly, or through the
   site's /wb/ rewrite in _redirects if the browser blocks the direct call); UN and OECD country lists come
   from the viewer's own data. The report states facts and their sources only: it makes no judgements. */
(function () {
  'use strict';
  var cfg = window.IA_AUTH || {};
  var COLL = cfg.reportCollection || 'reportUsers';
  var WB_URLS = ['https://api.worldbank.org/v2', 'wb/v2'];
  var html = document.documentElement;
  var panel = document.getElementById('panel'), pname = document.getElementById('p-name');
  if (!panel || !pname || !window.dash || !window.IA) return;

  // ---- the button (hidden unless the account is on the list) ----
  var st = document.createElement('style');
  st.textContent =
    '.rp-bar{display:none;align-items:center;gap:8px;flex-wrap:wrap;margin:-2px 0 10px}' +
    'html.ia-report:not(.ia-guest) .rp-bar{display:flex}' +
    '.rp-btn{font:inherit;font-size:var(--cds-font-size-caption,12px);font-weight:600;padding:5px 12px;border-radius:999px;border:1px solid #0b5d43;background:#0b5d43;color:#fff;cursor:pointer;display:inline-flex;align-items:center;gap:6px}' +
    '.rp-btn:hover{background:#169b62;border-color:#169b62}' +
    '.rp-btn[disabled]{opacity:.5;cursor:default;background:#0b5d43}' +
    '.rp-msg{font-size:var(--cds-font-size-caption,12px);color:var(--color-fg-muted,#555)}';
  document.head.appendChild(st);
  var bar = document.createElement('div');
  bar.className = 'rp-bar';
  bar.innerHTML = '<button type="button" class="rp-btn" id="rp-btn" title="Download a PDF overview of this country">' +
    '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M7 1h2v8.6l3-3 1.4 1.4L8 13.4 2.6 8 4 6.6l3 3zM2 14h12v2H2z"/></svg>PDF overview</button>' +
    '<span class="rp-msg" id="rp-msg" role="status"></span>';
  pname.parentNode.insertBefore(bar, pname.nextSibling);
  var btn = document.getElementById('rp-btn'), msg = document.getElementById('rp-msg');
  var busy = false, user = null;
  var say = function (t) { msg.textContent = t || ''; };

  var current = function () { var c = dash.params().country; return c && c !== 'IE' ? c : null; };
  dash.onData(function () { if (!busy) { btn.disabled = !current(); btn.title = current() ? 'Download a PDF overview of this country' : 'Pick a country first'; } });

  // ---- who may use it: a document named after the user's email in the Firestore collection ----
  var allowed = function (u) {
    var email = (u.email || '').toLowerCase();
    if (!cfg.projectId || !email) return Promise.resolve(false);
    return u.getIdToken().then(function (tok) {
      var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(cfg.projectId) +
        '/databases/(default)/documents/' + encodeURIComponent(COLL) + '/' + encodeURIComponent(email);
      return fetch(url, { headers: { Authorization: 'Bearer ' + tok } }).then(function (r) { return r.ok; });
    }).catch(function () { return false; });
  };
  var setAllowed = function (on) { html.classList.toggle('ia-report', !!on); };
  setAllowed(false);
  if (window.firebase && firebase.apps && firebase.apps.length) {
    firebase.auth().onAuthStateChanged(function (u) {
      user = u && u.emailVerified ? u : null;
      if (!user) return setAllowed(false);
      allowed(user).then(function (ok) { if (user === u) setAllowed(ok); });
    });
  }

  // file names carry their version (?v=…, from build_app.py) so browsers can keep them cached
  var asset = window.IA_ASSET || function (p) { return p; };
  // ---- loading jsPDF on first use ----
  var loaded = null;
  var script = function (src) {
    return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load ' + src)); }; document.head.appendChild(s); });
  };
  var libs = function () {
    if (!loaded) loaded = script(asset('vendor/jspdf.umd.min.js')).then(function () { return script(asset('vendor/jspdf.plugin.autotable.min.js')); });
    return loaded;
  };
  // full grant descriptions (the page's own data keeps the first 400 characters); IATI only, fetched on first use
  var fullText = null;
  var fullTexts = function () {
    if (!fullText) fullText = fetch(asset('data/grant_text_full.json')).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () { fullText = null; return {}; });
    return fullText;
  };

  // ---- World Bank facts, fetched at the time the report is made ----
  var IND = [
    ['pop', 'SP.POP.TOTL'], ['urban', 'SP.URB.TOTL.IN.ZS'], ['gdppc', 'NY.GDP.PCAP.CD'], ['gnipc', 'NY.GNP.PCAP.CD'],
    ['growth', 'NY.GDP.MKTP.KD.ZG'], ['pov', 'SI.POV.DDAY'], ['life', 'SP.DYN.LE00.IN'], ['u5', 'SH.DYN.MORT'],
    ['lit', 'SE.ADT.LITR.ZS'], ['elec', 'EG.ELC.ACCS.ZS'], ['water', 'SH.H2O.BASW.ZS'], ['oda', 'DT.ODA.ODAT.GN.ZS']
  ];
  var getJSON = function (url, ms) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 10000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); },
      function (e) { clearTimeout(t); throw e; });
  };
  var worldBank = function (code) {
    var tryBase = function (i) {
      if (i >= WB_URLS.length) return Promise.reject(new Error('World Bank not reachable'));
      return getJSON(WB_URLS[i] + '/country/' + code + '?format=json', 8000)
        .then(function (j) { if (!Array.isArray(j) || !j[1]) throw new Error('no country'); return { base: WB_URLS[i], meta: j[1][0] }; })
        .catch(function () { return tryBase(i + 1); });
    };
    return tryBase(0).then(function (w) {
      return Promise.all(IND.map(function (d) {
        return getJSON(w.base + '/country/' + code + '/indicator/' + d[1] + '?format=json&mrnev=1&per_page=1', 10000)
          .then(function (j) { var r = j && j[1] && j[1][0]; return r && r.value !== null ? { key: d[0], id: d[1], name: r.indicator.value, value: Number(r.value), year: r.date } : null; })
          .catch(function () { return null; });
      })).then(function (rows) {
        var ind = {}; rows.forEach(function (r) { if (r) ind[r.key] = r; });
        return { meta: w.meta, ind: ind };
      });
    }).catch(function () { return null; });
  };

  // UN LDC graduation dates (UNCTAD, UN list of least developed countries)
  var LDC_GRAD = { BD: 2026, LA: 2026, NP: 2026, SB: 2027, KH: 2029, SN: 2029 };

  // ---- text helpers ----
  // the PDF's built-in fonts cover Windows-1252 only; swap anything else for a near equivalent
  var CP1252 = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  var T = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[≈]/g, '~').replace(/[Σ]/g, 'sum').replace(/[−]/g, '-').replace(/[  ]/g, ' ')
      .replace(/[^\x20-\x7e\xa0-\xff]/g, function (c) { return CP1252.indexOf(c) >= 0 ? c : (c.normalize ? c.normalize('NFD').replace(/[^\x20-\x7e]/g, '') : '') || '?'; });
  };
  var eur = function (v) { return '€' + d3.format(',.0f')(v); };
  var pct = function (v, d) { return d3.format('.' + (d === undefined ? 0 : d) + '%')(v); };
  var big = function (v) { return v >= 1e9 ? d3.format('.2f')(v / 1e9) + ' billion' : v >= 1e6 ? d3.format('.1f')(v / 1e6) + ' million' : d3.format(',.0f')(v); };
  var usdm = function (v) { return 'US$' + (v >= 1 ? d3.format(',.2f')(v) + 'm' : d3.format(',.0f')(v * 1000) + 'k'); };
  var longDate = function (d) { return d.getDate() + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()] + ' ' + d.getFullYear(); };
  var list = function (a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };

  // ---- everything the report needs, read the same way the page reads it ----
  function gather(code) {
    var IA = window.IA, rg = IA.range(), f = IA.fund(), py = IA.partialYear();
    var rows = function (id) { var r = dash.data(id); return r.status === 'ok' && Array.isArray(r.data) ? r.data : []; };
    var D = function (id) { var r = IA.D(id); return r.status === 'ok' && Array.isArray(r.data) ? r.data : []; };
    var inR = function (y) { return rg.ys.indexOf(Number(y)) >= 0; };
    var cy = D('country_years').filter(function (r) { return r.code === code; });
    var outl = rows('outlines'), o = outl.filter(function (r) { return r.code === code; })[0];
    var name = (cy[0] && cy[0].country) || (o && o.name) || code;
    var dir = new Map(cy.map(function (r) { return [Number(r.year), Number(r.eur)]; }));
    var impO = new Map(rows('imputed').filter(function (r) { return r.code === code; }).map(function (r) { return [Number(r.year), r]; }));
    var impA = new Map(rows('imputed_agency').filter(function (r) { return r.code === code; }).map(function (r) { return [Number(r.year), r]; }));
    if (!o && cy[0]) name = cy[0].country;
    if (name === code) { var ir = rows('imputed').filter(function (r) { return r.code === code; })[0]; if (ir) name = ir.country; }
    var sec = d3.rollups(D('country_sectors').filter(function (r) { return r.code === code && inR(r.year); }), function (v) { return d3.sum(v, function (r) { return Number(r.eur); }); }, function (r) { return r.sector; })
      .filter(function (d) { return d[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; });
    var GT = dash.data(IA.sid('grant_text')), desc = new Map(GT.status === 'ok' ? GT.data.map(function (r) { return [r.id, r.description]; }) : []);
    var grantsTo = D('grants').filter(function (r) { return r.code === code && Number(r.year) === rg.to && Number(r.eur) > 0; }).sort(function (a, b) { return Number(b.eur) - Number(a.eur); })
      .map(function (r) { return Object.assign({}, r, { desc: (desc.get(IA.src() === 'crs' ? r.tid : r.id) || '').trim() }); });
    var col = 'eur_' + rg.to;
    var ranked = D('countries').filter(function (r) { return r.code !== 'IE' && Number(r[col]) > 0; }).sort(function (a, b) { return Number(b[col]) - Number(a[col]); });
    var rank = ranked.findIndex(function (r) { return r.code === code; });
    var groups = rows('country_groups').filter(function (r) { return r.code === code; }).map(function (r) { return r.group; });
    var info = {}; rows('data_info').forEach(function (r) { info[r.item] = r.date; });
    var attr = rows('attribution').filter(function (r) { return Number(r.year) === rg.to; })[0] || null;
    return {
      code: code, name: name, rg: rg, fund: f, fundName: IA.fundName(f), src: IA.src(), method: IA.impMethod(), impOn: !IA.impWanted || IA.impWanted(), py: py, ylab: IA.ylab,
      dir: dir, impO: impO, impA: impA, sec: sec, grants: grantsTo, rank: rank, ranked: ranked.length, groups: groups, info: info, attr: attr,
      outlines: outl, hasOutline: !!o
    };
  }

  // ---- the PDF ----
  var GREEN = '#169b62', DARK = '#0b5d43', GOLD = '#c99a2e', GOLD_L = '#e6cf98', INK = '#1d2622', MUTED = '#5f6b66', LINE = '#d5dcd9', SEA = '#eef3f1', LAND = '#dfe5e2';
  var PW = 210, PH = 297, M = 16, CW = PW - 2 * M, TOP = 22, BOT = PH - 18;

  function build(G, WB) {
    var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    var y = 0, now = new Date();
    var span = G.rg.from === G.rg.to ? G.ylab(G.rg.to) : G.rg.from + '–' + G.ylab(G.rg.to);
    var srcName = G.src === 'crs' ? 'OECD Creditor Reporting System (CRS)' : 'Ireland\'s IATI data';
    var showImp = G.fund === 'all' && G.impOn;
    var impMap = G.method === 'agency' ? G.impA : G.impO, methName = G.method === 'agency' ? 'agency spending' : 'OECD figures';
    var font = function (style, size, color) { doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size || 9.5); doc.setTextColor(color || INK); };
    var newPage = function () { doc.addPage(); y = TOP; };
    var need = function (h) { if (y + h > BOT) newPage(); };
    var h2 = function (t) { need(16); y += 3; font('bold', 13, DARK); doc.text(T(t), M, y); y += 2; doc.setDrawColor(GREEN); doc.setLineWidth(0.5); doc.line(M, y, M + 18, y); y += 5.5; };
    var h3 = function (t) { need(12); y += 1.5; font('bold', 10.5, INK); doc.text(T(t), M, y); y += 5; };
    var para = function (t, o) {
      o = o || {}; font(o.bold ? 'bold' : 'normal', o.size || 9.5, o.color || INK);
      var lh = (o.size || 9.5) * 0.47, x = M + (o.indent || 0), w = CW - (o.indent || 0);
      doc.splitTextToSize(T(t), w).forEach(function (ln) { need(lh); doc.text(ln, x, y); y += lh; });
      y += o.after === undefined ? 2.2 : o.after;
    };
    var bullets = function (items, num) {
      items.forEach(function (it, i) {
        font('normal', 9.5, INK);
        var lines = doc.splitTextToSize(T(it), CW - 5), lh = 4.45;
        need(lh * Math.min(2, lines.length));
        if (num) { font('bold', 9.5, GREEN); doc.text(String(i + 1) + '.', M, y); font('normal', 9.5, INK); }
        else { doc.setFillColor(GREEN); doc.circle(M + 1.3, y - 1.1, 0.7, 'F'); }
        lines.forEach(function (ln) { need(lh); doc.text(ln, M + 5, y); y += lh; });
        y += 1.2;
      });
      y += 1;
    };
    var table = function (head, body, opts) {
      opts = opts || {};
      window.autoTable(doc, Object.assign({
        startY: y, head: [head.map(T)], body: body.map(function (r) { return r.map(function (c) { return c && typeof c === 'object' ? Object.assign({}, c, { content: T(c.content) }) : T(c); }); }), theme: 'plain',
        margin: { left: M, right: M, top: TOP, bottom: PH - BOT },
        styles: { font: 'helvetica', fontSize: 8.3, cellPadding: { top: 1.3, bottom: 1.3, left: 1.6, right: 1.6 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.15 } },
        headStyles: { fontStyle: 'bold', textColor: '#ffffff', fillColor: DARK, lineWidth: 0 },
        alternateRowStyles: { fillColor: '#f5f8f6' }
      }, opts));
      y = doc.lastAutoTable.finalY + 4;
    };

    // page 1 header band
    doc.setFillColor(DARK); doc.rect(0, 0, PW, 34, 'F');
    doc.setFillColor(GOLD); doc.rect(0, 34, PW, 1.2, 'F');
    font('normal', 8.5, '#cfe7dc'); doc.text('IRISH AID DATA VIEWER · COUNTRY OVERVIEW', M, 10);
    font('bold', 21, '#ffffff'); doc.text(T('Irish aid to ' + G.name), M, 21);
    font('normal', 9.5, '#e8f3ee');
    doc.text(T(span + ' · ' + srcName + ' · Funding: ' + G.fundName + (showImp ? ' · Imputed by ' + methName : '')), M, 28.5);
    y = 43;

    // map and key figures
    var mapW = 92, mapH = 72;
    drawMap(doc, G, M, y, mapW, mapH);
    var kx = M + mapW + 6, kw = CW - mapW - 6, ky = y;
    var tot = d3.sum(G.rg.ys, function (yy) { return G.dir.get(yy) || 0; });
    var dTo = G.dir.get(G.rg.to) || 0, dPrev = G.dir.get(G.rg.to - 1);
    var iTo = impMap.get(G.rg.to), iv = iTo ? Number(iTo.eur) : 0;
    var figs = [
      G.rg.ys.length > 1 ? ['Direct spending, ' + span, eur(tot), 'An average of ' + eur(tot / G.rg.ys.length) + ' a year', 0] : null,
      ['Direct spending, ' + G.ylab(G.rg.to), eur(dTo), dPrev ? (dTo ? (dTo >= dPrev ? 'Up ' : 'Down ') + pct(Math.abs(dTo / dPrev - 1), 1) + ' on ' + (G.rg.to - 1) : 'None recorded; ' + eur(dPrev) + ' in ' + (G.rg.to - 1)) : '', 0],
      G.rank >= 0 ? ['Rank among recipient countries, ' + G.ylab(G.rg.to), (G.rank + 1) + ' of ' + G.ranked, 'By direct spending (' + G.fundName + ')', 0] : null,
      showImp ? ['Imputed via multilaterals, ' + G.ylab(G.rg.to), iTo ? eur(iv) : 'None recorded', 'Ireland\'s share of multilateral spending (' + methName + ')', 1] : null,
      showImp ? ['Direct plus imputed, ' + G.ylab(G.rg.to), eur(dTo + iv), dTo + iv > 0 ? pct(iv / (dTo + iv)) + ' of it imputed' : '', 1] : null
    ].filter(Boolean);
    var fh = Math.min(mapH / figs.length, 19);
    figs.forEach(function (fg, i) {
      var yy = ky + i * fh;
      doc.setFillColor(fg[3] ? '#fbf6ea' : '#f1f7f4'); doc.rect(kx, yy, kw, fh - 1.6, 'F');
      doc.setFillColor(fg[3] ? GOLD : GREEN); doc.rect(kx, yy, 1.2, fh - 1.6, 'F');
      font('normal', 7.8, MUTED); doc.text(T(fg[0]), kx + 4, yy + 4.6);
      font('bold', 13, INK); doc.text(T(fg[1]), kx + 4, yy + 10.2);
      if (fg[2]) { font('normal', 7.4, MUTED); doc.text(doc.splitTextToSize(T(fg[2]), kw - 7)[0], kx + 4, yy + 13.4); }
    });
    y = ky + mapH + 7;

    // country profile
    h2('Country profile');
    var prof = profile(G, WB);
    prof.paras.forEach(function (p) { para(p); });
    if (prof.rows.length) {
      table(['Indicator', 'Value', 'Year'], prof.rows, { columnStyles: { 1: { halign: 'right', cellWidth: 30 }, 2: { halign: 'right', cellWidth: 14 } } });
      para('Source: World Bank, World Development Indicators (api.worldbank.org), most recent value available for each indicator, retrieved ' + longDate(now) + '. Indicator names are as the World Bank publishes them.', { size: 7.6, color: MUTED });
    }

    // Irish funding
    h2('Irish funding to ' + G.name);
    para(fundingText(G, tot));
    var yrs = G.rg.ys;
    if (yrs.length > 1) { need(64); drawTrend(doc, G, impMap, showImp, M, y, CW, 56); y += 62; }
    var trows = yrs.map(function (yy) {
      var d = G.dir.get(yy) || 0, o = G.impO.get(yy), a = G.impA.get(yy);
      var r = [G.ylab(yy), d ? eur(d) : '—'];
      if (showImp) r.push(o ? eur(Number(o.eur)) + (Number(o.scale) !== 1 ? ' (est.)' : '') : '—', a ? eur(Number(a.eur)) : '—', eur(d + (impMap.get(yy) ? Number(impMap.get(yy).eur) : 0)));
      return r;
    });
    if (yrs.length > 1) {
      var sd = d3.sum(yrs, function (yy) { return G.dir.get(yy) || 0; });
      var so = d3.sum(yrs, function (yy) { return G.impO.get(yy) ? Number(G.impO.get(yy).eur) : 0; }), sa = d3.sum(yrs, function (yy) { return G.impA.get(yy) ? Number(G.impA.get(yy).eur) : 0; });
      trows.push(['Total', eur(sd)].concat(showImp ? [eur(so), eur(sa), eur(sd + (G.method === 'agency' ? sa : so))] : []));
    }
    var th = ['Year', 'Direct spending'].concat(showImp ? ['Imputed: OECD figures', 'Imputed: agency spending', 'Direct + imputed (' + methName + ')'] : []);
    table(th, trows, { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }, didParseCell: function (c) { if (c.section === 'body' && c.row.index === trows.length - 1 && yrs.length > 1) c.cell.styles.fontStyle = 'bold'; if (c.section === 'head' && c.column.index > 0) c.cell.styles.halign = 'right'; } });
    if (!G.impOn) para('Imputed figures (Ireland\'s share of multilateral spending) are switched off in the viewer, so this report shows direct spending only.', { size: 8.2, color: MUTED });
    else if (!showImp) para('Imputed figures cover all of Ireland\'s ODA together and cannot be split by funding source, so they are left out while Funding is set to ' + G.fundName + '. They are explained in full in the section on imputed figures below.', { size: 8.2, color: MUTED });
    if (G.py && yrs.indexOf(G.py) >= 0) para(G.py + '*: figures for ' + G.py + ' may be incomplete; Ireland is still publishing its data for that year.', { size: 8.2, color: MUTED });

    if (G.sec.length) {
      h3('By sector, ' + span);
      var stot = d3.sum(G.sec, function (d) { return d[1]; });
      var top = G.sec.slice(0, 10);
      need(top.length * 6 + 6); drawSectors(doc, top, stot, M, y, CW); y += top.length * 6 + 3;
      if (G.sec.length > 10) para('Plus ' + (G.sec.length - 10) + ' smaller sector' + (G.sec.length > 11 ? 's' : '') + ' (' + eur(d3.sum(G.sec.slice(10), function (d) { return d[1]; })) + ').', { size: 8.2, color: MUTED });
    }

    if (G.grants.length) {
      h3('Largest grants, ' + G.ylab(G.rg.to));
      var gt = G.grants.slice(0, 12);
      // each grant on one row, with its full description from the data on a row of its own underneath;
      // one small table per grant so a grant and its description stay on the same page
      var gHead = ['Grant', G.src === 'crs' ? 'Partner type' : 'Recipient', 'Sector', 'Amount'];
      var gCols = { 0: { cellWidth: 74, fontStyle: 'bold' }, 1: { cellWidth: 44 }, 3: { halign: 'right', cellWidth: 24 } };
      gt.forEach(function (r, i) {
        var main = [r.title, r.recipient || '—', r.category, eur(Number(r.eur))];
        var d = r.desc && r.desc.toLowerCase() !== String(r.title).trim().toLowerCase() ? r.desc : '';
        var gb = [];
        if (!d) gb.push(main.map(function (t) { return { content: t, styles: { lineWidth: { bottom: 0.15 } } }; }));
        else {
          gb.push(main.map(function (t) { return { content: t, styles: { lineWidth: 0, cellPadding: { top: 1.6, bottom: 0.4, left: 1.6, right: 1.6 } } }; }));
          gb.push([{ content: d, colSpan: 4, styles: { fontSize: 7.6, textColor: MUTED, cellPadding: { top: 0.2, bottom: 1.8, left: 1.6, right: 1.6 }, lineWidth: { bottom: 0.15 } } }]);
        }
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.6);
        var hgt = 10 + (d ? doc.splitTextToSize(T(d), CW - 3.2).length * 3.4 : 0) + (i ? 0 : 8);
        need(Math.min(hgt, BOT - TOP - 10));
        table(gHead, gb, { showHead: i ? 'never' : 'firstPage', alternateRowStyles: {}, rowPageBreak: 'avoid', columnStyles: gCols,
          didParseCell: function (c) { if (c.section === 'head' && c.column.index === 3) c.cell.styles.halign = 'right'; if (c.section === 'body' && c.cell.colSpan > 1) c.cell.styles.fontStyle = 'normal'; } });
        y -= 4;
      });
      y += 4;
      para(G.src === 'crs' ? 'The text under each grant is its description from the OECD CRS. The viewer keeps the first 400 characters of CRS descriptions, so longer ones end in "…"; switch Source to IATI for Ireland\'s own full descriptions.'
        : 'The text under each grant is its full description as published in Ireland\'s IATI data.', { size: 7.6, color: MUTED });
      if (G.grants.length > 12) para(G.grants.length + ' grant lines in all in ' + G.ylab(G.rg.to) + ', totalling ' + eur(d3.sum(G.grants, function (r) { return Number(r.eur); })) + '. The full list is in the viewer\'s Grants section.', { size: 8.2, color: MUTED });
    }

    // imputed figures in detail
    if (G.impOn) imputedSection(G, { h2: h2, h3: h3, para: para, bullets: bullets, table: table, need: need, font: font, doc: doc });

    // sources
    h2('Sources and notes');
    bullets([
      (G.src === 'crs' ? 'Direct spending: OECD Creditor Reporting System, Ireland\'s bilateral ODA, converted from US dollars at the ECB annual average rate. '
        : 'Direct spending: Ireland\'s IATI data, published by the Department of Foreign Affairs (reporting organisation XM-DAC-21-1), read through d-portal.org' + (G.info.iati ? ' on ' + G.info.iati : '') + '. ') + 'Direct spending is money that Ireland\'s data links to ' + G.name + '.',
      'Imputed figures: OECD, dataset DAC2A ("Imputed multilateral ODA" and multilateral agencies\' own gross ODA by recipient)' + (G.info.oecd ? ', read on ' + G.info.oecd : '') + '; euro conversion at European Central Bank annual average exchange rates.',
      'Country facts: World Bank, World Development Indicators and country classifications (api.worldbank.org), retrieved ' + longDate(now) + '.',
      'Least developed countries: United Nations list of least developed countries (UNCTAD / UN DESA Committee for Development Policy). Fragility: OECD, States of Fragility 2025.',
      'Map outlines: simplified country boundaries used in the viewer, for illustration only; they imply no view on any boundary.',
      'This report is produced by an unofficial viewer of public data. It is not an official Government of Ireland publication. Some figures, including imputed shares and estimates for the latest year, are produced by the viewer\'s own methods, described above and in the viewer\'s Data caveats page.'
    ]);

    // running header and footer
    var n = doc.internal.getNumberOfPages();
    for (var i = 1; i <= n; i++) {
      doc.setPage(i);
      if (i > 1) { font('normal', 7.6, MUTED); doc.text(T('Irish aid to ' + G.name + ' · country overview · ' + span), M, 11); doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(M, 13, PW - M, 13); }
      font('normal', 7.2, MUTED);
      doc.text(T('Irish Development Assistance viewer (unofficial) · fineganmark.github.io/irish-aid-viewer · Generated ' + longDate(now) + (user && user.email ? ' for ' + user.email : '')), M, PH - 9);
      doc.text('Page ' + i + ' of ' + n, PW - M, PH - 9, { align: 'right' });
    }
    return doc;
  }

  // planar Natural Earth projection, as on the page's own map
  var ne = function (lon, lat) {
    var l = lon * Math.PI / 180, f = lat * Math.PI / 180, f2 = f * f, f4 = f2 * f2;
    return [l * (0.8707 - 0.131979 * f2 + f4 * (-0.013791 + f4 * (0.003971 * f2 - 0.001529 * f4))),
      -f * (1.007226 + f2 * (0.015085 + f4 * (-0.044475 + 0.028874 * f2 - 0.005916 * f4)))];
  };
  var geomOf = function (r) { var g = r.geom !== undefined ? r.geom : r.geometry; if (typeof g === 'string') { try { g = JSON.parse(g); } catch (e) { g = null; } } return g; };
  var rings = function (g) { return !g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? [].concat.apply([], g.coordinates) : []; };

  function drawMap(doc, G, x, y, w, h) {
    doc.setFillColor(SEA); doc.rect(x, y, w, h, 'F');
    var feats = G.outlines.map(function (r) { return { code: r.code, rings: rings(geomOf(r)).map(function (rg) { return rg.map(function (p) { return ne(p[0], p[1]); }); }) }; });
    var me = feats.filter(function (f) { return f.code === G.code; })[0];
    if (!me || !me.rings.length) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(MUTED);
      doc.text(doc.splitTextToSize('No outline for ' + T(G.name) + ' on the viewer\'s map (small island states are not drawn).', w - 16), x + w / 2, y + h / 2, { align: 'center' });
      return;
    }
    // frame the country with room for its neighbours; keep the box's shape
    var bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    me.rings.forEach(function (r) { r.forEach(function (p) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }); });
    var cx = (bx0 + bx1) / 2, cyy = (by0 + by1) / 2, sw = Math.max(bx1 - bx0, 0.02), sh = Math.max(by1 - by0, 0.02);
    var pad = 0.24, k = Math.min(w * (1 - 2 * pad) / sw, h * (1 - 2 * pad) / sh);
    var px = function (p) { return [x + w / 2 + (p[0] - cx) * k, y + h / 2 + (p[1] - cyy) * k]; };
    var trace = function (f) { f.rings.forEach(function (r) { r.forEach(function (p, i) { var q = px(p); if (i) doc.lineTo(q[0], q[1]); else doc.moveTo(q[0], q[1]); }); doc.close(); }); };
    doc.saveGraphicsState();
    doc.rect(x, y, w, h, null); doc.clip(); doc.discardPath();
    var vx0 = cx - w / 2 / k, vx1 = cx + w / 2 / k, vy0 = cyy - h / 2 / k, vy1 = cyy + h / 2 / k;
    doc.setLineWidth(0.18); doc.setDrawColor('#ffffff'); doc.setFillColor(LAND);
    feats.forEach(function (f) {
      if (f === me || !f.rings.length) return;
      var on = f.rings.some(function (r) { return r.some(function (p) { return p[0] > vx0 && p[0] < vx1 && p[1] > vy0 && p[1] < vy1; }); });
      if (!on) return;
      trace(f); doc.fillStrokeEvenOdd();
    });
    doc.setFillColor(GREEN); doc.setDrawColor(DARK); doc.setLineWidth(0.3);
    trace(me); doc.fillStrokeEvenOdd();
    doc.restoreGraphicsState();
    doc.setDrawColor(LINE); doc.setLineWidth(0.25); doc.rect(x, y, w, h, 'S');
    // world locator
    var lw = 30, lh = 16, lx = x + 2, ly = y + h - lh - 2, w0 = ne(-180, 0)[0], w1 = ne(180, 0)[0], t0 = ne(0, 84)[1], t1 = ne(0, -60)[1];
    var lk = Math.min(lw / (w1 - w0), lh / (t1 - t0));
    var lp = function (p) { return [lx + (p[0] - w0) * lk, ly + (p[1] - t0) * lk]; };
    doc.setFillColor('#ffffff'); doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.rect(lx - 1, ly - 1, lw + 2, lh + 2, 'FD');
    doc.setFillColor('#c9d2ce');
    feats.forEach(function (f) {
      if (!f.rings.length) return;
      f.rings.forEach(function (r) { r.forEach(function (p, i) { var q = lp(p); if (i) doc.lineTo(q[0], q[1]); else doc.moveTo(q[0], q[1]); }); doc.close(); });
      doc.fillEvenOdd();
    });
    var c = lp([cx, cyy]);
    doc.setDrawColor(GOLD); doc.setLineWidth(0.5); doc.circle(c[0], c[1], 1.6, 'S');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(DARK);
    doc.text(T(G.name), x + w - 2.5, y + 5, { align: 'right' });
  }

  function drawTrend(doc, G, impMap, showImp, x, y, w, h) {
    var ys = G.rg.ys, vals = ys.map(function (yy) { var d = G.dir.get(yy) || 0, i = showImp && impMap.get(yy) ? Number(impMap.get(yy).eur) : 0; return { y: yy, d: d, i: i }; });
    var max = d3.max(vals, function (v) { return v.d + v.i; }) || 1;
    var ticks = d3.scaleLinear([0, max], [0, 1]).nice(4).ticks(4), top = ticks[ticks.length - 1] || max;
    var lm = 16, bm = 8, tm = 7, cw = w - lm, ch = h - bm - tm, bw = cw / ys.length;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(MUTED); doc.setLineWidth(0.15);
    ticks.forEach(function (t) {
      var yy = y + tm + ch - ch * t / top; doc.setDrawColor(LINE); doc.line(x + lm, yy, x + w, yy);
      doc.text(T(window.IA.fmtS(t)), x + lm - 1.5, yy + 1, { align: 'right' });
    });
    vals.forEach(function (v, i) {
      var bx = x + lm + i * bw + bw * 0.18, bwi = bw * 0.64, base = y + tm + ch;
      var hd = ch * v.d / top, hi = ch * v.i / top;
      if (hd > 0) { doc.setFillColor(GREEN); doc.rect(bx, base - hd, bwi, hd, 'F'); }
      if (hi > 0) { doc.setFillColor(GOLD_L); doc.rect(bx, base - hd - hi, bwi, hi, 'F'); doc.setDrawColor(GOLD); doc.setLineWidth(0.2); doc.rect(bx, base - hd - hi, bwi, hi, 'S'); }
      doc.setFontSize(7); doc.setTextColor(MUTED);
      doc.text("'" + String(v.y).slice(2) + (v.y === G.py ? '*' : ''), bx + bwi / 2, base + 4, { align: 'center' });
    });
    doc.setFontSize(7.5); doc.setFillColor(GREEN); doc.rect(x + lm, y, 3, 3, 'F'); doc.setTextColor(INK); doc.text('Direct spending', x + lm + 4.5, y + 2.6);
    if (showImp) { doc.setFillColor(GOLD_L); doc.setDrawColor(GOLD); doc.rect(x + lm + 32, y, 3, 3, 'FD'); doc.text(T('Imputed via multilaterals (' + (G.method === 'agency' ? 'agency spending' : 'OECD figures') + ')'), x + lm + 36.5, y + 2.6); }
  }

  function drawSectors(doc, top, tot, x, y, w) {
    var lw = 58, vw = 40, bwMax = w - lw - vw, max = top[0][1];
    top.forEach(function (d, i) {
      var yy = y + i * 6;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor(INK);
      doc.text(T(d[0]), x + lw - 2, yy + 3.4, { align: 'right' });
      doc.setFillColor(GREEN); doc.rect(x + lw, yy + 0.6, Math.max(0.4, bwMax * d[1] / max), 3.8, 'F');
      doc.setTextColor(MUTED); doc.text(T(eur(d[1]) + ' · ' + pct(d[1] / tot, 1)), x + lw + bwMax * d[1] / max + 2, yy + 3.4);
    });
  }

  // ---- narrative: facts only, each with its year and source ----
  function profile(G, WB) {
    var paras = [], rows = [], n = G.name, g = G.groups;
    var s1 = [];
    if (WB && WB.meta) {
      var m = WB.meta, reg = m.region && m.region.value, inc = m.incomeLevel && m.incomeLevel.value;
      if (reg && !/aggregate/i.test(reg)) s1.push(n + ' is in the World Bank\'s ' + reg.trim() + ' region' + (m.capitalCity ? ', and its capital is ' + m.capitalCity : '') + '.');
      if (inc && !/not classified|aggregate/i.test(inc)) s1.push('The World Bank classifies it as a ' + inc.toLowerCase().replace(/\s+/g, ' ').trim() + ' economy (current income classification).');
    }
    if (g.indexOf('LDC') >= 0) s1.push(n + ' is one of the 44 countries on the United Nations list of least developed countries' + (LDC_GRAD[G.code] ? ', and is scheduled to graduate from the category in ' + LDC_GRAD[G.code] : '') + '.');
    else s1.push(n + ' is not on the United Nations list of least developed countries.');
    if (g.indexOf('EXTREME') >= 0) s1.push('The OECD\'s States of Fragility 2025 report lists it as an extremely fragile context.');
    else if (g.indexOf('FRAGILE') >= 0) s1.push('The OECD\'s States of Fragility 2025 report lists it as a fragile context.');
    if (s1.length) paras.push(s1.join(' '));
    if (!WB) { paras.push('Country indicators could not be loaded from the World Bank when this report was made, so they are left out. Try again later to include them.'); return { paras: paras, rows: rows }; }
    var I = WB.ind, s2 = [];
    var f1 = d3.format(',.1f');
    if (I.pop) s2.push('Its population was ' + big(I.pop.value) + ' in ' + I.pop.year + (I.urban ? ', and ' + f1(I.urban.value) + '% of people lived in urban areas (' + I.urban.year + ')' : '') + '.');
    if (I.gdppc) s2.push('GDP per person was US$' + d3.format(',.0f')(I.gdppc.value) + ' in ' + I.gdppc.year + ' (current US dollars)' + (I.growth ? ', and real GDP ' + (I.growth.value >= 0 ? 'grew by ' : 'fell by ') + f1(Math.abs(I.growth.value)) + '% in ' + I.growth.year : '') + '.');
    if (I.pov) s2.push(f1(I.pov.value) + '% of the population lived below the World Bank\'s international poverty line in ' + I.pov.year + ' (' + I.pov.name.replace(/^Poverty headcount ratio at /i, '').replace(/\s*\(% of population\)\s*$/i, '') + ').');
    if (I.life) s2.push('Life expectancy at birth was ' + f1(I.life.value) + ' years in ' + I.life.year + (I.u5 ? ', and under-five mortality was ' + f1(I.u5.value) + ' per 1,000 live births (' + I.u5.year + ')' : '') + '.');
    if (I.elec || I.water) s2.push(list([I.elec ? f1(I.elec.value) + '% of people had access to electricity (' + I.elec.year + ')' : null, I.water ? f1(I.water.value) + '% used at least basic drinking water services (' + I.water.year + ')' : null].filter(Boolean)) + '.');
    if (I.oda) s2.push('Net official development assistance received from all donors was equal to ' + f1(I.oda.value) + '% of gross national income in ' + I.oda.year + '.');
    if (s2.length) paras.push(s2.join(' ').replace(/^./, function (c) { return c.toUpperCase(); }));
    var fmt = { pop: function (v) { return d3.format(',.0f')(v); }, gdppc: function (v) { return 'US$' + d3.format(',.0f')(v); }, gnipc: function (v) { return 'US$' + d3.format(',.0f')(v); } };
    IND.forEach(function (d) { var r = I[d[0]]; if (r) rows.push([r.name, (fmt[d[0]] || f1)(r.value), r.year]); });
    return { paras: paras, rows: rows };
  }

  function fundingText(G, tot) {
    var full = G.rg.ys.filter(function (y) { return y !== G.py; }), n = G.name, out = [];
    var srcTxt = G.src === 'crs' ? 'the OECD\'s Creditor Reporting System records' : 'Ireland\'s data records';
    var span = G.rg.from === G.rg.to ? 'In ' + G.ylab(G.rg.to) : 'Over ' + G.rg.from + '–' + G.ylab(G.rg.to);
    if (!tot) return span + ', ' + srcTxt + ' no direct spending in ' + n + ' (' + G.fundName + ').';
    out.push(span + ', ' + srcTxt + ' ' + eur(tot) + ' of direct spending in ' + n + ' (' + G.fundName + ').');
    var with_ = full.filter(function (y) { return (G.dir.get(y) || 0) > 0; });
    if (with_.length > 2) {
      var hi = with_.reduce(function (a, b) { return G.dir.get(b) > G.dir.get(a) ? b : a; }), lo = with_.reduce(function (a, b) { return G.dir.get(b) < G.dir.get(a) ? b : a; });
      out.push('Among complete years, the highest was ' + hi + ' (' + eur(G.dir.get(hi)) + ') and the lowest ' + lo + ' (' + eur(G.dir.get(lo)) + ').');
    }
    if (G.sec.length) {
      var st = d3.sum(G.sec, function (d) { return d[1]; }), t3 = G.sec.slice(0, 3).map(function (d) { return d[0] + ' (' + pct(d[1] / st) + ')'; });
      out.push('The largest sector' + (t3.length > 1 ? 's were ' : ' was ') + list(t3) + '.');
    }
    if (G.grants.length) {
      var g0 = G.grants[0];
      out.push('In ' + G.ylab(G.rg.to) + ', the data lists ' + G.grants.length + ' grant line' + (G.grants.length > 1 ? 's' : '') + ' for ' + n + '; the largest was "' + g0.title + '"' + (g0.recipient ? ' (' + g0.recipient + ')' : '') + ', ' + eur(Number(g0.eur)) + '.');
    }
    return out.join(' ');
  }

  function imputedSection(G, P) {
    var n = G.name, ys = G.rg.ys, span = G.rg.from === G.rg.to ? G.ylab(G.rg.to) : G.rg.from + '–' + G.ylab(G.rg.to);
    P.h2('Imputed figures for ' + n + ': how they are worked out');
    P.para('Most of Ireland\'s aid is not given to a named country. It goes to the EU budget, the World Bank and other development banks, UN agencies (such as UNHCR, UNICEF, UNDP and WFP), global funds (such as the Global Fund and Gavi), pooled emergency funds (such as CERF), and the cost of hosting refugees in Ireland. "Imputed" figures estimate how much of that money ends up being spent in ' + n + '. They are always kept apart from Ireland\'s own direct spending. The viewer offers two methods; this report gives both, and its headline figures use ' + (G.method === 'agency' ? 'the agency-spending method' : 'the OECD figures') + ', as chosen in the viewer.');
    P.para('Imputed figures cover all of Ireland\'s ODA together. They cannot be split between Irish Aid (Vote 27) and other departments, because the EU budget and the development banks spend very differently from UN agencies.');

    P.h3('Method 1: the OECD\'s figures');
    P.bullets([
      'Each year the OECD works out each donor\'s "imputed multilateral aid": the donor\'s share of each multilateral organisation\'s core funding, multiplied by how much that organisation spent in each country. The viewer uses the OECD\'s figures for Ireland exactly as published (dataset DAC2A, "Imputed multilateral ODA", current prices, US dollars).',
      'The OECD publishes in US dollars. The viewer converts to euro at the European Central Bank\'s average exchange rate for each year: euro = US dollars ÷ (US dollars per euro).',
      'Where the OECD has not yet published a year, the viewer estimates it: it takes the latest OECD figure for the country and scales it by how much Ireland\'s core contributions to multilaterals changed since that year. This assumes each organisation spread its money across countries as it did in the latest published year.',
      'The OECD averages some organisations\' spending over two years and works on a slightly different basis from Ireland\'s IATI data, so direct plus imputed will not exactly equal Ireland\'s published totals.'
    ]);
    var orows = ys.filter(function (y) { return G.impO.has(y); }).map(function (y) {
      var r = G.impO.get(y), est = Number(r.scale) !== 1, u = Number(r.oecd_usd_m), k = Number(r.usd_per_eur), s = Number(r.scale);
      return [G.ylab(y) + (est ? ' (est.)' : ''), usdm(u) + (est ? ' (' + r.oecd_year + ')' : ''), d3.format('.4f')(k), est ? '× ' + d3.format('.3f')(s) : '—', eur(Number(r.eur)),
        usdm(u) + ' ÷ ' + d3.format('.4f')(k) + (est ? ' × ' + d3.format('.3f')(s) : '')];
    });
    if (orows.length) {
      P.table(['Year', 'OECD figure', 'US$ per €', 'Scaling', 'Imputed (€)', 'Working'], orows,
        { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' }, 5: { textColor: MUTED } }, didParseCell: function (c) { if (c.section === 'head' && c.column.index > 0 && c.column.index < 5) c.cell.styles.halign = 'right'; } });
      var pub = ys.filter(function (y) { return G.impO.has(y) && Number(G.impO.get(y).scale) === 1; });
      var ex = pub[pub.length - 1];
      if (ex) {
        var r = G.impO.get(ex);
        P.para('Worked example, ' + ex + ': the OECD puts Ireland\'s imputed multilateral ODA to ' + n + ' at ' + usdm(Number(r.oecd_usd_m)) + '. The ECB\'s average rate for ' + ex + ' was ' + d3.format('.4f')(Number(r.usd_per_eur)) + ' US dollars per euro, so the figure in euro is ' + usdm(Number(r.oecd_usd_m)) + ' ÷ ' + d3.format('.4f')(Number(r.usd_per_eur)) + ' = ' + eur(Number(r.eur)) + '. Small differences come from rounding the OECD figure.');
      }
      var est = ys.filter(function (y) { return G.impO.has(y) && Number(G.impO.get(y).scale) !== 1; });
      est.forEach(function (y) {
        var e = G.impO.get(y);
        P.para(y + ' is an estimate: the OECD has not yet published it. The viewer takes the OECD\'s ' + e.oecd_year + ' figure for ' + n + ' (' + usdm(Number(e.oecd_usd_m)) + ', or ' + eur(G.impO.has(Number(e.oecd_year)) ? Number(G.impO.get(Number(e.oecd_year)).eur) : Number(e.oecd_usd_m) * 1e6 / Number(e.usd_per_eur)) + ' at the ' + e.oecd_year + ' rate) and multiplies it by ' + d3.format('.3f')(Number(e.scale)) + ', the ratio of Ireland\'s core contributions to multilaterals in ' + y + ' to those in ' + e.oecd_year + ' in the viewer\'s data, giving ' + eur(Number(e.eur)) + '.');
      });
    } else P.para('The OECD records no imputed multilateral aid from Ireland to ' + n + ' in ' + span + '.');

    P.h3('Method 2: agency spending, step by step');
    P.para('This is the method set out on the viewer\'s page "Imputed figures, step by step" (the How? link next to the Imputed switch). The PDF uses the same working, so its figures match that page exactly.', { size: 8.6, color: MUTED });
    P.bullets([
      'Ireland\'s payments. For each calendar year the viewer totals every payment in Ireland\'s IATI data (reporting organisation XM-DAC-21-1) and the part of each payment assigned to a named country. The difference is the spending not linked to any country. Lines under €1,000 are ignored. Payments made in January against the previous year\'s commitments count in the previous year, in line with the annual report.',
      'Who received it. Each payment is matched to an agency by looking for the agency\'s name or usual abbreviation, first in the receiving organisation, then in the payment\'s title, then in its description (for example "World Food Programme" or "WFP", "IDA", "European Commission - Development Share of Budget"). Generic receivers such as "Central Government" or "Miscellaneous suppliers" are skipped and the title is used instead.',
      'Trustee rule. When the receiver is the World Bank but the title names another fund (the Global Partnership for Education, the Global Environment Facility\'s Least Developed Countries Fund or Special Climate Change Fund, CGIAR, the Global Fund), the World Bank is only holding the money as trustee, so the payment is matched to the fund named in the title.',
      'Left unplaced on purpose. Refugee costs in Ireland, the World Bank\'s IBRD, IFC and MIGA (which do not give ODA to countries), human rights offices and the Fund for Responding to Loss and Damage (no country spending in the OECD data) are not placed in any country.',
      'Payments that name one country. Where a payment\'s title names exactly one country, and the agency works there, the whole payment goes to that country instead of being spread (for example "UNRWA programme budget Lebanon"). Only titles are used, and titles naming a people, a region or several countries are ignored.',
      'Where each agency spends. Each agency\'s own disbursements by recipient come from what it reports to the OECD (dataset DAC2A, measure 240 "Gross ODA", current US dollars). Only real countries count as recipients. The agency\'s share for ' + n + ' is its spending there divided by its spending to all recipients, so the part it spends regionally or globally is never placed. If an agency reports no all-recipients total for a year, it is estimated from its usual ratio of country to total spending in other years.',
      'Which year\'s pattern. Each payment uses the agency\'s pattern for the same year. If the agency has not reported that year, its nearest earlier year is used; before an agency started reporting, its first year. The Asian Development Fund uses the Asian Development Bank\'s pattern. Agencies with no country data (the Global Partnership for Education, the European Investment Bank) stay unplaced.',
      'The sum. Imputed(' + n + ', year) = the sum over agencies of (what Ireland paid the agency, not counting payments named for one country) × (the agency\'s share for ' + n + '), plus any payments whose title names ' + n + '. Ireland itself is never a recipient. Country-years under €10,000 are left out. Because only shares are taken from the dollar figures, no exchange rate is needed.'
    ], true);
    P.para('Matching payments to agencies relies on how organisations are named in Ireland\'s data. The largest amounts were checked by hand, but some small payments may be matched to the wrong organisation or missed.', { size: 8.6, color: MUTED });
    var arows = ys.filter(function (y) { return G.impA.has(y); }).map(function (y) { var r = G.impA.get(y); return [G.ylab(y), eur(Number(r.eur)), r.main_channels || '—']; });
    if (arows.length) {
      P.table(['Year', 'Imputed (€)', 'Main agencies behind the figure (share of it)'], arows, { columnStyles: { 0: { cellWidth: 16 }, 1: { halign: 'right', cellWidth: 28, fontStyle: 'bold' } }, didParseCell: function (c) { if (c.section === 'head' && c.column.index === 1) c.cell.styles.halign = 'right'; } });
    } else P.para('The agency method places none of Ireland\'s agency payments in ' + n + ' in ' + span + '.');
    agencyWorking(G, P);

    var so = d3.sum(ys, function (y) { return G.impO.has(y) ? Number(G.impO.get(y).eur) : 0; }), sa = d3.sum(ys, function (y) { return G.impA.has(y) ? Number(G.impA.get(y).eur) : 0; });
    if (so || sa) {
      P.h3('The two methods compared');
      P.para('Over ' + span + ', the OECD figures place ' + eur(so) + ' of Ireland\'s multilateral aid in ' + n + ' and the agency method ' + eur(sa) + (so ? ' (' + (sa >= so ? pct(sa / so - 1) + ' more' : pct(1 - sa / so) + ' less') + ')' : '') + '. The OECD method counts core contributions only and averages some organisations\' spending over two years. The agency method follows Ireland\'s actual payments year by year, including global appeals, so it tends to place more money and to move more from year to year.');
    }
    P.h3('What imputed figures leave out');
    P.bullets([
      'Payments to organisations that do not report their spending by country to the OECD stay unplaced, for example the Global Partnership for Education, the European Investment Bank, CGIAR, the ICRC and the Red Cross movement, OCHA, the UN regular budget and peacekeeping, NGOs, research bodies and administration.',
      'Ireland\'s own regional and global funding (for example to a region rather than a country, development education at home, and administration) is not imputed to any country, and nor is the cost of hosting refugees in Ireland.'
    ]);
    var a = G.attr;
    if (a) {
      P.need(48);
      P.h3('Ireland\'s total ODA in ' + G.ylab(Number(a.year)) + ': how much is placed in countries');
      var t = Number(a.total_eur), row = function (l, v) { return [l, eur(v), pct(v / t, 1)]; };
      P.table(['Part of the total', 'Amount', 'Share'], [
        row('Direct spending linked to a named country', Number(a.direct_countries_eur)),
        row('Imputed to countries (OECD method' + (a.imputed_source === 'OECD' ? '' : ', estimate') + ')', Number(a.imputed_countries_eur)),
        row('Imputed but not placed in any country by the OECD', Number(a.imputed_unallocated_eur)),
        row('Refugees hosted in Ireland', Number(a.refugees_ireland_eur)),
        row('Not attributed (regional, global, administration and other)', Number(a.not_attributed_eur)),
        ['Total ODA in Ireland\'s IATI data', eur(t), '100%']
      ], { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right', cellWidth: 18 } }, didParseCell: function (c) { if (c.section === 'body' && c.row.index === 5) c.cell.styles.fontStyle = 'bold'; if (c.section === 'head' && c.column.index > 0) c.cell.styles.halign = 'right'; } });
    }
  }

  // the agency-method working for the report's last year, built with the same code as the
  // "Imputed figures, step by step" page (app.js exposes it as IA_IMPWORK), so the numbers match
  function agencyWorking(G, P) {
    var W = window.IA_IMPWORK, X = W && W.index(), y = G.rg.to, n = G.name, yl = G.ylab(y);
    if (!X) return;
    var ws = W.working(X, G.code, y);
    var usd = function (v) { return 'US$' + (v >= 1000 ? d3.format(',.2f')(v / 1000) + 'bn' : v >= 1 ? d3.format(',.2f')(v) + 'm' : d3.format(',.0f')(v * 1000) + 'k'); };
    var pc = function (v) { return !(v > 0) ? '0%' : v >= 0.01 ? d3.format('.2%')(v) : d3.format('.2~r')(v * 100) + '%'; };
    var th = 40 + (ws.length + 2) * 5.6; P.need(th < 240 ? th : 40);
    P.h3('The working for ' + n + ' in ' + yl);
    if (!ws.length) { P.para('No agency-method figure for ' + n + ' in ' + yl + ': none of the agencies Ireland paid reported spending there, or the parts came to less than €10,000, which the viewer leaves out.'); return; }
    var rows = [];
    ws.forEach(function (w) {
      if (w.spreadPart > 0.5) rows.push({ w: w, routed: false, a: w.spread, d: w.share, p: w.spreadPart });
      if (w.routed > 0) rows.push({ w: w, routed: true, a: w.routed, d: 1, p: w.routed });
    });
    rows.sort(function (a, b) { return b.p - a.p; });
    var total = d3.sum(ws, function (w) { return w.part; });
    var t = ws.filter(function (w) { return !w.routed && w.share > 0; })[0];
    if (t) P.para('Worked example: in ' + yl + ' Ireland paid ' + t.name + ' ' + eur(t.spread) + ' without naming a country. ' + t.name + ' reported spending ' + usd(t.tUsd) + (t.py !== y ? ' in ' + t.py + ' (its latest reported year)' : ' that year') + ', ' + usd(t.cUsd) + ' of it in ' + n + ': ' + pc(t.share) + ' of the total. So ' + pc(t.share) + ' of Ireland\'s ' + eur(t.spread) + ', ' + eur(t.part) + ', is counted as reaching ' + n + ' through ' + t.name + '. Doing the same for every agency gives the table below.');
    var body = rows.map(function (r) {
      var w = r.w, flags = [];
      if (!r.routed && w.py && w.py !== y) flags.push(w.py + ' pattern');
      if (!r.routed && w.est) flags.push('total estimated');
      return [w.name + (r.routed ? ': payment naming ' + n : '') + (flags.length ? ' (' + flags.join(', ') + ')' : ''), eur(r.a), r.routed ? '—' : usd(w.cUsd), r.routed ? '—' : usd(w.tUsd), r.routed ? '100%' : pc(r.d), eur(r.p)];
    });
    body.push([{ content: 'Total: ' + rows.length + ' part' + (rows.length === 1 ? '' : 's'), colSpan: 5 }, eur(total)]);
    var last = body.length - 1;
    P.table(['Agency', 'A. Ireland paid the agency', 'B. Agency spent in ' + n, 'C. Agency spent everywhere', 'D. Share (B ÷ C)', 'Ireland\'s part (A × D)'], body, {
      styles: { font: 'helvetica', fontSize: 7.6, cellPadding: { top: 1.1, bottom: 1.1, left: 1.4, right: 1.4 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.15 } },
      columnStyles: { 0: { cellWidth: 52 }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: function (c) { if (c.section === 'head' && c.column.index > 0) c.cell.styles.halign = 'right'; if (c.section === 'body' && c.row.index === last) { c.cell.styles.fontStyle = 'bold'; if (c.column.index === 0) c.cell.styles.halign = 'left'; } }
    });
    var fig = G.impA.get(y), shown = fig ? Number(fig.eur) : 0, ok = fig && Math.abs(Math.round(total / 1000) * 1000 - shown) <= 1000;
    var notes = [];
    notes.push(fig ? (ok ? 'Check: the parts add up to ' + eur(total) + ', which rounds to ' + eur(shown) + ', the agency-method figure for ' + n + ' in ' + yl + ' used in this report and in the viewer.' : 'The parts total ' + eur(total) + '; the viewer shows ' + eur(shown) + '.') : 'The parts total ' + eur(total) + '.');
    notes.push('Shares are rounded for display; every sum uses the full figures, which is why A × D can differ from the last column by a few euro. Columns B and C are in US dollars as the agencies report them to the OECD.');
    var pr = rows.filter(function (r) { return !r.routed && r.w.py && r.w.py !== y; })[0];
    if (pr) notes.push('"' + pr.w.py + ' pattern": that agency had not reported ' + y + ' spending to the OECD, so its spending pattern from ' + pr.w.py + ' is used.');
    if (rows.some(function (r) { return !r.routed && r.w.est; })) notes.push('"Total estimated": the agency reported country spending but no total for all recipients, so its total is estimated from its usual ratio of country to total spending in other years.');
    if (G.rg.from !== G.rg.to) notes.push('The working for other years, and every payment line behind column A, is on the viewer\'s "Imputed figures, step by step" page.');
    P.bullets(notes);
  }

  // ---- the button ----
  btn.addEventListener('click', function () {
    var code = current(); if (!code || busy) return;
    busy = true; btn.disabled = true; say('Preparing the PDF…');
    var G;
    // the grant tables load after sign-in; wait for them if they are still on their way
    (window.IA_grantsReady ? window.IA_grantsReady() : Promise.resolve()).then(function () {
      G = gather(code);
      return Promise.all([libs(), worldBank(code), G.src === 'crs' ? {} : fullTexts()]);
    }).then(function (res) {
      say('Building the PDF…');
      G.grants.forEach(function (r) { if (res[2][r.id]) r.desc = res[2][r.id]; });
      var doc = build(G, res[1]);
      var fname = ('Irish-aid-' + G.name + '-overview-' + (G.rg.from === G.rg.to ? G.rg.to : G.rg.from + '-' + G.rg.to)).replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-') + '.pdf';
      doc.save(fname);
      say(res[1] ? 'Downloaded.' : 'Downloaded. World Bank facts could not be loaded, so the profile is shorter.');
    }).catch(function (e) {
      if (window.console) console.error(e);
      say('Sorry, the PDF could not be made (' + (e && e.message || e) + ').');
    }).then(function () { busy = false; btn.disabled = !current(); setTimeout(function () { if (!busy) say(''); }, 8000); });
  });

  window.IA_REPORT = { gather: gather, build: build, worldBank: worldBank, libs: libs };
})();
