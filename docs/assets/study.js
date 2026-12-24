/* Subject tabs (Maths, Economics, Business): where the student is now, this week's lessons and materials, the weekly test,
   exam technique, the chapter map with tips and flashcards, and past weeks. Uses the data loaded by dashboard.js (window.caApp.D)
   and the authored banks in content/*.js (window.caContent). */
(() => {
  const A = () => window.caApp;
  const D = () => A().D;
  const t = (k) => A().t(k);
  const fmt = (k, o) => A().fmt(k, o);
  const el = (...a) => A().el(...a);
  const html = (...a) => A().html(...a);
  const CFG = { maths: { exam: 'maths_p1', prefix: (u) => u + ' ' }, econ: { exam: 'econ_igcse', prefix: (u) => u + '. ' }, business: { exam: 'business_igcse', prefix: (u) => u + '. ' } };
  const ORDER = { covered: 2, partial: 1, prepared: 0, not_yet: 0 };
  const weekOf = (iso) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const stripMentions = (s) => (s || '').replace(/@[\p{L}\p{M}\s]+?(?=\s(?:[Cc]ô|ơi|dạ|em|con|chào)|\n|$)/gu, '').replace(/@\S+/g, '').trim();

  const rows = (sub) => D().syllabus.filter((r) => r.exam === CFG[sub].exam);
  const row = (sub, u) => rows(sub).find((r) => r.unit === u);
  const unitName = (sub, u) => { const r = row(sub, u); return r ? CFG[sub].prefix(u) + A().name(r) : u; };
  const sessions = (sub) => D().sessions.filter((s) => s.subject === sub).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const content = (sub) => (window.caContent || {})[sub] || { technique: [], units: {} };
  const isUnit = (s) => !A().SPECIAL.has(s.unit);
  const link = (href, text, cls) => { const a = el('a', cls || 'ca-link', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };

  function current(sub) {
    const ss = sessions(sub), taught = ss.filter(isUnit);
    const last = ss[ss.length - 1] || null, lastTaught = taught[taught.length - 1] || null;
    const cur = lastTaught ? row(sub, lastTaught.unit) : null;
    const all = rows(sub);
    let next = null, nextSubs = [];
    if (cur) {
      nextSubs = (cur.subtopic_detail || []).filter((x) => !x.covered).map((x) => x.name);
      const after = all.slice(all.indexOf(cur) + 1).find((r) => r.status !== 'covered');
      next = after || all.find((r) => r.status !== 'covered' && r !== cur) || null;
    } else next = all.find((r) => r.status !== 'covered') || null;
    return { last, lastTaught, cur, next, nextSubs, coverage: A().share(CFG[sub].exam, sub === 'business' ? 'prepared' : 'coverage') };
  }
  const weeks = (sub) => [...new Set(sessions(sub).map((s) => s.week))].sort().reverse();
  function recentUnits(sub, week) {
    const prevW = addDays(week, -7);
    let units = [...new Set(sessions(sub).filter((s) => isUnit(s) && (s.week === week || s.week === prevW)).map((s) => s.unit))];
    if (!units.length) units = [...new Set(sessions(sub).filter((s) => isUnit(s) && s.week < week).map((s) => s.unit))].slice(-2);
    return units;
  }
  function reviewUnits(sub, week, recent) {
    return rows(sub).filter((r) => (r.status === 'covered' || r.status === 'partial') && !recent.includes(r.unit) && sessions(sub).some((s) => s.unit === r.unit && s.week < week)).map((r) => r.unit);
  }
  const subOk = (sub) => (u, i) => { const r = row(sub, u); const d = r && Array.isArray(r.subtopic_detail) ? r.subtopic_detail[i] : null; return !d || d.covered !== false; };
  function tutorNote(sub, week) {
    const notes = D().feedback_notes.filter((n) => n.subject === sub).sort((a, b) => (a.date < b.date ? -1 : 1));
    return notes.find((n) => n.week === week) || notes.find((n) => weekOf(n.date) === week) || null;
  }

  // ---- building blocks -----------------------------------------------------------
  function lessonRows(ss, withDate) {
    const ul = el('ul', 'ca-lessonlist');
    for (const s of ss) {
      const li = el('li', 'ca-lesson ' + s.kind);
      const top = el('div', 'ca-lesson-top');
      if (withDate) top.append(el('span', 'ca-ldate', A().fmtDate(s.date, true)));
      top.append(el('span', 'ca-ltitle', s.content));
      top.append(A().pill('kind ' + s.kind, t(s.kind)));
      if (s.hours) top.append(el('span', 'ca-lhours', `${A().num(Number(s.hours))} ${t('hours')}`));
      li.append(top);
      const meta = el('div', 'ca-lesson-meta');
      if (A().unitLabel(s)) meta.append(el('span', 'ca-lunit', unitName(s.subject, s.unit)));
      meta.append(A().materialLinks(s));
      li.append(meta); ul.append(li);
    }
    return ul;
  }
  function noteBlock(n, label) {
    const box = el('div', 'ca-tnote');
    box.append(el('div', 'ca-tnote-h', `${label || t('tutor_note')} · ${A().fmtDate(n.date, true)}`));
    const p = el('p'); p.textContent = stripMentions(n.text); box.append(p);
    return box;
  }
  function chips(r) {
    const box = el('div', 'ca-chips');
    for (const s of r.subtopic_detail || []) box.append(el('span', 'ca-chip ' + (s.covered ? 'covered' : s.prepared ? 'prepared' : 'not_yet'), s.name));
    return box;
  }
  function flashcards(cards) {
    const grid = el('div', 'ca-flash');
    for (const c of cards) {
      const b = el('button', 'ca-flashcard'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      b.append(html('span', 'ca-ff', c.f), html('span', 'ca-fb', c.b), el('span', 'ca-fhint', t('flip')));
      b.addEventListener('click', () => { const on = b.classList.toggle('flipped'); b.setAttribute('aria-pressed', String(on)); });
      grid.append(b);
    }
    return grid;
  }
  function tipList(tips, cls) {
    const ol = el('ol', cls || 'ca-tips');
    for (const tip of tips) ol.append(typeof tip === 'string' ? html('li', null, tip) : html('li', null, `<b>${tip.t}</b> ${tip.d}`));
    return ol;
  }
  function examStat(exam) {
    const dates = A().examDates(exam);
    if (!dates.length) return stat(t('k_exam'), '—', t('exam_tbc'));
    const tail = (A().examDateText(exam).match(/\((.*)\)$/) || [])[1] || '';
    const v = dates.length === 1 ? A().fmtDate(dates[0].date, true) : `${A().fmtDate(dates[0].date)} – ${A().fmtDate(dates[dates.length - 1].date, true)}`;
    return stat(t('k_exam'), v, `${dates.map((d) => d.paper).join(' + ')} · ${tail}`);
  }
  function stat(k, v, d) { const b = el('div', 'ca-stat'); b.append(el('span', 'ca-k', k), el('span', 'ca-v', v)); if (d) b.append(el('span', 'ca-d', d)); return b; }

  // ---- hero: where you are -------------------------------------------------------
  function hero(sub) {
    const c = current(sub), ss = sessions(sub), hrs = Math.round(ss.reduce((a, s) => a + Number(s.hours || 0), 0) * 10) / 10;
    const box = el('section', 'ca-hero ca-' + sub);
    const main = el('div', 'ca-hero-main');
    main.append(el('p', 'ca-eyebrow', t('where_now')));
    if (c.cur) {
      main.append(el('h2', null, unitName(sub, c.cur.unit)));
      const st = el('p', 'ca-hero-line'); st.append(A().pill(c.cur.status, t(c.cur.status)), document.createTextNode(` · ${c.cur.subtopics_covered}/${c.cur.subtopics} ${t('subtopics')} · ${Number(c.cur.weight)}% ${t('weight')}`)); main.append(st);
      if (c.lastTaught) { const p = el('p', 'ca-hero-line'); p.append(el('b', null, t('last_lesson') + ': '), document.createTextNode(`${A().fmtDate(c.lastTaught.date, true)} · ${c.lastTaught.content}`)); main.append(p); }
      if (c.last && c.last !== c.lastTaught) { const p = el('p', 'ca-hero-line ca-muted'); p.append(el('b', null, t('last_session') + ': '), document.createTextNode(`${A().fmtDate(c.last.date, true)} · ${c.last.content} (${t(c.last.kind)})`)); main.append(p); }
    } else main.append(el('h2', null, t('no_sessions_yet')));
    const nx = el('p', 'ca-hero-next'); nx.append(el('b', null, t('next_up') + ': '));
    if (c.nextSubs.length) nx.append(document.createTextNode(`${t('finish_chapter')} — ${c.nextSubs.join(' · ')}`), el('br'));
    if (c.next) nx.append(document.createTextNode((c.nextSubs.length ? t('then') + ' ' : '') + unitName(sub, c.next.unit)));
    else if (!c.nextSubs.length) nx.append(document.createTextNode(t('all_taught')));
    main.append(nx);
    box.append(main);
    const stats = el('div', 'ca-hero-stats');
    stats.append(stat(t(sub === 'business' ? 'k_deck_share' : 'k_cov'), A().pct(c.coverage), t(sub === 'business' ? 'd_bus_prepared' : 'd_cov')));
    stats.append(stat(t('k_sessions'), `${ss.length}`, `${A().num(hrs)} ${t('hours_long')}`));
    stats.append(examStat(CFG[sub].exam));
    box.append(stats);
    // unit strip
    const strip = el('div', 'ca-unitstrip');
    for (const r of rows(sub)) {
      const b = el('button', 'ca-ustep ' + r.status + (c.cur && c.cur.unit === r.unit ? ' current' : '')); b.type = 'button';
      b.append(el('span', 'ca-ucode', r.unit), el('span', 'ca-uname', A().name(r)));
      b.title = `${unitName(sub, r.unit)} · ${t(r.status)}`;
      b.addEventListener('click', () => { const d = document.getElementById(`unit-${sub}-${r.unit}`); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
      strip.append(b);
    }
    box.append(strip);
    // links
    const links = el('div', 'ca-hero-links');
    const L = (D().meta.links || {})[sub] || {};
    if (L.log) links.append(link(L.log, t('open_log')));
    if (L.hub) links.append(link(L.hub, t('open_hub')));
    for (const f of (D().meta.drive_folders || []).filter((f) => f.subject === sub)) links.append(link(f.url, f.title));
    if (links.childNodes.length) box.append(links);
    return box;
  }

  // ---- this week -----------------------------------------------------------------
  function thisWeek(sub, onTest) {
    const ws = weeks(sub), card = el('article', 'ca-card ca-thisweek');
    if (!ws.length) { card.append(el('h3', null, t('this_week')), el('p', 'ca-note', t('no_sessions_yet'))); return card; }
    const w = ws[0], ss = sessions(sub).filter((s) => s.week === w);
    const today = weekOf(new Date().toISOString().slice(0, 10));
    const head = el('div', 'ca-cardhead'); head.append(el('h3', null, w === today ? t('this_week') : t('latest_week')), el('span', 'ca-note', `${t('week_of')} ${A().fmtDate(w, true)}`)); card.append(head);
    card.append(lessonRows(ss, true));
    const n = tutorNote(sub, w); if (n) card.append(noteBlock(n));
    const unl = (D().meta.unlogged || []).filter((u) => u.subject === sub && weekOf(u.date) === w);
    if (unl.length) card.append(el('p', 'ca-note ca-warnnote', fmt('unlogged_week', { n: unl.length, d: unl.map((u) => A().fmtDate(u.date)).join(', ') })));
    const cta = el('button', 'ca-btn ca-btn-primary', t('take_test')); cta.type = 'button'; cta.addEventListener('click', () => onTest(w)); card.append(cta);
    const units = [...new Set(ss.filter(isUnit).map((s) => s.unit))];
    if (units.length) {
      const tipsBox = el('div', 'ca-weektips'); tipsBox.append(el('h4', 'ca-h4', t('tips_this_week')));
      const tips = units.flatMap((u) => ((content(sub).units[u] || {}).tips || []).slice(0, 2).map((x) => `<b>${unitName(sub, u)}:</b> ${x}`));
      if (tips.length) tipsBox.append(tipList(tips)); card.append(tipsBox);
    }
    return card;
  }

  // ---- weekly test card ---------------------------------------------------------
  function testCard(sub) {
    const card = el('article', 'ca-card ca-testcard'); card.id = `test-${sub}`;
    const head = el('div', 'ca-cardhead'); head.append(el('h3', null, t('weekly_test'))); card.append(head);
    card.append(el('p', 'ca-note', t('test_note')));
    const ws = weeks(sub);
    const pickRow = el('div', 'ca-pickweek'); const lab = el('label', null, t('choose_week') + ' '); const sel = el('select'); sel.id = `week-${sub}`;
    for (const w of ws) { const o = el('option', null, `${t('week_of')} ${A().fmtDate(w, true)} · ${recentUnits(sub, w).map((u) => unitName(sub, u)).join(', ')}`); o.value = w; sel.append(o); }
    lab.append(sel); pickRow.append(lab); card.append(pickRow);
    const mountBox = el('div', 'ca-qmount'); card.append(mountBox);
    const run = (w) => {
      const recent = recentUnits(sub, w);
      window.caQuiz.mount(mountBox, sub, { mode: 'weekly', week: w, recentUnits: recent, reviewUnits: reviewUnits(sub, w, recent), unitName: (u) => unitName(sub, u), subOk: subOk(sub), onFinish: () => histBox.replaceChildren(window.caQuiz.historyList(sub)) });
    };
    sel.addEventListener('change', () => run(sel.value));
    if (ws.length) run(ws[0]); else mountBox.append(el('p', 'ca-note', t('q_none')));
    card.append(el('h4', 'ca-h4', t('your_history')));
    const histBox = el('div'); histBox.append(window.caQuiz.historyList(sub)); card.append(histBox);
    card.append(el('p', 'ca-note', t('scores_local')));
    card.select = (w) => { sel.value = w; run(w); card.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    return card;
  }

  // ---- chapter map ---------------------------------------------------------------
  function chapterMap(sub) {
    const card = el('article', 'ca-card'); card.append(el('h3', null, t('chapter_map')), el('p', 'ca-note', t('chapter_note')));
    const c = current(sub);
    for (const r of rows(sub)) {
      const d = el('details', 'ca-unit ' + r.status); d.id = `unit-${sub}-${r.unit}`;
      if (c.cur && c.cur.unit === r.unit) d.open = true;
      const sm = el('summary'); sm.append(el('span', 'ca-ucode', r.unit), el('span', 'ca-uname', A().name(r)), A().pill(r.status, t(r.status)), el('span', 'ca-w', `${Number(r.weight)}% ${t('weight')}`)); d.append(sm);
      const body = el('div', 'ca-unitbody');
      body.append(chips(r));
      const ss = sessions(sub).filter((s) => s.unit === r.unit);
      body.append(el('h4', 'ca-h4', `${t('lessons')} (${ss.length})`));
      body.append(ss.length ? lessonRows(ss, true) : el('p', 'ca-note', t('no_session')));
      const bank = content(sub).units[r.unit] || {};
      if (bank.tips && bank.tips.length) { body.append(el('h4', 'ca-h4', t('tips'))); body.append(tipList(bank.tips)); }
      if (bank.cards && bank.cards.length) { body.append(el('h4', 'ca-h4', t('cards'))); body.append(flashcards(bank.cards)); }
      if (bank.mcq && bank.mcq.length) {
        const pb = el('button', 'ca-btn', t('practice_unit')); pb.type = 'button'; const pm = el('div', 'ca-qmount');
        pb.addEventListener('click', () => { pb.hidden = true; window.caQuiz.mount(pm, sub, { mode: 'practice', week: r.unit, recentUnits: [r.unit], reviewUnits: [], unitName: (u) => unitName(sub, u), subOk: subOk(sub) }); });
        body.append(pb, pm);
      }
      d.append(body); card.append(d);
    }
    return card;
  }

  // ---- past weeks ----------------------------------------------------------------
  function pastWeeks(sub, onTest) {
    const card = el('article', 'ca-card'); card.append(el('h3', null, t('past_weeks')), el('p', 'ca-note', t('past_note')));
    const ws = weeks(sub);
    ws.forEach((w, i) => {
      const ss = sessions(sub).filter((s) => s.week === w);
      const d = el('details', 'ca-week'); if (i === 0) d.open = true;
      const sm = el('summary'); sm.append(el('span', 'ca-wdate', `${t('week_of')} ${A().fmtDate(w, true)}`), el('span', 'ca-wmeta', `${ss.length} ${t('sessions')} · ${[...new Set(ss.filter(isUnit).map((s) => unitName(sub, s.unit)))].join(' · ') || t(ss[0].kind)}`)); d.append(sm);
      const body = el('div', 'ca-unitbody'); body.append(lessonRows(ss, true));
      const n = tutorNote(sub, w); if (n) body.append(noteBlock(n));
      const b = el('button', 'ca-btn', t('test_for_week')); b.type = 'button'; b.addEventListener('click', () => onTest(w)); body.append(b);
      d.append(body); card.append(d);
    });
    const unl = (D().meta.unlogged || []).filter((u) => u.subject === sub);
    if (unl.length) card.append(el('p', 'ca-note ca-warnnote', fmt('unlogged_all', { n: unl.length, d: unl.map((u) => A().fmtDate(u.date, true)).join(', ') })));
    return card;
  }
  function technique(sub) {
    const card = el('article', 'ca-card ca-technique'); card.append(el('h3', null, t('technique')), el('p', 'ca-note', t('technique_note')));
    card.append(tipList(content(sub).technique || []));
    return card;
  }

  function render(sub) {
    const root = document.getElementById('study-' + sub); if (!root) return;
    root.replaceChildren();
    let test;
    const onTest = (w) => test.select(w);
    root.append(hero(sub));
    const grid = el('div', 'ca-grid ca-grid-2 ca-studygrid'); grid.append(thisWeek(sub, onTest)); test = testCard(sub); grid.append(test); root.append(grid);
    root.append(technique(sub), chapterMap(sub), pastWeeks(sub, onTest));
  }

  // ---- business: decks instead of a class log ------------------------------------
  function renderBusiness() {
    const sub = 'business', root = document.getElementById('study-business'); if (!root) return;
    root.replaceChildren();
    const box = el('section', 'ca-hero ca-business');
    const main = el('div', 'ca-hero-main');
    main.append(el('p', 'ca-eyebrow', t('where_now')), el('h2', null, t('bus_hero_h')), el('p', 'ca-hero-line', t('bus_hero_p')));
    const ready = D().materials.filter((m) => m.status === 'ready').length;
    box.append(main);
    const stats = el('div', 'ca-hero-stats');
    stats.append(stat(t('k_deck_share'), A().pct(A().share('business_igcse', 'prepared')), t('d_bus_prepared')));
    stats.append(stat(t('k_decks'), `${ready}/${D().materials.length}`, t('d_decks')));
    stats.append(examStat('business_igcse'));
    box.append(stats);
    const links = el('div', 'ca-hero-links'); const L = (D().meta.links || {}).business || {}; if (L.hub) links.append(link(L.hub, t('open_hub'))); box.append(links);
    root.append(box);
    const grid = el('div', 'ca-grid ca-grid-2 ca-studygrid');
    const decks = el('article', 'ca-card'); decks.append(el('h3', null, t('decks')), el('p', 'ca-note', t('decks_note')));
    const ul = el('ul', 'ca-decks');
    for (const m of D().materials) {
      const li = el('li'); const title = el('div', 'ca-dtitle');
      if (m.file && m.status === 'ready') title.append(link(m.file, m.title, 'ca-dlink')); else title.append(el('span', null, m.title));
      title.append(A().pill(m.status, t(m.status)));
      li.append(el('span', 'ca-dnum', m.session), title, el('p', 'ca-dblurb', m.blurb || ''));
      ul.append(li);
    }
    decks.append(ul); grid.append(decks);
    grid.append(technique(sub)); root.append(grid);
    const map = el('article', 'ca-card'); map.append(el('h3', null, t('chapter_map')), el('p', 'ca-note', t('bus_map_note')));
    for (const r of rows(sub)) {
      const d = el('details', 'ca-unit ' + r.status); d.id = `unit-business-${r.unit}`;
      const sm = el('summary'); sm.append(el('span', 'ca-ucode', r.unit), el('span', 'ca-uname', A().name(r)), A().pill(r.status, t(r.status)), el('span', 'ca-w', `${Number(r.weight)}% ${t('weight')}`)); d.append(sm);
      const body = el('div', 'ca-unitbody'); body.append(chips(r));
      const decksFor = D().materials.filter((m) => (m.units || '').split(/[,\s]+/).includes(r.unit) && m.file && m.status === 'ready');
      if (decksFor.length) { const p = el('p', 'ca-decklinks'); p.append(el('b', null, t('decks') + ': ')); decksFor.forEach((m, i) => { if (i) p.append(' · '); p.append(link(m.file, m.title, 'ca-link')); }); body.append(p); }
      const bank = content(sub).units[r.unit] || {};
      if (bank.tips && bank.tips.length) { body.append(el('h4', 'ca-h4', t('tips'))); body.append(tipList(bank.tips)); }
      if (bank.cards && bank.cards.length) { body.append(el('h4', 'ca-h4', t('cards'))); body.append(flashcards(bank.cards)); }
      d.append(body); map.append(d);
    }
    root.append(map);
    root.append(html('p', 'ca-note', t('bus_log_note')));
  }

  // ---- compact card for the Overall tab --------------------------------------------
  function gatewayCard(sub) {
    const c = current(sub);
    const card = el('article', 'ca-gate ca-' + sub);
    card.append(el('div', 'ca-k', A().subjName(sub)));
    if (sub === 'business') {
      card.append(el('div', 'ca-gate-h', t('bus_hero_h')), el('p', 'ca-gate-line', `${A().pct(A().share('business_igcse', 'prepared'))} ${t('d_bus_prepared')}`));
    } else {
      card.append(el('div', 'ca-gate-h', c.cur ? unitName(sub, c.cur.unit) : t('no_sessions_yet')));
      if (c.lastTaught) card.append(el('p', 'ca-gate-line', `${t('last_lesson')}: ${A().fmtDate(c.lastTaught.date, true)} · ${c.lastTaught.content}`));
      const nx = c.nextSubs.length ? `${t('finish_chapter')}: ${c.nextSubs.join(', ')}` : c.next ? unitName(sub, c.next.unit) : t('all_taught');
      card.append(el('p', 'ca-gate-line', `${t('next_up')}: ${nx}`));
      card.append(el('p', 'ca-gate-line ca-muted', `${A().pct(c.coverage)} ${t('d_cov')}`));
    }
    const b = el('button', 'ca-btn', fmt('open_tab', { s: A().subjName(sub) })); b.type = 'button'; b.addEventListener('click', () => A().go(sub)); card.append(b);
    return card;
  }

  window.caStudy = { render, renderBusiness, gatewayCard, current, unitName };
})();
