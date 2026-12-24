/* Weekly progress test engine. Builds a test from the authored banks in content/*.js for the chapters taught around a given week,
   marks the MCQ, lets the student self-mark the structured questions against the mark scheme, and keeps the scores in localStorage
   (key ca.quiz.<subject>). Everything runs in the browser; nothing is sent anywhere. */
(() => {
  const A = () => window.caApp;
  const t = (k) => A().t(k);
  const fmt = (k, o) => A().fmt(k, o);
  const el = (...a) => A().el(...a);
  const html = (...a) => A().html(...a);
  const KEY = (sub) => 'ca.quiz.' + sub;
  const MCQ_RECENT = 6, MCQ_REVIEW = 3, SHORT_N = 2, MINUTES = 30;

  // deterministic RNG so that the test for a given subject + week is the same on every visit
  const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = (seed) => { let a = hash(seed); return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; };
  const shuffle = (arr, r) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function load(sub) { try { const v = JSON.parse(localStorage.getItem(KEY(sub)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
  function save(sub, rows) { try { localStorage.setItem(KEY(sub), JSON.stringify(rows)); } catch { /* private mode: scores just are not kept */ } }
  function history(sub, kind = 'weekly') { return load(sub).filter((h) => (h.kind || 'weekly') === kind && h.max > 0).sort((a, b) => (a.date < b.date ? -1 : 1)); }

  // round-robin over units so one chapter cannot take the whole test
  function pick(pool, n, r) {
    const byUnit = new Map();
    for (const q of shuffle(pool, r)) { if (!byUnit.has(q.unit)) byUnit.set(q.unit, []); byUnit.get(q.unit).push(q); }
    const units = shuffle([...byUnit.keys()], r), out = [];
    while (out.length < n && units.some((u) => byUnit.get(u).length)) for (const u of units) { const q = byUnit.get(u).shift(); if (q) out.push(q); if (out.length >= n) break; }
    return out;
  }
  // opts: { week, recentUnits, reviewUnits, unitName(id), subOk(unit, subIdx) -> bool, mode: 'weekly'|'practice' }
  function build(sub, opts) {
    const bank = (window.caContent || {})[sub]; if (!bank) return null;
    const r = rng(`${sub}|${opts.mode}|${opts.week}|${(opts.recentUnits || []).join(',')}`);
    const ok = (unit, q) => (q.sub === undefined || q.sub === null || opts.subOk(unit, q.sub));
    const flat = (units, key) => units.flatMap((u) => ((bank.units[u] || {})[key] || []).filter((q) => ok(u, q)).map((q) => ({ ...q, unit: u })));
    let mcq, short;
    if (opts.mode === 'practice') {
      mcq = pick(flat(opts.recentUnits, 'mcq'), 8, r); short = pick(flat(opts.recentUnits, 'short'), 1, r);
    } else {
      const recentM = flat(opts.recentUnits, 'mcq'), reviewM = flat(opts.reviewUnits, 'mcq');
      mcq = pick(recentM, MCQ_RECENT, r);
      const used = new Set(mcq.map((q) => q.q));
      mcq = mcq.concat(pick(reviewM.filter((q) => !used.has(q.q)), MCQ_REVIEW + (MCQ_RECENT - mcq.length), r));
      if (mcq.length < MCQ_RECENT + MCQ_REVIEW) mcq = mcq.concat(pick(recentM.filter((q) => !mcq.includes(q)), MCQ_RECENT + MCQ_REVIEW - mcq.length, r));
      short = pick(flat(opts.recentUnits, 'short'), SHORT_N, r);
      if (short.length < SHORT_N) short = short.concat(pick(flat(opts.reviewUnits, 'short'), SHORT_N - short.length, r));
    }
    // shuffle the options of each MCQ; the banks always list the correct answer first
    mcq = mcq.map((q) => { const order = shuffle(q.opts.map((_, i) => i), r); return { ...q, order, correct: order.indexOf(q.ans) }; });
    const max = mcq.length + short.reduce((a, q) => a + Number(q.marks || 0), 0);
    return { sub, mode: opts.mode, week: opts.week, mcq, short, max, units: [...new Set([...mcq, ...short].map((q) => q.unit))] };
  }

  const bar = (score, max) => { const b = el('div', 'ca-qbar'); const f = el('div', 'ca-qfill'); f.style.width = (max ? score / max * 100 : 0) + '%'; b.append(f); return b; };
  function historyBars(hist) {
    const box = el('div', 'ca-hist');
    for (const h of hist.slice(-12)) { const col = el('div', 'ca-hcol'); const f = el('div', 'ca-hfill'); f.style.height = Math.max(4, h.score / h.max * 100) + '%'; col.title = `${A().fmtDate(h.date, true)} · ${h.score}/${h.max}`; col.append(f); box.append(col); }
    return box;
  }

  // Renders the test into `root`. Re-render with new opts when the student picks another week.
  function mount(root, sub, opts) {
    root.replaceChildren();
    const test = build(sub, opts);
    if (!test || !test.mcq.length) { root.append(el('p', 'ca-note', t('q_none'))); return; }
    const unitName = opts.unitName || ((u) => u);
    const minutes = opts.mode === 'practice' ? 15 : MINUTES;
    let timer = null, answers = new Array(test.mcq.length).fill(null), selfMarks = test.short.map(() => null), submitted = false, startedAt = null;

    // ---- start screen
    const start = el('div', 'ca-qstart');
    start.append(el('p', 'ca-qintro', opts.mode === 'practice' ? fmt('q_intro_practice', { n: test.mcq.length, u: unitName(test.units[0]) })
      : fmt('q_intro', { m: test.mcq.length, s: test.short.length, marks: test.max, min: minutes })));
    const ul = el('ul', 'ca-qunits'); for (const u of test.units) ul.append(el('li', null, unitName(u))); start.append(ul);
    const prev = history(sub, test.mode).filter((h) => h.week === test.week);
    if (prev.length) start.append(el('p', 'ca-note', fmt('q_prev', { n: prev.length, best: Math.max(...prev.map((h) => h.score)), max: test.max })));
    const startBtn = el('button', 'ca-btn ca-btn-primary', t('q_start')); startBtn.type = 'button';
    start.append(startBtn); root.append(start);

    const paper = el('div', 'ca-qpaper'); paper.hidden = true; root.append(paper);
    startBtn.addEventListener('click', () => { start.hidden = true; paper.hidden = false; startedAt = Date.now(); renderPaper(); tick(); timer = setInterval(tick, 1000); paper.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

    const clock = el('div', 'ca-qclock');
    function tick() {
      const left = minutes * 60 - Math.floor((Date.now() - startedAt) / 1000);
      if (left <= 0) { clock.textContent = t('q_timeup'); clock.classList.add('over'); clearInterval(timer); return; }
      clock.textContent = `${t('q_timeleft')} ${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    }

    function renderPaper() {
      paper.replaceChildren();
      const head = el('div', 'ca-qhead'); head.append(el('strong', null, t(opts.mode === 'practice' ? 'q_practice_title' : 'q_title')), clock); paper.append(head);
      paper.append(el('h4', 'ca-h4', `${t('q_secA')} · ${test.mcq.length} ${t('q_marks')}`));
      test.mcq.forEach((q, i) => {
        const box = el('div', 'ca-q'); box.dataset.i = i;
        box.append(html('div', 'ca-qtext', `<span class="ca-qn">${i + 1}</span> ${q.q} <span class="ca-qunit">${unitName(q.unit)}</span>`));
        const opts4 = el('div', 'ca-qopts');
        q.order.forEach((orig, k) => {
          const id = `q-${sub}-${test.week}-${i}-${k}`;
          const lab = el('label', 'ca-qopt'); const inp = el('input'); inp.type = 'radio'; inp.name = `q-${sub}-${i}`; inp.id = id; inp.value = k;
          inp.addEventListener('change', () => { answers[i] = k; });
          lab.append(inp, html('span', null, `<b>${'ABCD'[k]}</b> ${q.opts[orig]}`)); opts4.append(lab);
        });
        box.append(opts4, el('div', 'ca-qfeedback')); paper.append(box);
      });
      if (test.short.length) {
        paper.append(el('h4', 'ca-h4', `${t('q_secB')} · ${test.short.reduce((a, q) => a + q.marks, 0)} ${t('q_marks')}`));
        test.short.forEach((q, i) => {
          const box = el('div', 'ca-q ca-qshort');
          box.append(html('div', 'ca-qtext', `<span class="ca-qn">${test.mcq.length + i + 1}</span> ${q.q} <span class="ca-qunit">${unitName(q.unit)} · [${q.marks}]</span>`));
          const ta = el('textarea', 'ca-qwork'); ta.rows = 4; ta.placeholder = t('q_work_ph'); box.append(ta);
          const reveal = el('button', 'ca-btn', t('q_reveal')); reveal.type = 'button';
          const scheme = el('div', 'ca-qscheme'); scheme.hidden = true;
          const ol = el('ol'); for (const s of q.steps || []) ol.append(html('li', null, s)); scheme.append(el('div', 'ca-qsch-h', t('q_scheme')), ol);
          if (q.answer) scheme.append(html('p', 'ca-qans', `<b>${t('q_answer')}:</b> ${q.answer}`));
          const mark = el('div', 'ca-qmark'); mark.append(el('span', null, t('q_selfmark')));
          const sel = el('select'); for (let m = 0; m <= q.marks; m++) { const o = el('option', null, `${m} / ${q.marks}`); o.value = m; sel.append(o); }
          sel.addEventListener('change', () => { selfMarks[i] = Number(sel.value); });
          mark.append(sel); scheme.append(mark);
          reveal.addEventListener('click', () => { scheme.hidden = false; reveal.hidden = true; if (selfMarks[i] === null) selfMarks[i] = 0; });
          box.append(reveal, scheme); paper.append(box);
        });
      }
      const submit = el('button', 'ca-btn ca-btn-primary', t('q_submit')); submit.type = 'button';
      const warn = el('p', 'ca-note'); warn.hidden = true;
      submit.addEventListener('click', () => {
        const missing = answers.filter((a) => a === null).length;
        if (missing && !submit.dataset.confirm) { warn.hidden = false; warn.textContent = fmt('q_missing', { n: missing }); submit.dataset.confirm = '1'; submit.textContent = t('q_submit_anyway'); return; }
        finish();
      });
      paper.append(warn, submit);
    }

    function finish() {
      if (submitted) return; submitted = true; clearInterval(timer);
      let mcqScore = 0;
      test.mcq.forEach((q, i) => {
        const box = paper.querySelector(`.ca-q[data-i="${i}"]`); const right = answers[i] === q.correct; if (right) mcqScore++;
        box.classList.add(right ? 'right' : 'wrong');
        box.querySelectorAll('input').forEach((inp) => { inp.disabled = true; const lab = inp.parentElement; if (Number(inp.value) === q.correct) lab.classList.add('is-correct'); else if (Number(inp.value) === answers[i]) lab.classList.add('is-wrong'); });
        box.querySelector('.ca-qfeedback').append(html('div', null, `<b>${right ? t('q_correct') : answers[i] === null ? t('q_blank') : t('q_incorrect')}</b> ${q.why || ''}`));
      });
      const shortScore = selfMarks.reduce((a, m) => a + (m || 0), 0);
      const score = mcqScore + shortScore;
      paper.querySelectorAll('.ca-qshort button, .ca-qshort select').forEach((b) => { if (b.tagName === 'BUTTON') b.hidden = true; else b.disabled = true; });
      paper.querySelectorAll('.ca-qscheme').forEach((s) => { s.hidden = false; });
      paper.querySelector('.ca-btn-primary').remove();
      const row = { kind: test.mode, week: test.week, date: new Date().toISOString().slice(0, 10), score, max: test.max, mcq: mcqScore, mcq_max: test.mcq.length, short: shortScore, short_max: test.max - test.mcq.length, units: test.units, minutes: Math.round((Date.now() - startedAt) / 60000) };
      const rows = load(sub); rows.push(row); save(sub, rows);
      const res = el('div', 'ca-qresult');
      const p = score / test.max;
      res.append(el('div', 'ca-qscore', `${score} / ${test.max}`), bar(score, test.max),
        el('p', null, `${t('q_secA')}: ${mcqScore}/${test.mcq.length}` + (test.short.length ? ` · ${t('q_secB')}: ${shortScore}/${test.max - test.mcq.length} (${t('q_selfmarked')})` : '')),
        el('p', 'ca-qverdict', t(p >= 0.8 ? 'q_v_high' : p >= 0.6 ? 'q_v_mid' : 'q_v_low')));
      const weak = test.mcq.filter((q, i) => answers[i] !== q.correct).map((q) => q.unit);
      if (weak.length) { const u = [...new Set(weak)]; res.append(el('p', 'ca-note', `${t('q_revisit')}: ${u.map(unitName).join(' · ')}`)); }
      const again = el('button', 'ca-btn', t('q_again')); again.type = 'button'; again.addEventListener('click', () => mount(root, sub, opts));
      res.append(again);
      paper.prepend(res); res.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (A().refreshScores) A().refreshScores();
      if (opts.onFinish) opts.onFinish(row);
    }
  }

  // compact history list for the subject tab
  function historyList(sub) {
    const hist = history(sub);
    const box = el('div', 'ca-qhistory');
    if (!hist.length) { box.append(el('p', 'ca-note', t('q_hist_none'))); return box; }
    const tbl = el('table'); const thead = el('thead'); const tr = el('tr');
    for (const k of ['q_h_date', 'q_h_week', 'q_h_score', 'q_h_mcq', 'q_h_short']) tr.append(el('th', null, t(k)));
    thead.append(tr); tbl.append(thead); const tb = el('tbody');
    for (const h of hist.slice().reverse()) {
      const r = el('tr');
      r.append(el('td', 'ca-wk', A().fmtDate(h.date, true)), el('td', 'ca-wk', A().fmtDate(h.week, true)), el('td', 'ca-num', `${h.score}/${h.max} (${Math.round(h.score / h.max * 100)}%)`), el('td', 'ca-num', `${h.mcq}/${h.mcq_max}`), el('td', 'ca-num', h.short_max ? `${h.short}/${h.short_max}` : '—'));
      tb.append(r);
    }
    tbl.append(tb); const wrap = el('div', 'ca-table-wrap'); wrap.append(tbl); box.append(historyBars(hist), wrap);
    return box;
  }

  window.caQuiz = { build, mount, history, historyBars, historyList };
})();
