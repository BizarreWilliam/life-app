'use strict';
{
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const main = $('#main'), PREVIEW = !!LIFE_CONFIG.preview;
  const I = {
    home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    note: '<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', more: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2"/>',
    prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l5 5 9-11"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>', trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>', share: '<path d="M12 15V4M8 8l4-4 4 4M6 12v8h12v-8"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".6"/><circle cx="4.5" cy="12" r=".6"/><circle cx="4.5" cy="18" r=".6"/>', num: '<path d="M10 6h10M10 12h10M10 18h10M4 4l1.5-1v5M4 15.500q3-2 2.500.5L4 19.500h3"/>',
    tick: '<circle cx="6" cy="7" r="3"/><path d="M12 7h8M12 17h8M3.500 17l2 2 3.500-4"/>', img: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 3-3 4 4"/><circle cx="15" cy="9" r="1"/>', table: '<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 12h16M12 5v14"/>',
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', b15: '<path d="M12 5a7.500 7.500 0 11-7 5M12 5l3-2.500M12 5l3 2.500"/>', f15: '<path d="M12 5a7.500 7.500 0 107 5M12 5L9 2.500M12 5L9 7.500"/>', undo: '<path d="M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3"/>', redo: '<path d="M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3"/>'
  };
  const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
  const ib = (a, icon, label, extra = '') => `<button class="ib" data-a="${a}" aria-label="${label}" title="${label}" ${extra}>${ic(icon)}</button>`;
  const COLORS = [['sun', '#f2b632', 'Yellow'], ['clay', '#e2703a', 'Orange'], ['red', '#dc3b35', 'Red'], ['navy', '#4259d9', 'Blue'], ['sky', '#5fb0e5', 'Sky'], ['lime', '#a6d23f', 'Lime'], ['green', '#3f8f3a', 'Green'], ['white', '#f3f3ef', 'White'], ['gray', '#8b9391', 'Gray']];
  const hex = c => (COLORS.find(k => k[0] === c) || [])[1];

  // ---------- dates (always local; a day is the string YYYY-MM-DD)
  const p2 = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addD = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(new Date());
  const fmt = (d, o) => new Intl.DateTimeFormat(undefined, o).format(d);
  const hour = h => Store.kv('h24') ? p2(h) + ':00' : (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
  const clock = (h, m) => Store.kv('h24') ? p2(h) + ':' + p2(m) : m ? `${h % 12 || 12}:${p2(m)} ${h < 12 ? 'AM' : 'PM'}` : hour(h);
  const dur = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + p2(m) : m) + ':' + p2(s % 60); };
  const when = t => { const d = iso(new Date(t)); return d === today() ? fmt(t, { hour: 'numeric', minute: '2-digit' }) : d === addD(today(), -1) ? 'Yesterday' : fmt(t, { month: 'short', day: 'numeric', year: 'numeric' }); };

  // ---------- state
  const ui = { route: 'home', day: today(), month: today().slice(0, 7), note: '', folder: '', q: '', open: '', early: false };
  const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
  let lastDate = today(), stale = false;

  // ---------- toast with undo
  let tt = 0;
  function toast(text, undo) {
    const t = $('#toast'); t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`; t.classList.add('on');
    if (undo) $('button', t).onclick = () => { t.classList.remove('on'); undo(); };
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), undo ? 6000 : Math.max(3800, text.length * 70));
  }
  function remove(id, label) { const o = { ...Store.get(id) }; drop(id); Store.del(id); toast(label, () => { Store.put(o); render(); }); }

  // ---------- autosave for every field: saved shortly after typing, and at once on leaving
  const pending = new Map();
  const later = (el, f) => { clearTimeout(pending.get(el)?.t); pending.set(el, { f, t: setTimeout(() => flush(el), 450) }); };
  const flush = el => { const p = pending.get(el); if (p) { pending.delete(el); clearTimeout(p.t); p.f(); } };
  const flushAll = () => [...pending.keys()].forEach(flush);
  const drop = id => { for (const [el, p] of pending) if (el.dataset?.id === id) { clearTimeout(p.t); pending.delete(el); } };
  addEventListener('pagehide', () => Store.whileClosing(flushAll));
  document.addEventListener('visibilitychange', () => { if (document.hidden) Store.whileClosing(flushAll); });
  const grow = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };

  // ---------- planner
  const evs = d => Store.all('ev').filter(e => e.d === d).sort((a, b) => a.h - b.h || a.mi - b.mi || (a.id < b.id ? -1 : 1));
  const dayRec = d => Store.get('day:' + d) || {};
  function planList(d, limit) {
    const now = new Date(), isT = d === today(), cur = now.getHours();
    const l = evs(d); let from = 0;
    if (limit && isT) from = Math.max(0, Math.min(l.findIndex(e => e.h >= cur) < 0 ? l.length : l.findIndex(e => e.h >= cur), l.length - limit));
    return l.slice(from, limit ? from + limit : undefined).map(e => `<li class="${isT && e.h < cur ? 'past' : isT && e.h === cur ? 'now' : ''}"><span class="at">${clock(e.h, e.mi)}</span><span>${esc(e.x)}</span></li>`).join('');
  }
  const itemHtml = e => `<div class="it"><textarea rows="1" data-k="ev" data-id="${e.id || ''}" data-h="${e.h}" aria-label="Plan at ${hour(e.h)}" enterkeyhint="done">${esc(e.x || '')}</textarea><select data-k="mi" aria-label="Minutes">${Array.from({ length: 12 }, (_, i) => `<option value="${i * 5}" ${i * 5 === (e.mi || 0) ? 'selected' : ''}>:${p2(i * 5)}</option>`).join('')}</select><button class="x" data-a="evdel" aria-label="Delete">${ic('x')}</button></div>`;
  const freeHtml = h => `<button class="free" data-a="evnew" aria-label="Add a plan at ${hour(h)}"></button>`;
  function hoursHtml(d) {
    const l = evs(d), early = ui.early || l.some(e => e.h < 6), cur = d === today() ? new Date().getHours() : -1; let o = '';
    if (!early) o += `<button class="txt" data-a="early" style="padding-left:0">Show ${hour(0)} to ${hour(5)}</button>`;
    for (let h = early ? 0 : 6; h < 24; h++) {
      const it = l.filter(e => e.h === h);
      o += `<div class="hr ${h === cur ? 'now' : ''}" data-h="${h}"><span class="at">${hour(h)}</span><div class="items">${it.map(itemHtml).join('') || freeHtml(h)}</div><button class="x" data-a="evadd" aria-label="Add another at ${hour(h)}">${ic('plus')}</button></div>`;
    }
    return o;
  }
  function dayHtml(d) {
    const r = dayRec(d), D = dt(d), n = Math.round((dt(d) - dt(today())) / 864e5);
    return `<div class="hero">${Scene.svg(d)}<div class="head"><a class="ib onlynarrow" href="#calendar" aria-label="Month">${ic('cal')}</a>${ib('dprev', 'prev', 'Previous day')}<h1>${fmt(D, { weekday: 'short', month: 'short', day: 'numeric' })}</h1>${ib('dnext', 'next', 'Next day')}</div>
      <p style="text-align:center" class="sm">${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? `In ${n} days` : `${-n} days ago`}</p>
      <ul class="plan sum" id="sum">${planList(d)}</ul></div>
      <div class="tags" role="group" aria-label="Day color">${COLORS.map(c => `<button data-a="tag" data-c="${c[0]}" class="${r.c === c[0] ? 'on' : ''}" aria-label="${c[2]}" aria-pressed="${r.c === c[0]}"><i style="background:${c[1]}"></i></button>`).join('')}</div>
      <textarea class="memo" rows="1" data-k="memo" data-d="${d}" placeholder="How was the day? Write a memo" aria-label="Day memo">${esc(r.memo || '')}</textarea>
      <div class="hours" id="hours">${hoursHtml(d)}</div>`;
  }
  function monthHtml() {
    const [y, m] = ui.month.split('-').map(Number), mon = Store.kv('mon') ? 1 : 0, first = new Date(y, m - 1, 1);
    const lead = (first.getDay() - mon + 7) % 7, days = new Date(y, m, 0).getDate(), total = Math.ceil((lead + days) / 7) * 7;
    const by = {}; Store.all('ev').forEach(e => (by[e.d] ||= []).push(e));
    let o = ''; for (let i = 0; i < 7; i++) o += `<div class="wd">${fmt(new Date(2023, 0, 1 + i + mon), { weekday: 'short' })}</div>`;
    for (let i = 0; i < total; i++) {
      const d = iso(new Date(y, m - 1, 1 - lead + i)), r = dayRec(d), l = (by[d] || []).sort((a, b) => a.h - b.h || a.mi - b.mi);
      o += `<a class="cell ${d.slice(0, 7) !== ui.month ? 'out' : ''} ${d === today() ? 'today' : ''} ${d === ui.day ? 'sel' : ''}" href="#day-${d}" aria-label="${fmt(dt(d), { dateStyle: 'long' })}, ${l.length} plans"><b>${+d.slice(8)}</b><u style="${r.c ? 'background:' + hex(r.c) : ''}"></u><s>${'<i></i>'.repeat(Math.min(3, l.length))}</s>${l.slice(0, 3).map(e => `<span>${esc(e.x)}</span>`).join('')}</a>`;
    }
    return `<div class="head">${ib('mprev', 'prev', 'Previous month')}<h1>${fmt(first, { month: 'long', year: 'numeric' })}</h1>${ib('mnext', 'next', 'Next month')}</div><div class="grid" id="grid">${o}</div><button class="txt" data-a="mtoday">Go to today</button>`;
  }
  function refreshPlan() {
    const s = $('#sum'); if (s) s.innerHTML = planList(ui.day);
    const m = $('.month'); if (m) m.innerHTML = monthHtml();
  }

  // ---------- to-dos
  const todos = () => Store.all('todo').sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || a.o - b.o);
  const todoHtml = () => todos().map(t => `<div class="todo ${t.done ? 'done' : ''}" data-id="${t.id}"><button class="box" data-a="tick" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.x)}"><i>${t.done ? ic('check') : ''}</i></button><textarea rows="1" data-k="todo" data-id="${t.id}" enterkeyhint="done" aria-label="To-do">${esc(t.x)}</textarea><button class="x" data-a="tododel" aria-label="Delete to-do">${ic('x')}</button></div>`).join('');
  function homeHtml() {
    const plan = planList(today(), 6);
    return `<div class="pane"><div class="hero home">${Scene.svg(today())}${PREVIEW ? `<div class="strip" style="margin:-20px 0 14px;border-radius:10px;padding:0 14px"><span>${Store.kv('samples') ? 'Preview with made-up entries' : 'Preview. Entries stay in this browser'}</span>${Store.kv('samples') ? '<button class="txt" data-a="clearsample">Clear them</button>' : ''}</div>` : ''}<h1 id="hd">${fmt(new Date(), { weekday: 'long' })},<br>${fmt(new Date(), { month: 'long', day: 'numeric' })}</h1><time id="clk"></time></div>
      <div class="cols"><section><div class="sec"><h2>Today's plan</h2><a class="txt" style="text-decoration:none;display:grid;place-items:center" href="#day-${today()}">${plan ? 'Open' : 'Plan it'}</a></div>${plan ? `<ul class="plan">${plan}</ul>` : '<p class="dim">Nothing planned yet.</p>'}</section>
      <section><div class="sec"><h2>To-do</h2>${todos().some(t => t.done) ? '<button class="txt" data-a="cleardone">Clear done</button>' : ''}</div><div id="todos">${todoHtml()}</div><div class="todo"><span class="box dim">${ic('plus')}</span><input id="newtodo" placeholder="Add a to-do" enterkeyhint="done" aria-label="Add a to-do" autocomplete="off"></div></section></div></div>`;
  }
  const tickClock = () => {
    const c = $('#clk'); if (c) c.textContent = fmt(new Date(), { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: !Store.kv('h24') });
    if (today() !== lastDate) { const was = lastDate; lastDate = today(); if (ui.day === was && ui.route !== 'day') ui.day = lastDate; safeRender(); }
  };
  setInterval(tickClock, 1000);

  // ---------- notes
  const cache = new Map();
  function lines(n) {
    const c = cache.get(n.id); if (c?.html === n.html) return c;
    const text = new DOMParser().parseFromString(n.html.replace(/<br>|<\/(div|p|li|h\d|tr|blockquote|pre)>/g, '$&\n').replace(/<\/td>/g, '$& '), 'text/html').body.textContent;
    const l = text.split('\n').map(s => s.trim()).filter(Boolean), v = { html: n.html, title: l[0] || (/<img/.test(n.html) ? 'Photo' : 'New Note'), rest: l[1] || (/<img/.test(n.html) ? 'Photo' : 'No additional text'), text };
    cache.set(n.id, v); return v;
  }
  const blank = n => !lines(n).text.trim() && !/<img|<table/.test(n.html);
  const folds = () => Store.all('fold').sort((a, b) => a.name.localeCompare(b.name));
  function noteRows() {
    const q = ui.q.trim().toLowerCase();
    let l = Store.all('note').filter(n => ui.folder === 'trash' ? n.trash : !n.trash && (!ui.folder || n.folder === ui.folder));
    if (q) l = l.filter(n => lines(n).text.toLowerCase().includes(q));
    l.sort((a, b) => b.ed - a.ed);
    if (!l.length) return `<div class="empty"><h2>${q ? 'No matches' : ui.folder === 'trash' ? 'Nothing deleted' : 'No notes yet'}</h2><p>${q ? 'Try another word.' : ui.folder === 'trash' ? 'Deleted notes stay here for 30 days.' : 'Tap + to write one, or bring in your iPhone notes from the More tab.'}</p></div>`;
    const t = today(), g = n => { if (n.pin && ui.folder !== 'trash') return 'Pinned'; const d = iso(new Date(n.ed)); return d >= t ? 'Today' : d === addD(t, -1) ? 'Yesterday' : d >= addD(t, -7) ? 'Previous 7 days' : d >= addD(t, -30) ? 'Previous 30 days' : fmt(n.ed, d.slice(0, 4) === t.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' }); };
    const groups = new Map(); l.forEach(n => { const k = g(n); groups.has(k) ? groups.get(k).push(n) : groups.set(k, [n]); });
    const order = [...groups.keys()].sort((a, b) => (b === 'Pinned') - (a === 'Pinned'));
    return order.map(k => `<h3 class="grp">${k}</h3>` + groups.get(k).map(n => { const c = lines(n), f = !ui.folder && n.folder && Store.get(n.folder); return `<a class="row" href="#note-${n.id}"><b>${esc(c.title)}</b><p>${when(n.ed)}&ensp;${n.conflict ? 'Second version. ' : ''}${esc(c.rest.slice(0, 120))}${f ? `&ensp;· ${esc(f.name)}` : ''}</p></a>`; }).join('')).join('');
  }
  const chip = (id, name) => `<button data-a="folder" data-f="${id}" class="${ui.folder === id ? 'on' : ''}">${esc(name)}</button>`;
  function notesHtml() {
    const cur = ui.folder && ui.folder !== 'trash' && Store.get(ui.folder);
    return `<div class="head"><h1>Notes</h1>${cur ? ib('foldren', 'more', 'Folder options') : ''}${ib('newnote', 'plus', 'New note')}</div><label class="search">${ic('search')}<input type="search" id="q" placeholder="Search" aria-label="Search notes" value="${esc(ui.q)}"></label><div class="chips">${chip('', 'All')}${folds().map(f => chip(f.id, f.name)).join('')}<button data-a="newfold">+ Folder</button>${chip('trash', 'Recently deleted')}</div><div id="fedit"></div><div id="rows">${noteRows()}</div>`;
  }
  function editorHtml(n) {
    if (!n) return '<div class="empty" style="padding:40px"><h2>Pick a note</h2><p>Or start a new one with the + button.</p></div>';
    if (n.trash) return `<div class="head"><a class="ib onlynarrow" href="#notes" aria-label="Back to notes">${ic('prev')}</a><span class="sp"></span><button class="txt" data-a="recover">Recover</button><button class="txt" data-a="purge">Delete now</button></div><div class="ed">${cleanHtml(n.html)}</div>`;
    const b = (c, inner, label) => `<button data-a="fmt" data-c="${c}" aria-label="${label}" title="${label}">${inner}</button>`;
    return `<div class="head"><a class="ib onlynarrow" href="#notes" aria-label="Back to notes">${ic('prev')}</a><span class="sp"></span><select id="nfold" aria-label="Folder"><option value="">No folder</option>${folds().map(f => `<option value="${f.id}" ${f.id === n.folder ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>${ib('pin', 'pin', n.pin ? 'Unpin' : 'Pin', n.pin ? 'style="color:var(--hot)"' : '')}${ib('sharenote', 'share', 'Share or copy')}${ib('trashnote', 'trash', 'Delete note')}</div>
      <div class="ed" id="ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note" data-id="${n.id}">${cleanHtml(n.html) || '<div><br></div>'}</div>
      <div class="bar" role="toolbar" aria-label="Formatting">${b('ck', ic('tick'), 'Checklist')}${b('formatBlock:h2', '<b style="font:600 18px var(--serif)">Head</b>', 'Heading')}${b('formatBlock:div', '<span>Body</span>', 'Body text')}${b('bold', '<b>B</b>', 'Bold')}${b('italic', '<i style="font-family:var(--serif)">I</i>', 'Italic')}${b('underline', '<u>U</u>', 'Underline')}${b('strikeThrough', '<s>S</s>', 'Strikethrough')}${b('insertUnorderedList', ic('list'), 'Bullets')}${b('insertOrderedList', ic('num'), 'Numbers')}${b('table', ic('table'), 'Table')}${b('img', ic('img'), 'Photo')}${b('undo', ic('undo'), 'Undo')}${b('redo', ic('redo'), 'Redo')}</div>`;
  }
  let base = '', raw = ''; // note as shown in the editor, and as stored when it was opened or last saved
  const urls = new Map();
  async function hydrate(root) {
    for (const im of $$('img[data-b]', root)) {
      if (im.src) continue; const k = im.dataset.b;
      try { if (!urls.has(k)) { const b = await Sync.media(k); if (b) urls.set(k, URL.createObjectURL(b)); } if (urls.has(k)) im.src = urls.get(k); else im.alt = 'Photo not on this device yet'; } catch { im.alt = 'Photo could not be loaded'; }
    }
  }
  function saveNote() {
    const ed = $('#ed'); if (!ed) return;
    const id = ed.dataset.id, html = cleanHtml(ed.innerHTML), r = Store.get(id);
    if (!r) return;
    if (html === base) return;
    // Another device changed this note while it was open here: keep that version beside this one.
    if (r.html !== raw && r.html !== html) Store.put({ ...r, id: id + '-c' + r.m.toString(36), conflict: 1, src: undefined });
    Store.put({ id, html, ed: Date.now() }); base = raw = html;
    const rows = $('#rows'); if (rows) rows.innerHTML = noteRows();
  }
  function mountEditor() {
    const ed = $('#ed'); if (!ed) return;
    try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch {}
    base = cleanHtml(ed.innerHTML); raw = Store.get(ed.dataset.id).html; hydrate(ed);
  }
  function leaveNote() {
    const id = $('#ed')?.dataset.id; if (!id) return;
    flushAll(); saveNote();
    const n = Store.get(id); if (n && blank(n)) Store.del(id);
  }
  function newNote() { const now = Date.now(), n = Store.put({ id: 'n-' + Store.uid(), t: 'note', html: '', folder: ui.folder === 'trash' ? '' : ui.folder, cr: now, ed: now }); go('note-' + n.id); setTimeout(() => $('#ed')?.focus(), 30); }
  const selLi = () => { const n = getSelection().anchorNode; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest?.('#ed li'); };
  function format(c) {
    const ed = $('#ed'); ed.focus();
    const ex = (k, v) => document.execCommand(k, false, v);
    if (c === 'ck') {
      let li = selLi(), ul = li?.closest('ul');
      if (ul?.classList.contains('ck')) ex('insertUnorderedList');
      else { if (!ul) { ex('insertUnorderedList'); ul = selLi()?.closest('ul'); } ul?.classList.add('ck'); }
    } else if (c === 'insertUnorderedList' && selLi()?.closest('ul.ck')) selLi().closest('ul').classList.remove('ck');
    else if (c === 'table') ex('insertHTML', '<table><tbody>' + '<tr><td><br></td><td><br></td></tr>'.repeat(2) + '</tbody></table><div><br></div>');
    else if (c === 'img') return choose('image/*', true, async fs => { for (const f of fs) await addImage(f); });
    else if (c.startsWith('formatBlock:')) ex('formatBlock', '<' + c.split(':')[1] + '>');
    else ex(c);
    later(ed, saveNote);
  }
  async function addImage(file) {
    const ed = $('#ed'); if (!ed) return;
    try {
      const src = URL.createObjectURL(file), im = new Image(); im.src = src; await im.decode();
      const k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(src);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)), name = 'p-' + Store.uid() + '.jpg';
      await Sync.addMedia(name, b);
      if (!ed.isConnected) return;
      const s = getSelection(); if (!s.rangeCount || !ed.contains(s.anchorNode)) { const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
      const r = s.getRangeAt(0), img = document.createElement('img'), nl = document.createElement('div'); img.dataset.b = name; nl.innerHTML = '<br>';
      let at = r.startContainer; while (at !== ed && at.parentNode !== ed) at = at.parentNode;
      if (at === ed) ed.append(img, nl); else at.after(img, nl);
      r.setStart(nl, 0); r.collapse(true); hydrate(ed); later(ed, saveNote);
    } catch (e) { console.error(e); toast('That photo could not be added.'); }
  }
  function purgeNote(n) {
    Store.del(n.id);
    const others = Store.all('note').map(x => x.html).join('');
    for (const m of n.html.matchAll(/data-b="([\w.-]+)"/g)) if (!others.includes(m[1])) Sync.dropMedia(m[1]);
  }

  // ---------- voice memos
  const audio = new Audio(); let aid = '', aurl = '';
  const vlist = () => Store.all('voice').filter(v => !v.trash).sort((a, b) => b.cr - a.cr);
  const bars = v => { const p = v.peaks?.length ? v.peaks : Array(60).fill(.05), at = aid === v.id ? audio.currentTime / (v.dur || 1) : 0; return p.map((x, i) => `<i class="${i / p.length < at ? 'p' : ''}" style="height:${Math.max(5, x * 100)}%"></i>`).join(''); };
  const vmHtml = v => ui.open !== v.id ? `<div class="vm" data-id="${v.id}"><button data-a="vopen"><span><b>${esc(v.name)}</b><span class="dim sm">${when(v.cr)}</span></span><span class="dim">${dur(v.dur)}</span></button></div>` :
    `<div class="vm" data-id="${v.id}"><div class="open"><input type="text" data-k="vname" data-id="${v.id}" value="${esc(v.name)}" aria-label="Name" enterkeyhint="done"><div class="wave" id="wave">${bars(v)}</div><div class="tm"><span id="vt">${dur(aid === v.id ? audio.currentTime : 0)}</span><span>${dur(v.dur)}</span></div><div class="ctl"><button data-a="vrate" aria-label="Speed" id="vr">${audio.playbackRate}×</button>${`<button data-a="vback" aria-label="Back 15 seconds">${ic('b15')}</button><button class="play" data-a="vplay" id="vp" aria-label="Play or pause">${ic(aid === v.id && !audio.paused ? 'pause' : 'play')}</button><button data-a="vfwd" aria-label="Forward 15 seconds">${ic('f15')}</button>`}<button data-a="vshare" aria-label="Share or save">${ic('share')}</button><button data-a="vdel" aria-label="Delete">${ic('trash')}</button></div></div></div>`;
  const voiceHtml = () => `<div class="voice"><div class="pane"><div class="head"><h1>Voice memos</h1><button class="txt" data-a="vimport">Import</button></div><div id="vms">${vmsHtml()}</div></div><div class="rec ${Voice.active() ? 'live' : ''}" id="rec">${recHtml()}</div></div>`;
  const vmsHtml = () => vlist().map(vmHtml).join('') || '<div class="empty"><h2>No recordings yet</h2><p>Tap the red button to record. To bring in old ones from Voice Memos, save them to Files, then tap Import.</p></div>';
  const recHtml = () => Voice.active() ? `<div class="lw" id="lw"></div><div class="t" id="rt">0:00</div><div class="rw"><button class="txt" data-a="rpause" style="color:var(--ink)" id="rp">${Voice.paused() ? 'Resume' : 'Pause'}</button><button class="big" data-a="record" aria-label="Stop and save"><i></i></button><span></span></div><p class="dim sm">Keep the app open and the screen on while recording.</p>` : '<button class="big" data-a="record" aria-label="Record"><i></i></button>';
  const drawRec = () => { const r = $('#rec'); if (r) { r.className = 'rec' + (Voice.active() ? ' live' : ''); r.innerHTML = recHtml(); } };
  const drawVms = () => { const r = $('#vms'); if (r) r.innerHTML = vmsHtml(); };
  async function record() {
    if (Voice.active()) return Voice.stop();
    if (!PREVIEW && Store.mode() !== 'full' && !Sync.connected()) return toast('This device cannot keep recordings right now. Open More to see why.');
    if (PREVIEW) return toast('Recording works in the real app. This preview page is not allowed to use the microphone.');
    audio.pause();
    try {
      await Voice.start({
        tick: (s, pk) => { const t = $('#rt'), l = $('#lw'); if (t) t.textContent = dur(Math.floor(s)); if (l) l.innerHTML = pk.slice(-Math.floor(l.clientWidth / 5)).map(x => `<i style="height:${Math.max(5, x * 100)}%"></i>`).join(''); },
        state: () => { const b = $('#rp'); if (b) b.textContent = Voice.paused() ? 'Resume' : 'Pause'; },
        warn: toast, done: (rec, why) => { if (rec) ui.open = rec.id; drawRec(); drawVms(); if (why) toast(why); }
      }); drawRec();
    } catch (e) { toast(e.name === 'NotAllowedError' ? 'Microphone access is off for this app. Allow it in your browser settings, then try again.' : e.message || 'Could not start recording.'); }
  }
  async function load(v) {
    if (aid === v.id) return true;
    audio.pause(); const b = await Sync.media(v.blob).catch(() => null);
    if (!b) { toast(PREVIEW ? 'This made-up memo has no sound.' : 'The sound is not on this device yet. Connect to the internet and try again.'); return false; }
    URL.revokeObjectURL(aurl); aurl = URL.createObjectURL(b); const rate = audio.playbackRate; audio.src = aurl; audio.playbackRate = rate; aid = v.id; return true;
  }
  const paint = () => { const v = Store.get(ui.open), w = $('#wave'); if (!v || !w || aid !== v.id) return; const n = w.children.length, k = audio.currentTime / (v.dur || 1) * n; [...w.children].forEach((b, i) => b.classList.toggle('p', i < k)); $('#vt').textContent = dur(audio.currentTime); };
  audio.addEventListener('timeupdate', paint);
  for (const e of ['play', 'pause', 'ended']) audio.addEventListener(e, () => { const b = $('#vp'); if (b && ui.open === aid) b.innerHTML = ic(audio.paused ? 'play' : 'pause'); });
  async function seek(v, t) { if (await load(v)) { audio.currentTime = Math.max(0, Math.min(v.dur || 0, t)); paint(); } }
  function purgeVoice(v) { Store.del(v.id); Sync.dropMedia(v.blob); }

  // ---------- more
  function syncText() {
    const s = Sync.status(), t = Store.kv('lastSync');
    if (!Sync.connected()) return s.msg || 'Not connected. Everything is saved on this device only.';
    return { busy: s.msg || 'Syncing…', ok: 'Up to date' + (t ? `, ${fmt(t, { hour: 'numeric', minute: '2-digit' })}` : ''), offline: 'Offline. Changes will go up when you are back online.', signin: s.msg, error: 'Sync problem: ' + s.msg + ' It will try again.' }[s.state] || 'Connected';
  }
  const storageHtml = () => Store.mode() === 'full' ? '' : `<section><h2>Storage problem</h2><p>${Store.mode() === 'text'
    ? 'This device keeps your text, but photos and recordings are lost when the app closes unless they have synced. Close the app fully and open it again.'
    : 'This device is blocking the app from saving anything. On iPhone, open Settings, Apps, Safari, Advanced, and turn off <b>Block All Cookies</b>. Private tabs block it too. Then close the app fully and open it again.'}</p><p class="sm">Details: ${esc(Store.why() || 'small storage is blocked')}</p></section>`;
  const moreHtml = () => `<div class="pane more"><div class="head"><h1>More</h1></div>
    ${storageHtml()}
    <section><h2>OneDrive</h2><p id="sy">${esc(PREVIEW ? 'The preview page cannot reach OneDrive. The real app connects here.' : syncText())}</p>${PREVIEW ? '' : `${Sync.clientId() ? '' : `<p>One-time setup: paste the app ID from your Microsoft app registration.</p><input class="fld" id="cid" placeholder="Application (client) ID" aria-label="Application ID" autocomplete="off">`}<div class="acts">${Sync.connected() && Sync.status().state !== 'signin' ? '<button class="btn hot" data-a="sync">Sync now</button><button class="btn" data-a="disc">Disconnect</button>' : `<button class="btn hot" data-a="conn">${Sync.connected() ? 'Reconnect' : 'Connect OneDrive'}</button>`}</div>`}</section>
    <section><h2>Bring in iPhone notes</h2><p>Pick the file your Shortcut made, or any .txt, .md or .html notes. Running it again only adds what is new or changed, and never overwrites a note you edited here.</p>${Store.kv('lastImport') ? `<p>Last import: ${esc(Store.kv('lastImport'))}</p>` : ''}<div class="acts"><button class="btn hot" data-a="nimport">Choose files</button></div>
      <details><summary>Set up the one-tap Shortcut on your iPhone</summary><ol><li>Open <b>Shortcuts</b>, tap <b>+</b>, and add <b>Find Notes</b> with no filter, so it finds all of them.</li><li>Add <b>Repeat with Each</b>.</li><li>Inside the repeat, add <b>Text</b> with the lines below. Replace each [ ], brackets included, by tapping <b>Repeat Item</b> and choosing that detail. Do not use Current Date. For [Note], use Repeat Item itself.<pre>@@@NOTE@@@
Title: [Name]
Created: [Creation Date]
Modified: [Last Modified Date]
Folder: [Folder]
@@@BODY@@@
[Note]</pre></li><li>After the repeat, add <b>Combine Text</b> on Repeat Results, separated by New Lines.</li><li>Add <b>Save File</b>, turn off "Ask Where to Save", name it <b>iphone-notes.txt</b>, and turn on "Overwrite If File Exists". If the OneDrive folder Apps, The Life App, import can be chosen there, new notes come in by themselves at the next sync. Otherwise save it to Files and use the button above.</li></ol><p>This carries the text of notes, including shared ones that show up in your Notes app. Photos, drawings and locked notes do not come through this way.</p></details></section>
    <section><h2>Settings</h2><label class="set">Clock<select data-s="h24"><option value="">12-hour</option><option value="1" ${Store.kv('h24') ? 'selected' : ''}>24-hour</option></select></label><label class="set">Week starts on<select data-s="mon"><option value="">Sunday</option><option value="1" ${Store.kv('mon') ? 'selected' : ''}>Monday</option></select></label></section>
    <section><h2>Backup</h2><p>A single file with your plans, to-dos and notes text. Recordings and photos are not in it.</p><div class="acts"><button class="btn" data-a="backup">${PREVIEW ? 'Copy backup' : 'Save backup'}</button><button class="btn" data-a="restore">Restore</button></div></section>
    ${PREVIEW ? '' : '<section><h2>Put it on your iPhone</h2><p>In Safari, tap Share, then <b>Add to Home Screen</b>. Open it from that icon, and connect OneDrive there.</p></section>'}</div>`;
  function choose(accept, multi, f) { const p = $('#pick'); p.accept = accept; p.multiple = multi; p.value = ''; p.onchange = () => f([...p.files]); p.click(); }
  const report = r => {
    const what = r.added || r.updated || r.kept || r.dated ? [`${r.added} new`, `${r.updated} updated`, r.dated && `${r.dated} dates fixed`, r.kept && `${r.kept} kept as a second version`].filter(Boolean).join(', ') + '.' : r.same ? 'Nothing new to bring in.' : 'No notes found in that file.';
    const why = !r.badDate || !(r.added || r.same || r.updated) ? '' : r.badDate === 'now' ? ' The dates are all the time the Shortcut ran, so Created is using the wrong date. See the last import on the More tab.' : r.badDate === 'none' ? ' Some notes had no date.' : ` Could not read this date: "${r.badDate.slice(0, 60)}".`;
    Store.set('lastImport', what + why); toast(what + why);
  };

  // ---------- render and route
  function route() {
    leaveNote(); flushAll();
    const h = decodeURIComponent(location.hash.slice(1)) || 'home'; let m;
    if ((m = h.match(/^day-(\d{4}-\d\d-\d\d)$/)) && !isNaN(dt(m[1]))) { ui.route = 'day'; ui.day = m[1]; ui.month = m[1].slice(0, 7); }
    else if ((m = h.match(/^note-([\w-]+)$/))) { ui.route = Store.get(m[1]) ? 'note' : 'notes'; ui.note = m[1]; }
    else ui.route = ['calendar', 'notes', 'voice', 'more'].includes(h) ? h : 'home';
    if (ui.route !== 'voice') audio.pause();
    render(true);
  }
  function render(fresh) {
    stale = false; const keep = fresh ? {} : Object.fromEntries($$('.pane,.ed', main).map((e, i) => [i, e.scrollTop]));
    const tab = { day: 'calendar', note: 'notes' }[ui.route] || ui.route;
    $('#nav').innerHTML = [['home', 'home', 'Today'], ['calendar', 'cal', 'Calendar'], ['notes', 'note', 'Notes'], ['voice', 'mic', 'Voice'], ['more', 'more', 'More']].map(t => `<a href="#${t[0]}" class="${t[0] === tab ? 'on' : ''}" ${t[0] === tab ? 'aria-current="page"' : ''}>${ic(t[1])}${t[2]}</a>`).join('');
    main.className = { day: 'cal detail', calendar: 'cal', note: 'notes detail', notes: 'notes' }[ui.route] || '';
    main.innerHTML = ui.route === 'home' ? homeHtml() : ui.route === 'voice' ? voiceHtml() : ui.route === 'more' ? moreHtml()
      : tab === 'calendar' ? `<div class="split"><section class="a pane month">${monthHtml()}</section><section class="b pane day">${dayHtml(ui.day)}</section></div>`
        : `<div class="split"><section class="a pane list">${notesHtml()}</section><section class="b note">${editorHtml(ui.route === 'note' ? Store.get(ui.note) : null)}</section></div>`;
    $$('.pane,.ed', main).forEach((e, i) => { if (keep[i]) e.scrollTop = keep[i]; });
    $$('textarea', main).forEach(grow); mountEditor(); hydrate(main); tickClock();
    if (fresh && ui.route === 'day' && ui.day === today()) { const n = $('.hr.now'), p = $('.day'); if (n && p.clientHeight && innerWidth < 860) p.scrollTop = Math.max(0, n.offsetTop - p.clientHeight * .6); }
  }
  // Used for changes that arrive from another device: never redraws under someone who is typing.
  function safeRender() {
    const a = document.activeElement;
    if (pending.size || (a && main.contains(a) && a.matches('input,textarea,select,[contenteditable]')) || Voice.active()) { stale = true; return; }
    render();
  }

  // ---------- events
  const act = {
    dprev: () => go('day-' + addD(ui.day, -1)), dnext: () => go('day-' + addD(ui.day, 1)),
    mprev: () => shiftMonth(-1), mnext: () => shiftMonth(1), mtoday: () => { ui.month = today().slice(0, 7); if (innerWidth >= 860) go('day-' + today()); else render(); },
    early: () => { ui.early = true; $('#hours').innerHTML = hoursHtml(ui.day); $$('#hours textarea').forEach(grow); },
    evnew: b => { const box = b.parentElement, h = +b.closest('.hr').dataset.h; box.innerHTML = itemHtml({ h }); const t = $('textarea', box); t.focus(); grow(t); },
    evadd: b => { const box = $('.items', b.closest('.hr')), f = $('.free', box); if (f) return act.evnew(f); const empty = $$('textarea', box).find(t => !t.value.trim()); if (empty) return empty.focus(); box.insertAdjacentHTML('beforeend', itemHtml({ h: +b.closest('.hr').dataset.h })); $('.it:last-child textarea', box).focus(); },
    evdel: b => { const it = b.closest('.it'), box = it.parentElement, t = $('textarea', it), id = t.dataset.id; clearTimeout(pending.get(t)?.t); pending.delete(t); if (id) remove(id, 'Plan deleted'); it.remove(); if (!box.children.length) box.innerHTML = freeHtml(+box.closest('.hr').dataset.h); refreshPlan(); },
    tag: b => { const c = dayRec(ui.day).c === b.dataset.c ? '' : b.dataset.c; Store.put({ id: 'day:' + ui.day, t: 'day', c }); $$('.tags button').forEach(x => { const on = x.dataset.c === c; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); refreshPlan(); },
    tick: b => { flushAll(); const id = b.closest('.todo').dataset.id, t = Store.get(id); Store.put({ id, done: t.done ? 0 : Date.now() }); render(); },
    tododel: b => { remove(b.closest('.todo').dataset.id, 'To-do deleted'); render(); },
    cleardone: () => { const l = todos().filter(t => t.done).map(t => ({ ...t })); l.forEach(t => Store.del(t.id)); render(); toast(`${l.length} cleared`, () => { l.forEach(t => Store.put(t)); render(); }); },
    clearsample: () => { ['ev', 'day', 'todo', 'note', 'fold', 'voice'].forEach(t => Store.all(t).filter(r => r.sample).forEach(r => Store.del(r.id))); Store.set('samples', 0); render(); },
    newnote: newNote, folder: b => { ui.folder = b.dataset.f; const s = $('.chips').scrollLeft; $('.list').innerHTML = notesHtml(); $('.chips').scrollLeft = s; },
    newfold: () => foldForm(), foldren: () => foldForm(Store.get(ui.folder)),
    foldok: b => { const v = $('#fname').value.trim(); if (!v) return $('#fname').focus(); const r = Store.put({ id: b.dataset.id || 'f-' + Store.uid(), t: 'fold', name: v }); ui.folder = r.id; render(); },
    folddel: b => { const f = { ...Store.get(b.dataset.id) }, inside = Store.all('note').filter(n => n.folder === f.id).map(n => n.id); inside.forEach(id => Store.put({ id, folder: '' })); Store.del(f.id); ui.folder = ''; render(); toast('Folder deleted, its notes are kept', () => { Store.put(f); inside.forEach(id => Store.put({ id, folder: f.id })); render(); }); },
    fmt: b => format(b.dataset.c),
    pin: () => { flushAll(); const n = Store.get(ui.note); Store.put({ id: n.id, pin: n.pin ? 0 : 1 }); render(); },
    trashnote: () => { flushAll(); saveNote(); const id = ui.note, n = Store.get(id); if (blank(n)) { go('notes'); return; } Store.put({ id, trash: Date.now() }); $('#ed').removeAttribute('id'); go('notes'); toast('Moved to Recently deleted', () => { Store.put({ id, trash: 0 }); render(); }); },
    recover: () => { Store.put({ id: ui.note, trash: 0 }); render(); }, purge: () => { purgeNote(Store.get(ui.note)); go('notes'); },
    sharenote: () => { flushAll(); const c = lines(Store.get(ui.note)); share({ title: c.title, text: c.text.trim() }); },
    record, rpause: () => Voice.paused() ? Voice.resume() : Voice.pause(),
    vopen: b => { flushAll(); const id = b.closest('.vm').dataset.id; if (aid !== id) audio.pause(); ui.open = id; drawVms(); },
    vplay: async () => { const v = Store.get(ui.open); if (await load(v)) audio.paused ? audio.play().catch(() => toast('This device cannot play that recording.')) : audio.pause(); },
    vback: () => { const v = Store.get(ui.open); seek(v, (aid === v.id ? audio.currentTime : 0) - 15); }, vfwd: () => { const v = Store.get(ui.open); seek(v, (aid === v.id ? audio.currentTime : 0) + 15); },
    vrate: () => { const r = [1, 1.25, 1.5, 2, .75], k = r[(r.indexOf(audio.playbackRate) + 1) % r.length]; audio.defaultPlaybackRate = audio.playbackRate = k; $('#vr').textContent = k + '×'; },
    vdel: () => { flushAll(); const v = Store.get(ui.open); audio.pause(); Store.put({ id: v.id, trash: Date.now() }); ui.open = ''; drawVms(); toast('Recording deleted', () => { Store.put({ id: v.id, trash: 0 }); drawVms(); }); },
    vshare: async () => { const v = Store.get(ui.open), b = await Sync.media(v.blob).catch(() => null); if (!b) return toast('The sound is not on this device yet.'); const name = v.name.replace(/[\\/:*?"<>|]/g, ' ') + '.' + v.blob.split('.').pop(), f = new File([b], name, { type: b.type }); if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) navigator.share({ files: [f] }).catch(() => {}); else save(b, name); },
    vimport: () => choose('audio/*,.m4a,.mp3,.wav,.aac,.qta', true, async fs => {
      flushAll(); const n = { new: 0, back: 0, had: 0 }; let last = null, bad = '', full = false;
      for (const [i, f] of fs.entries()) {
        toast(`Bringing in ${i + 1} of ${fs.length}. Keep the app open.`);
        try { last = await Voice.importFile(f); n[last.how]++; } catch (e) { console.warn(e); if (e?.name === 'QuotaExceededError') { full = true; break; } bad ||= e.message; }
        if (i % 5 === 4) drawVms();
      }
      // The list is in recording order, so an old recording can land far down: open it and bring it into view.
      if (last) { if (aid !== last.rec.id) audio.pause(); ui.open = last.rec.id; }
      drawVms(); if (last) $(`.vm[data-id="${last.rec.id}"]`)?.scrollIntoView({ block: 'center' });
      const one = fs.length === 1 && last && `“${last.rec.name}” (${when(last.rec.cr)})`;
      toast(one ? { new: `${one} was added.`, back: `${one} was deleted here before, so it was put back.`, had: `${one} is already here. It is open in the list now.` }[last.how] :
        [`${n.new} added.`, n.back && `${n.back} deleted earlier and now put back.`, n.had && `${n.had} already here.`, full && 'This device ran out of space for the app, so the rest were not added.', bad].filter(Boolean).join(' '));
    }),
    conn: () => { const c = $('#cid'); if (c) { if (!/^[0-9a-f-]{36}$/i.test(c.value.trim())) return toast('That does not look like an app ID. It has 36 letters, digits and dashes.'); Sync.setClient(c.value); } Sync.connect(); },
    disc: () => { Sync.disconnect(); render(); }, sync: () => Sync.now(),
    nimport: () => choose('.txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html', true, async fs => { const all = []; for (const f of fs) all.push(...parseNotesFile(f.name, await f.text())); report(importNotes(all)); }),
    backup: async () => { flushAll(); const s = JSON.stringify({ app: 'life', recs: [...Store.recs.values()] }); if (PREVIEW) navigator.clipboard.writeText(s).then(() => toast('Backup copied'), () => toast('Copying was blocked')); else save(new Blob([s], { type: 'application/json' }), `life-backup-${today()}.json`); },
    restore: () => choose('.json,application/json', false, async ([f]) => { try { const j = JSON.parse(await f.text()); if (j.app !== 'life') throw 0; const w = j.recs.filter(r => typeof r.id === 'string' && r.t && r.m > (Store.recs.get(r.id)?.m || 0)); Store.write(w); Store.set('seq', (Store.kv('seq') || 0) + 1); Store.emit({ local: true }); render(); toast(`${w.length} items restored`); } catch { toast('That is not a Life App backup file.'); } })
  };
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  function share(d) { if (navigator.share && !PREVIEW) navigator.share(d).catch(() => {}); else navigator.clipboard?.writeText(d.text).then(() => toast('Note copied'), () => toast('Copying was blocked')); }
  function shiftMonth(n) { const [y, m] = ui.month.split('-').map(Number); ui.month = iso(new Date(y, m - 1 + n, 1)).slice(0, 7); $('.month').innerHTML = monthHtml(); }
  function foldForm(f) { $('#fedit').innerHTML = `<div class="acts" style="margin:8px 0"><input class="search" id="fname" style="margin:0;height:44px;color:var(--ink)" placeholder="Folder name" aria-label="Folder name" value="${esc(f?.name || '')}"><button class="btn hot" data-a="foldok" data-id="${f?.id || ''}">Save</button>${f ? `<button class="btn" data-a="folddel" data-id="${f.id}">Delete folder</button>` : ''}</div>`; $('#fname').focus(); }

  main.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (b) return act[b.dataset.a](b, e);
    const li = e.target.closest('#ed .ck li');
    if (li && e.clientX - li.getBoundingClientRect().left < 34) { li.classList.toggle('on'); later($('#ed'), saveNote); return; }
    const w = e.target.closest('#ed a[href]'); if (w && (e.ctrlKey || e.metaKey || matchMedia('(pointer:coarse)').matches)) { e.preventDefault(); open(w.href, '_blank', 'noopener'); }
  });
  main.addEventListener('pointerdown', e => {
    if (e.target.closest('.bar button')) e.preventDefault(); // keeps the text selection while formatting
    const w = e.target.closest('#wave');
    if (w) { const v = Store.get(ui.open), f = ev => { const r = w.getBoundingClientRect(); seek(v, Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * v.dur); }; f(e); w.setPointerCapture(e.pointerId); w.onpointermove = f; w.onpointerup = w.onpointercancel = () => { w.onpointermove = null; }; }
  });
  function saveField(t) {
    const k = t.dataset.k, v = t.value.trim();
    if (k === 'ev') {
      if (!v) return; const mi = +$('select', t.closest('.it')).value, old = t.dataset.id && Store.get(t.dataset.id);
      if (old && old.x === v && old.mi === mi) return;
      const r = Store.put({ id: t.dataset.id || 'e-' + Store.uid(), t: 'ev', d: ui.day, h: +t.dataset.h, mi, x: v }); t.dataset.id = r.id; refreshPlan();
    } else if (k === 'todo') { if (v && Store.get(t.dataset.id)?.x !== v) Store.put({ id: t.dataset.id, x: v }); }
    else if (k === 'memo') { if ((dayRec(t.dataset.d).memo || '') !== v) Store.put({ id: 'day:' + t.dataset.d, t: 'day', memo: v }); }
    else if (k === 'vname') { if (v && Store.get(t.dataset.id)?.name !== v) Store.put({ id: t.dataset.id, name: v }); }
  }
  main.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { ui.q = t.value; $('#rows').innerHTML = noteRows(); return; }
    if (t.id === 'ed') { if (/insertParagraph/.test(e.inputType)) { const li = selLi(); if (li && !li.textContent.trim()) li.classList.remove('on'); } return later(t, saveNote); }
    if (t.dataset.k === 'mi') { const x = $('textarea', t.closest('.it')); return saveField(x); }
    if (t.dataset.k) { if (t.matches('textarea')) grow(t); later(t, () => saveField(t)); }
  });
  main.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.s) { Store.set(t.dataset.s, t.value ? 1 : 0); render(); }
    if (t.id === 'nfold') { flushAll(); Store.put({ id: ui.note, folder: t.value }); $('#rows').innerHTML = noteRows(); }
  });
  main.addEventListener('keydown', e => {
    if (e.isComposing) return; const t = e.target;
    if (e.key === 'Enter' && t.id === 'newtodo') { const v = t.value.trim(); if (!v) return; const l = todos().filter(x => !x.done); Store.put({ id: 't-' + Store.uid(), t: 'todo', x: v, o: (l.length ? l[l.length - 1].o : 0) + 1, done: 0 }); t.value = ''; $('#todos').innerHTML = todoHtml(); $$('#todos textarea').forEach(grow); }
    else if (e.key === 'Enter' && !e.shiftKey && ['ev', 'todo', 'vname'].includes(t.dataset.k)) { e.preventDefault(); t.blur(); }
    else if (e.key === 'Enter' && t.id === 'fname') $('[data-a=foldok]').click();
    if (t.id === 'ed' && (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); format('ck'); }
  });
  // Hides the tab bar above the keyboard. It returns a moment late, so the page does not shift under a finger that is mid-tap.
  let ty = 0; const typing = on => { clearTimeout(ty); if (on) document.body.classList.add('typing'); else ty = setTimeout(() => document.body.classList.remove('typing'), 300); };
  main.addEventListener('focusin', e => { if (e.target.matches('#ed,textarea,input') && matchMedia('(pointer:coarse)').matches) typing(true); });
  main.addEventListener('focusout', e => {
    const t = e.target; typing(false); if (!t.isConnected) return; flush(t);
    if (t.id === 'newtodo' && t.value.trim()) { const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }); t.dispatchEvent(ev); }
    // Emptied on purpose, so the entry goes away. Waits a moment so a tap on another button still lands.
    if (t.dataset.k === 'ev' && !t.value.trim()) setTimeout(() => { if (!t.isConnected || t.value.trim() || t.closest('.it').contains(document.activeElement)) return; const it = t.closest('.it'), box = it.parentElement; if (t.dataset.id) remove(t.dataset.id, 'Plan deleted'); it.remove(); if (!box.children.length) box.innerHTML = freeHtml(+box.closest('.hr').dataset.h); refreshPlan(); }, 250);
    if (t.dataset.k === 'todo' && !t.value.trim() && Store.get(t.dataset.id)) setTimeout(() => { if (t.isConnected && !t.value.trim()) { remove(t.dataset.id, 'To-do deleted'); safeRender(); } }, 250);
    if (stale) setTimeout(() => { if (stale) safeRender(); }, 400);
  });
  main.addEventListener('paste', e => {
    if (!e.target.closest?.('#ed')) return; e.preventDefault();
    const c = e.clipboardData, im = [...c.files].filter(f => f.type.startsWith('image/')), h = c.getData('text/html');
    if (im.length && !h) return void im.forEach(addImage);
    document.execCommand('insertHTML', false, h ? cleanHtml(h) : esc(c.getData('text/plain')).split(/\r?\n/).map((l, i, a) => a.length > 1 ? `<div>${l || '<br>'}</div>` : l).join(''));
  });
  let sx = 0, sy = 0;
  main.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  main.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * .6) return;
    if (e.target.closest('#grid')) shiftMonth(dx < 0 ? 1 : -1); else if (e.target.closest('.day .hero')) go('day-' + addD(ui.day, dx < 0 ? 1 : -1));
  }, { passive: true });
  addEventListener('hashchange', route);

  function samples() {
    const t = today(), put = r => Store.put({ ...r, sample: 1 }), ev = (d, h, mi, x) => put({ id: 'e-' + Store.uid() + h, t: 'ev', d, h, mi, x });
    ev(t, 8, 0, 'Breakfast'); ev(t, 9, 30, 'Gym'); ev(t, 12, 0, 'Lunch with Sam'); ev(t, 14, 0, 'Pack for the trip'); ev(t, 18, 0, 'Dinner'); ev(t, 22, 0, 'Sleep');
    ev(addD(t, 1), 10, 0, 'Train to the coast'); ev(addD(t, 2), 11, 0, 'Long walk'); ev(addD(t, -2), 15, 0, 'Library');
    ['red', 'sun', 'lime', 'sky', 'navy', 'lime'].forEach((c, i) => put({ id: 'day:' + addD(t, i - 4), t: 'day', c }));
    ['Buy train tickets', 'Call the dentist', 'Water the plants'].forEach((x, i) => put({ id: 't-s' + i, t: 'todo', x, o: i, done: i === 2 ? Date.now() : 0 }));
    put({ id: 'f-trip', t: 'fold', name: 'Travel' });
    put({ id: 'n-pack', t: 'note', folder: 'f-trip', pin: 1, cr: Date.now(), ed: Date.now() - 36e5, html: '<div>Packing list</div><ul class="ck"><li class="on">Charger</li><li>Rain jacket</li><li>Book</li></ul><div>Check the forecast the night before.</div>' });
    put({ id: 'n-idea', t: 'note', folder: '', cr: Date.now(), ed: Date.now() - 864e5 * 3, html: '<div>Dinner ideas</div><ul><li>Dumplings</li><li>Lentil soup</li></ul>' });
    Store.set('samples', 1);
  }

  (async () => {
    await Store.init();
    navigator.storage?.persist?.().catch(() => {});
    const old = Date.now() - 30 * 864e5;
    Store.all('note').filter(n => n.trash && n.trash < old).forEach(purgeNote); Store.all('voice').filter(v => v.trash && v.trash < old).forEach(purgeVoice);
    if (PREVIEW && !Store.kv('seq')) samples();
    repairImports();
    Store.on(e => {
      if (e.error) toast(e.error); if (e.storage && ui.route === 'more') safeRender(); if (e.imported) report(e.imported); if (e.remote) safeRender();
      if (e.sync && ui.route === 'more') { const s = $('#sy'); if (s && !PREVIEW) s.textContent = syncText(); if (Sync.status().state === 'signin') safeRender(); }
      if (e.sync && Sync.status().state === 'signin' && ui.route !== 'more') toast('OneDrive needs a quick reconnect. Open More.');
    });
    if (!PREVIEW) await Sync.start();
    route();
    if (Store.kv('rec')) { const r = await Voice.assemble(); if (r) { toast('An interrupted recording was rescued. It is in Voice.'); safeRender(); } }
    if (Store.mode() !== 'full') toast('Storage problem on this device. Open More to see what to do.');
    if (!PREVIEW && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
}
