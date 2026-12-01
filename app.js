(() => {
  'use strict';

  /* ================= Daten ================= */

  const DATA = window.CHALLENGE_DATA || [];
  const INITIAL_DONE = window.CHALLENGE_INITIAL_DONE || [];
  const STORE_KEY = 'gc111:progress';
  const UI_KEY = 'gc111:ui';
  const SYNC_PARAM = 'sync=';

  const DIFFS = [
    { key: 'mittel', label: 'Mittel' },
    { key: 'schwer', label: 'Schwer' },
    { key: 'sehr-schwer', label: 'Sehr schwer' },
    { key: 'brutal', label: 'Brutal' },
  ];
  const diffKey = (label) =>
    (DIFFS.find((d) => d.label.toLowerCase() === String(label).toLowerCase()) || DIFFS[0]).key;
  const diffLabel = (key) => (DIFFS.find((d) => d.key === key) || DIFFS[0]).label;

  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ß/g, 'ss');

  const challenges = [];
  DATA.forEach((cat, catIndex) => {
    cat.items.forEach((it) => {
      challenges.push({
        id: it.id,
        title: it.title,
        effort: it.effort,
        difficulty: it.difficulty,
        diff: diffKey(it.difficulty),
        category: cat.category,
        catIndex,
        haystack: norm([it.title, cat.category, it.difficulty, it.effort].join(' ')),
      });
    });
  });
  const byId = new Map(challenges.map((c) => [c.id, c]));
  const TOTAL = challenges.length;

  /* ================= Speicher ================= */

  const store = {
    get(key) {
      try { return localStorage.getItem(key); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
    },
  };

  /** progress: { [id]: { done: boolean, date: 'YYYY-MM-DD' | '', note: string } } */
  let progress = loadProgress();

  function sanitizeItems(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, v] of Object.entries(raw)) {
      const id = Number(k);
      if (!byId.has(id) || !v || typeof v !== 'object') continue;
      const entry = {
        done: !!v.done,
        date: typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : '',
        note: typeof v.note === 'string' ? v.note.slice(0, 5000) : '',
      };
      if (entry.done || entry.note) out[id] = entry;
    }
    return out;
  }

  function loadProgress() {
    const raw = store.get(STORE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return sanitizeItems(parsed.items || parsed);
      } catch (e) { /* kaputte Daten → neu anfangen */ }
    }
    const seed = {};
    INITIAL_DONE.forEach((id) => { if (byId.has(id)) seed[id] = { done: true, date: '', note: '' }; });
    return seed;
  }

  let saveFailedShown = false;
  function saveProgress() {
    const ok = store.set(STORE_KEY, JSON.stringify({ v: 1, items: progress }));
    if (!ok && !saveFailedShown) {
      saveFailedShown = true;
      showToast('Speichern nicht möglich – ist privates Surfen aktiv?');
    }
  }

  const entry = (id) => progress[id] || { done: false, date: '', note: '' };
  const isDone = (id) => !!(progress[id] && progress[id].done);

  function setEntry(id, next) {
    const clean = { done: !!next.done, date: next.date || '', note: next.note || '' };
    if (clean.done || clean.note) progress[id] = clean;
    else delete progress[id];
  }

  /* ================= UI-Zustand ================= */

  const ui = Object.assign({ status: 'all', theme: 'auto' }, safeParse(store.get(UI_KEY)));
  const filters = { status: ['all', 'open', 'done'].includes(ui.status) ? ui.status : 'all', cat: null, diff: null, q: '' };

  function safeParse(s) {
    try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function saveUi() {
    store.set(UI_KEY, JSON.stringify({ status: filters.status, theme: ui.theme }));
  }

  /* ================= Hilfen ================= */

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function todayIso() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function formatDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
  }
  function titleHtml(title) {
    const i = title.indexOf(': ');
    if (i > 0 && i < 48) return `<b>${esc(title.slice(0, i))}</b>${esc(title.slice(i))}`;
    return esc(title);
  }
  function shortTitle(title, max = 36) {
    return title.length > max ? title.slice(0, max - 1).trimEnd() + '…' : title;
  }

  /* ================= Aufbau ================= */

  const listEl = $('#list');
  const chipsEl = $('#chips');
  const diffGridEl = $('#diffGrid');
  const cardEls = new Map();
  const sectionEls = [];

  function buildDiffTiles() {
    diffGridEl.innerHTML = DIFFS.map((d) => `
      <button type="button" class="diff-tile" data-diff="${d.key}" aria-pressed="false">
        <span class="dt-name">${d.label}</span>
        <span class="dt-count"></span>
        <span class="mini-bar"><i></i></span>
      </button>`).join('');
  }

  function buildChips() {
    const parts = [`<button type="button" class="chip chip-filter" id="diffChip" hidden></button>`];
    parts.push(`<button type="button" class="chip" data-cat="all" aria-pressed="true">Alle Kategorien</button>`);
    DATA.forEach((cat, i) => {
      parts.push(`<button type="button" class="chip" data-cat="${i}" aria-pressed="false"><span aria-hidden="true">${cat.icon || ''}</span>${esc(cat.category)}<span class="chip-n"></span></button>`);
    });
    chipsEl.innerHTML = parts.join('');
  }

  function cardHtml(c) {
    return `
      <li class="card" id="c-${c.id}" data-id="${c.id}" data-diff="${c.diff}">
        <label class="check" title="Als geschafft markieren">
          <input type="checkbox" aria-label="${esc(c.title)} – geschafft">
          <span class="box">${icon('check')}</span>
        </label>
        <div class="card-content">
          <button type="button" class="card-toggle" aria-expanded="false" aria-controls="d-${c.id}">
            <span class="card-title">${titleHtml(c.title)}</span>
            <span class="card-meta">
              <span class="pill">${esc(c.difficulty)}</span>
              <span class="meta-item">${icon('clock')}${esc(c.effort)}</span>
              <span class="meta-item done-badge">${icon('check')}<span class="done-text">Geschafft</span></span>
              <span class="meta-item note-flag" hidden>${icon('note')}Notiz</span>
            </span>
            <svg class="chev" aria-hidden="true"><use href="#i-chev"/></svg>
          </button>
          <div class="details" id="d-${c.id}" hidden>
            <div class="field date-field">
              <label for="date-${c.id}">Geschafft am</label>
              <input type="date" id="date-${c.id}" max="${todayIso()}">
            </div>
            <div class="field">
              <label for="note-${c.id}">Notizen</label>
              <textarea id="note-${c.id}" rows="3" placeholder="Build, Strategie, Anzahl Versuche, Link zum Clip …"></textarea>
            </div>
          </div>
        </div>
      </li>`;
  }

  function buildList() {
    listEl.innerHTML = DATA.map((cat, i) => `
      <section class="cat" data-cat="${i}" aria-labelledby="cat-h-${i}">
        <div class="cat-head">
          <span class="cat-icon" aria-hidden="true">${cat.icon || '🎮'}</span>
          <h2 id="cat-h-${i}">${esc(cat.category)}</h2>
          <span class="cat-progress"><span class="mini-bar"><i></i></span><span class="cat-count"></span></span>
        </div>
        <ul class="cards">${challenges.filter((c) => c.catIndex === i).map(cardHtml).join('')}</ul>
      </section>`).join('');

    listEl.querySelectorAll('.cat').forEach((sec) => sectionEls.push(sec));
    listEl.querySelectorAll('.card').forEach((el) => cardEls.set(Number(el.dataset.id), el));
  }

  /* ================= Aktualisieren ================= */

  function renderCard(id) {
    const el = cardEls.get(id);
    if (!el) return;
    const e = entry(id);
    el.classList.toggle('is-done', e.done);
    const cb = el.querySelector('.check input');
    cb.checked = e.done;
    el.querySelector('.check').title = e.done ? 'Als offen markieren' : 'Als geschafft markieren';
    el.querySelector('.done-text').textContent = e.date ? `Geschafft am ${formatDate(e.date)}` : 'Geschafft';
    el.querySelector('.note-flag').hidden = !e.note.trim();
    el.querySelector('.date-field').hidden = !e.done;
    const dateIn = el.querySelector('input[type="date"]');
    if (document.activeElement !== dateIn) dateIn.value = e.date || '';
    const ta = el.querySelector('textarea');
    if (document.activeElement !== ta) ta.value = e.note || '';
  }

  function renderStats() {
    const done = challenges.filter((c) => isDone(c.id)).length;
    const pct = TOTAL ? Math.round((done / TOTAL) * 100) : 0;
    const exactPct = TOTAL ? (done / TOTAL) * 100 : 0;

    $('#doneCount').textContent = done;
    $('#totalCount').textContent = TOTAL;
    $('#pct').textContent = pct;
    $('#ring').setAttribute('aria-label', `${pct} Prozent geschafft`);
    $('#ringBar').style.strokeDasharray = `${exactPct === 0 ? 0 : Math.max(exactPct, 1.5)} 100`;

    const open = TOTAL - done;
    $('#heroSub').textContent = done === TOTAL ? 'Alle geschafft. Legende! 👑' : `geschafft · ${open} offen`;
    const next = [10, 25, 50, 75, 100, TOTAL].find((m) => m > done);
    $('#heroNext').textContent = next ? `Nächster Meilenstein: ${next} 🏁` : '';

    DIFFS.forEach((d) => {
      const all = challenges.filter((c) => c.diff === d.key);
      const dn = all.filter((c) => isDone(c.id)).length;
      const tile = diffGridEl.querySelector(`[data-diff="${d.key}"]`);
      tile.querySelector('.dt-count').innerHTML = `${dn}<small> / ${all.length}</small>`;
      tile.querySelector('.mini-bar i').style.width = `${all.length ? (dn / all.length) * 100 : 0}%`;
      tile.setAttribute('aria-label', `${d.label}: ${dn} von ${all.length} geschafft – filtern`);
    });

    DATA.forEach((cat, i) => {
      const all = challenges.filter((c) => c.catIndex === i);
      const dn = all.filter((c) => isDone(c.id)).length;
      const sec = sectionEls[i];
      sec.querySelector('.cat-count').textContent = `${dn}/${all.length}`;
      sec.querySelector('.cat-progress .mini-bar i').style.width = `${(dn / all.length) * 100}%`;
      sec.classList.toggle('cat-complete', dn === all.length);
      const chip = chipsEl.querySelector(`[data-cat="${i}"] .chip-n`);
      if (chip) chip.textContent = `${dn}/${all.length}`;
    });

    const counts = { all: TOTAL, open, done };
    document.querySelectorAll('#statusSeg button').forEach((b) => {
      const label = { all: 'Alle', open: 'Offen', done: 'Geschafft' }[b.dataset.status];
      b.textContent = label;
      b.title = `${label} (${counts[b.dataset.status]})`;
    });
  }

  function matches(c) {
    if (filters.cat !== null && c.catIndex !== filters.cat) return false;
    if (filters.diff && c.diff !== filters.diff) return false;
    const d = isDone(c.id);
    if (filters.status === 'open' && d) return false;
    if (filters.status === 'done' && !d) return false;
    if (filters.q) {
      const hay = c.haystack + ' ' + norm(entry(c.id).note);
      const terms = norm(filters.q).split(/\s+/).filter(Boolean);
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  }

  function applyFilters() {
    let visible = 0;
    challenges.forEach((c) => {
      const el = cardEls.get(c.id);
      const show = matches(c);
      el.hidden = !show;
      el.classList.remove('leaving');
      if (show) visible++;
    });
    sectionEls.forEach((sec) => {
      sec.hidden = !sec.querySelector('.card:not([hidden])');
    });

    const empty = $('#empty');
    empty.hidden = visible > 0;
    if (!visible) {
      const anyFilter = filters.q || filters.cat !== null || filters.diff || filters.status !== 'all';
      let text = 'Keine Challenges gefunden.';
      if (filters.status === 'done' && !filters.q && filters.cat === null && !filters.diff) text = 'Noch nichts geschafft – Zeit, loszulegen! 🎮';
      else if (filters.status === 'open' && !filters.q) text = 'Hier ist alles geschafft. Stark! 🏆';
      $('#emptyText').textContent = text;
      $('#resetFilters').hidden = !anyFilter;
    }

    // Steuerelemente spiegeln
    document.querySelectorAll('#statusSeg button').forEach((b) =>
      b.setAttribute('aria-checked', String(b.dataset.status === filters.status)));
    chipsEl.querySelectorAll('[data-cat]').forEach((b) => {
      const v = b.dataset.cat === 'all' ? null : Number(b.dataset.cat);
      b.setAttribute('aria-pressed', String(v === filters.cat));
    });
    diffGridEl.querySelectorAll('.diff-tile').forEach((t) =>
      t.setAttribute('aria-pressed', String(t.dataset.diff === filters.diff)));
    const dc = $('#diffChip');
    if (filters.diff) {
      dc.hidden = false;
      dc.dataset.diff = filters.diff;
      dc.innerHTML = `${diffLabel(filters.diff)} ${icon('x')}`;
      dc.setAttribute('aria-label', `Filter ${diffLabel(filters.diff)} entfernen`);
    } else {
      dc.hidden = true;
    }
    $('#searchClear').hidden = !filters.q;
  }

  /* ================= Aktionen ================= */

  let refilterTimer = 0;
  function scheduleRefilter(id) {
    // Bei aktivem Status-Filter Karte kurz sichtbar lassen und dann sanft ausblenden.
    const c = byId.get(id);
    if (!c || matches(c)) return;
    const el = cardEls.get(id);
    clearTimeout(refilterTimer);
    refilterTimer = setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(applyFilters, 350);
    }, 650);
  }

  function setDone(id, done, opts = {}) {
    const before = { ...entry(id) };
    const e = { ...before };
    e.done = done;
    if (done && !e.date) e.date = todayIso();
    if (!done) e.date = '';
    const doneBefore = challenges.filter((c) => isDone(c.id)).length;
    setEntry(id, e);
    saveProgress();
    renderCard(id);
    renderStats();
    scheduleRefilter(id);

    if (opts.silent) return;
    const c = byId.get(id);
    if (done) {
      const cb = cardEls.get(id).querySelector('.box');
      const r = cb.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 18);
      const doneNow = doneBefore + 1;
      const milestone = [10, 25, 50, 75, 100].includes(doneNow);
      if (doneNow === TOTAL) {
        bigCelebration();
        showToast('ALLE 111 CHALLENGES GESCHAFFT! 👑🏆🎉', { duration: 8000 });
      } else if (milestone) {
        bigCelebration(0.5);
        showToast(`Meilenstein: ${doneNow} Challenges geschafft! 🏆`, { undo: () => restore(id, before), duration: 6000 });
      } else {
        showToast(`„${shortTitle(c.title)}“ geschafft 🎉`, { undo: () => restore(id, before) });
      }
    } else {
      showToast(`„${shortTitle(c.title)}“ wieder offen`, { undo: () => restore(id, before) });
    }
  }

  function restore(id, prev) {
    setEntry(id, prev);
    saveProgress();
    renderCard(id);
    renderStats();
    clearTimeout(refilterTimer);
    applyFilters();
  }

  function toggleDetails(id, force) {
    const el = cardEls.get(id);
    const btn = el.querySelector('.card-toggle');
    const det = el.querySelector('.details');
    const open = force !== undefined ? force : det.hidden;
    det.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    el.classList.toggle('is-open', open);
  }

  function pickRandom() {
    // Nur sichtbare, offene Challenges berücksichtigen; wenn keine da sind, alle offenen.
    let pool = challenges.filter((c) => !isDone(c.id) && !cardEls.get(c.id).hidden);
    if (!pool.length) {
      pool = challenges.filter((c) => !isDone(c.id));
      if (!pool.length) { showToast('Alles geschafft – da gibt es nichts mehr zu würfeln! 👑'); return; }
      resetFilters();
    }
    const c = pool[Math.floor(Math.random() * pool.length)];
    const el = cardEls.get(c.id);
    toggleDetails(c.id, true);
    el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    showToast(`🎲 ${shortTitle(c.title, 48)}`);
  }

  function resetFilters() {
    filters.q = '';
    filters.cat = null;
    filters.diff = null;
    filters.status = 'all';
    $('#search').value = '';
    saveUi();
    applyFilters();
  }

  /* ================= Toast ================= */

  const toastEl = $('#toast');
  let toastTimer = 0;
  function showToast(msg, { undo, duration = 4000 } = {}) {
    clearTimeout(toastTimer);
    toastEl.hidden = true;
    toastEl.innerHTML = `<span class="toast-msg"></span>${undo ? '<button type="button">Rückgängig</button>' : ''}`;
    toastEl.querySelector('.toast-msg').textContent = msg;
    if (undo) {
      toastEl.querySelector('button').addEventListener('click', () => {
        undo();
        hideToast();
      }, { once: true });
    }
    void toastEl.offsetWidth;
    toastEl.hidden = false;
    toastTimer = setTimeout(hideToast, duration);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    toastEl.hidden = true;
  }

  /* ================= Konfetti ================= */

  const COLORS = ['#8b5cf6', '#22d3ee', '#34d399', '#facc15', '#fb923c', '#fb7185'];
  function burst(x, y, n = 16, spread = 1) {
    if (reduceMotion() || !document.body.animate) return;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'confetti';
      p.style.background = COLORS[i % COLORS.length];
      if (i % 3 === 0) p.style.borderRadius = '50%';
      document.body.appendChild(p);
      const angle = Math.random() * Math.PI * 2;
      const dist = (40 + Math.random() * 60) * spread;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist - 20 * spread;
      const rot = (Math.random() - 0.5) * 720;
      const s = 0.6 + Math.random() * 0.8;
      p.animate(
        [
          { transform: `translate(${x - 4}px, ${y - 4}px) scale(${s}) rotate(0deg)`, opacity: 1 },
          { transform: `translate(${x - 4 + dx}px, ${y - 4 + dy + 40 * spread}px) scale(${s * 0.6}) rotate(${rot}deg)`, opacity: 0 },
        ],
        { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.15,.7,.3,1)' }
      ).onfinish = () => p.remove();
    }
  }
  function bigCelebration(intensity = 1) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const shots = Math.round(5 * intensity) + 1;
    for (let i = 0; i < shots; i++) {
      setTimeout(() => burst(w * (0.15 + Math.random() * 0.7), h * (0.2 + Math.random() * 0.4), 26, 2.2), i * 160);
    }
  }

  /* ================= Theme ================= */

  function applyTheme() {
    const t = ui.theme;
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    document.querySelectorAll('#themeSeg button').forEach((b) =>
      b.setAttribute('aria-checked', String(b.dataset.theme === (t || 'auto'))));
  }

  /* ================= Dialoge ================= */

  const menuDlg = $('#menu');
  const confirmDlg = $('#confirm');

  function openDialog(dlg) {
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function confirmBox(title, text, okLabel = 'OK', danger = false) {
    return new Promise((resolve) => {
      $('#confirmTitle').textContent = title;
      $('#confirmText').textContent = text;
      const ok = $('#confirmOk');
      ok.textContent = okLabel;
      ok.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      confirmDlg.returnValue = '';
      const onClose = () => {
        confirmDlg.removeEventListener('close', onClose);
        resolve(confirmDlg.returnValue === 'ok');
      };
      confirmDlg.addEventListener('close', onClose);
      openDialog(confirmDlg);
    });
  }

  // Klick auf den Hintergrund schließt Dialoge
  [menuDlg, confirmDlg].forEach((dlg) => {
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) dlg.close('cancel');
    });
  });

  /* ================= Übertragen & Backup ================= */

  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(s) {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  // Kompaktes Format für den Link: { d: [[id, 'YYYYMMDD'|0], …], n: [[id, note], …] }
  function encodeSync() {
    const d = [];
    const n = [];
    Object.entries(progress).forEach(([id, e]) => {
      if (e.done) d.push([Number(id), e.date ? e.date.replace(/-/g, '') : 0]);
      if (e.note) n.push([Number(id), e.note]);
    });
    const payload = { v: 1, d };
    if (n.length) payload.n = n;
    return b64urlEncode(JSON.stringify(payload));
  }
  function decodeSync(s) {
    const p = JSON.parse(b64urlDecode(s));
    const items = {};
    (p.d || []).forEach(([id, date]) => {
      const ds = date ? String(date) : '';
      items[id] = { done: true, date: ds.length === 8 ? `${ds.slice(0, 4)}-${ds.slice(4, 6)}-${ds.slice(6)}` : '', note: '' };
    });
    (p.n || []).forEach(([id, note]) => {
      items[id] = Object.assign(items[id] || { done: false, date: '' }, { note: String(note) });
    });
    return sanitizeItems(items);
  }

  function syncUrl() {
    return `${location.origin}${location.pathname}#${SYNC_PARAM}${encodeSync()}`;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const inp = $('#syncLink');
      inp.focus();
      inp.select();
      try { return document.execCommand('copy'); } catch (err) { return false; }
    }
  }

  function summarize(items) {
    const vals = Object.values(items);
    return {
      done: vals.filter((e) => e.done).length,
      notes: vals.filter((e) => e.note).length,
    };
  }

  async function offerImport(items, sourceLabel) {
    const incoming = summarize(items);
    const current = summarize(progress);
    const ok = await confirmBox(
      'Fortschritt übernehmen?',
      `${sourceLabel} enthält ${incoming.done} geschaffte Challenges` +
        (incoming.notes ? ` und ${incoming.notes} Notiz${incoming.notes === 1 ? '' : 'en'}` : '') +
        `. Auf diesem Gerät sind gerade ${current.done} geschafft – das wird ersetzt.`,
      'Übernehmen'
    );
    if (!ok) return;
    progress = items;
    saveProgress();
    renderAll();
    showToast(`Fortschritt übernommen: ${incoming.done} / ${TOTAL} geschafft ✅`);
  }

  function checkSyncHash() {
    const h = location.hash.slice(1);
    if (!h.startsWith(SYNC_PARAM)) return;
    history.replaceState(null, '', location.pathname + location.search);
    let items;
    try {
      items = decodeSync(h.slice(SYNC_PARAM.length));
    } catch (e) {
      showToast('Der Übertragungs-Link ist leider kaputt oder unvollständig.');
      return;
    }
    offerImport(items, 'Der Link');
  }

  function exportFile() {
    const data = {
      app: '111-gaming-challenge',
      v: 1,
      exportedAt: new Date().toISOString(),
      items: progress,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gaming-challenges-backup-${todayIso()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup gespeichert 💾');
  }

  function importFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const items = sanitizeItems(parsed.items || parsed);
        menuDlg.close();
        offerImport(items, 'Die Datei');
      } catch (e) {
        showToast('Diese Datei ist kein gültiges Backup.');
      }
    };
    reader.readAsText(file);
  }

  /* ================= Events ================= */

  function bindEvents() {
    // Abhaken
    listEl.addEventListener('change', (ev) => {
      const t = ev.target;
      const card = t.closest('.card');
      if (!card) return;
      const id = Number(card.dataset.id);
      if (t.matches('.check input')) {
        setDone(id, t.checked);
      } else if (t.matches('input[type="date"]')) {
        const e = { ...entry(id), date: t.value || '' };
        setEntry(id, e);
        saveProgress();
        renderCard(id);
      }
    });

    // Notizen (verzögert speichern)
    const noteTimers = new Map();
    listEl.addEventListener('input', (ev) => {
      const t = ev.target;
      if (!t.matches('textarea')) return;
      const id = Number(t.closest('.card').dataset.id);
      clearTimeout(noteTimers.get(id));
      noteTimers.set(id, setTimeout(() => {
        setEntry(id, { ...entry(id), note: t.value });
        saveProgress();
        cardEls.get(id).querySelector('.note-flag').hidden = !t.value.trim();
      }, 300));
    });
    listEl.addEventListener('focusout', (ev) => {
      const t = ev.target;
      if (!t.matches('textarea')) return;
      const id = Number(t.closest('.card').dataset.id);
      clearTimeout(noteTimers.get(id));
      if (entry(id).note !== t.value) {
        setEntry(id, { ...entry(id), note: t.value });
        saveProgress();
      }
      renderCard(id);
    });

    // Details auf- und zuklappen
    listEl.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.card-toggle');
      if (!btn) return;
      toggleDetails(Number(btn.closest('.card').dataset.id));
    });

    // Suche
    const search = $('#search');
    let searchTimer = 0;
    search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        filters.q = search.value.trim();
        applyFilters();
      }, 80);
    });
    $('#searchClear').addEventListener('click', () => {
      search.value = '';
      filters.q = '';
      applyFilters();
      search.focus();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === '/' && !ev.target.closest('input, textarea') && !document.querySelector('dialog[open]')) {
        ev.preventDefault();
        search.focus();
      } else if (ev.key === 'Escape' && document.activeElement === search && search.value) {
        search.value = '';
        filters.q = '';
        applyFilters();
      }
    });

    // Status
    $('#statusSeg').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-status]');
      if (!b) return;
      filters.status = b.dataset.status;
      saveUi();
      applyFilters();
    });

    // Kategorien
    chipsEl.addEventListener('click', (ev) => {
      if (ev.target.closest('#diffChip')) {
        filters.diff = null;
        applyFilters();
        return;
      }
      const b = ev.target.closest('[data-cat]');
      if (!b) return;
      const v = b.dataset.cat === 'all' ? null : Number(b.dataset.cat);
      filters.cat = filters.cat === v ? null : v;
      applyFilters();
      b.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', inline: 'nearest', block: 'nearest' });
      scrollToListTop();
    });

    // Schwierigkeit
    diffGridEl.addEventListener('click', (ev) => {
      const t = ev.target.closest('.diff-tile');
      if (!t) return;
      filters.diff = filters.diff === t.dataset.diff ? null : t.dataset.diff;
      applyFilters();
      if (filters.diff) scrollToListTop();
    });

    $('#resetFilters').addEventListener('click', resetFilters);
    $('#randomBtn').addEventListener('click', pickRandom);

    // Menü
    const openMenu = () => {
      $('#syncOut').hidden = true;
      openDialog(menuDlg);
    };
    $('#menuBtn').addEventListener('click', openMenu);
    $('#footMenu').addEventListener('click', openMenu);

    $('#syncBtn').addEventListener('click', async () => {
      const url = syncUrl();
      $('#syncLink').value = url;
      $('#syncOut').hidden = false;
      const touch = window.matchMedia('(pointer: coarse)').matches;
      if (touch && navigator.share) {
        try {
          await navigator.share({ title: '111 Gaming-Challenges – mein Fortschritt', url });
          return;
        } catch (e) { /* abgebrochen → Link bleibt zum Kopieren sichtbar */ }
      }
      if (await copyText(url)) showToast('Link kopiert – öffne ihn auf dem anderen Gerät 📲');
    });
    $('#syncCopy').addEventListener('click', async () => {
      if (await copyText($('#syncLink').value)) showToast('Link kopiert 📋');
    });

    $('#exportBtn').addEventListener('click', exportFile);
    $('#importBtn').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (f) importFile(f);
      ev.target.value = '';
    });

    $('#themeSeg').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-theme]');
      if (!b) return;
      ui.theme = b.dataset.theme;
      saveUi();
      applyTheme();
    });

    $('#resetBtn').addEventListener('click', async () => {
      menuDlg.close();
      const n = summarize(progress);
      const ok = await confirmBox(
        'Alles zurücksetzen?',
        `Damit werden ${n.done} geschaffte Challenges` + (n.notes ? ` und ${n.notes} Notizen` : '') +
          ' auf diesem Gerät gelöscht. Tipp: Vorher ein Backup speichern.',
        'Löschen',
        true
      );
      if (!ok) return;
      progress = {};
      saveProgress();
      renderAll();
      showToast('Fortschritt gelöscht.');
    });

    // Andere Tabs synchron halten
    window.addEventListener('storage', (ev) => {
      if (ev.key === STORE_KEY) {
        progress = loadProgress();
        renderAll();
      }
    });

    window.addEventListener('hashchange', checkSyncHash);

    // Toolbar-Höhe für Sticky-Überschriften messen
    const toolbar = $('#toolbar');
    const setH = () => document.documentElement.style.setProperty('--toolbar-h', `${toolbar.offsetHeight}px`);
    setH();
    if (window.ResizeObserver) new ResizeObserver(setH).observe(toolbar);
    else window.addEventListener('resize', setH);

    // Rand unter der Toolbar, sobald sie klebt
    const sentinel = document.createElement('div');
    toolbar.before(sentinel);
    if (window.IntersectionObserver) {
      new IntersectionObserver(([e]) => toolbar.classList.toggle('stuck', !e.isIntersecting)).observe(sentinel);
    }
  }

  function scrollToListTop() {
    const toolbar = $('#toolbar');
    const listTop = listEl.getBoundingClientRect().top + window.scrollY - toolbar.offsetHeight;
    if (window.scrollY > listTop) {
      window.scrollTo({ top: listTop, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }

  function renderAll() {
    challenges.forEach((c) => renderCard(c.id));
    renderStats();
    applyFilters();
  }

  /* ================= Start ================= */

  buildDiffTiles();
  buildChips();
  buildList();
  applyTheme();
  bindEvents();
  renderAll();
  checkSyncHash();
})();
