// Turns exported iPhone notes (one combined file from the Shortcut, or single .txt/.md/.html files) into notes.
'use strict';
const OKTAGS = { DIV: 1, P: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, TABLE: 1, TBODY: 1, THEAD: 1, TR: 1, TD: 1, TH: 1, BLOCKQUOTE: 1, PRE: 1, CODE: 1, A: 1, IMG: 1, SPAN: 1 };
const DROP = { SCRIPT: 1, STYLE: 1, TITLE: 1, HEAD: 1, TEMPLATE: 1, IFRAME: 1, OBJECT: 1, SVG: 1, MATH: 1, NOSCRIPT: 1 };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Allow-list cleaner: every piece of note HTML goes through here before it reaches the page.
function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = n => {
    if (n.nodeType === 3) return esc(n.data);
    if (n.nodeType !== 1) return '';
    const tag = n.tagName.toUpperCase();
    if (DROP[tag]) return '';
    const inner = [...n.childNodes].map(walk).join('');
    if (!OKTAGS[tag] || tag === 'SPAN') return inner;
    const t = tag.toLowerCase();
    if (t === 'br') return '<br>';
    if (t === 'img') { const b = n.getAttribute('data-b'); return b && /^[\w.-]+$/.test(b) ? `<img data-b="${b}" alt="">` : ''; }
    let at = '';
    if (t === 'a') { const h = n.getAttribute('href') || ''; if (/^(https?:|mailto:|tel:)/i.test(h)) at = ` href="${esc(h)}" target="_blank" rel="noopener"`; }
    if (t === 'ul' && n.classList.contains('ck')) at = ' class="ck"';
    if (t === 'li' && n.classList.contains('on')) at = ' class="on"';
    return `<${t}${at}>${inner}</${t}>`;
  };
  return [...doc.body.childNodes].map(walk).join('');
}

function mdToHtml(md) {
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  let out = '', open = '';
  const to = k => { if (open === k) return; if (open) out += open === 'ol' ? '</ol>' : '</ul>'; open = k; if (k) out += k === 'ck' ? '<ul class="ck">' : `<${k}>`; };
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    let m;
    if ((m = line.match(/^\s*(?:[-*•]\s+)?(\[[ xX]?\]|[☐☑✓✔◦○])\s+(.*)$/))) { to('ck'); out += `<li${/[xX☑✓✔]/.test(m[1]) ? ' class="on"' : ''}>${inline(m[2])}</li>`; }
    else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { to('ul'); out += `<li>${inline(m[1])}</li>`; }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { to('ol'); out += `<li>${inline(m[1])}</li>`; }
    else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { to(''); out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; }
    else { to(''); out += `<div>${inline(line) || '<br>'}</div>`; }
  }
  to('');
  return out;
}

const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

const MONTHS = (() => {
  const m = {};
  for (const lang of ['en', typeof navigator === 'undefined' ? 'en' : navigator.language]) for (const month of ['long', 'short']) for (let i = 0; i < 12; i++)
    m[new Intl.DateTimeFormat(lang, { month }).format(new Date(2026, i, 15)).toLowerCase().replace(/\./g, '')] ??= i;
  return m;
})();
const dayFirst = typeof navigator !== 'undefined' && /^\D*(\d+)/.exec(new Intl.DateTimeFormat(navigator.language, { day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(2026, 11, 25)))?.[1] === '25';
// Reads the date styles iPhones write, which differ by region and which browsers do not all understand. 0 = not a date.
function parseWhen(s) {
  s = String(s || '').replace(/[\u202f\u00a0\u2009]/g, ' ').replace(/[\u200e\u200f]/g, '').trim();
  if (!s) return 0;
  if (/^\d{4}-\d\d-\d\dT/.test(s)) return Date.parse(s) || 0;
  let h = 0, mi = 0, sec = 0;
  const t = s.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?!\d)\s*([ap])?\.?\s?m?\b/i);
  if (t && !/^\d{4}/.test(s.slice(t.index + t[0].length).trim())) {
    h = +t[1]; mi = +t[2]; sec = +t[3] || 0;
    const pm = /p/i.test(t[4] || '') || /下午|晚上/.test(s), am = /a/i.test(t[4] || '') || /上午|凌晨|早上/.test(s);
    if (pm && h < 12) h += 12; if (am && h === 12) h = 0;
  }
  const d = t ? s.slice(0, t.index) + ' ' + s.slice(t.index + t[0].length) : s;
  let y, mo, da, m;
  if ((m = d.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/))) [y, mo, da] = [+m[1], m[2] - 1, +m[3]];
  else if ((m = d.match(/(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4}|\d{2})(?!\d)/))) {
    const a = +m[1], b = +m[2], df = a > 12 || (dayFirst && b <= 12);
    [y, mo, da] = [+m[3] < 100 ? 2000 + +m[3] : +m[3], (df ? b : a) - 1, df ? a : b];
  } else {
    const w = (d.toLowerCase().match(/\p{L}+/gu) || []).find(x => x in MONTHS), n = d.match(/\d+/g) || [];
    const year = n.find(x => x.length === 4), day = n.find(x => x.length <= 2);
    if (w === undefined || !year || !day) return 0;
    [y, mo, da] = [+year, MONTHS[w], +day];
  }
  const out = new Date(y, mo, da, h, mi, sec);
  return y > 1980 && out.getMonth() === mo && out.getDate() === da ? out.getTime() : 0;
}

const BRACKETS = /^\[([\s\S]*)\]$/;
// -> [{title, created, folder, body, html?}]
function parseNotesFile(name, text) {
  text = text.replace(/^\uFEFF/, '');
  if (text.includes('@@@NOTE@@@')) {
    const notes = text.split(/^@@@NOTE@@@[ \t]*\r?\n?/m).slice(1).map(chunk => {
      const [head, ...rest] = chunk.split(/^@@@BODY@@@[ \t]*\r?\n?/m);
      const f = k => (head.match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'mi')) || [, ''])[1].trim();
      return { title: f('Title'), created: f('Created'), modified: f('Modified'), folder: f('Folder'), body: rest.join('').trim() };
    });
    // Some Shortcuts keep the [ ] of the template around the values. Only removed when every note has them.
    const wrapped = k => { const v = notes.filter(n => n[k]); return v.length > 0 && v.every(n => BRACKETS.test(n[k])); };
    const heads = ['title', 'created', 'modified', 'folder'].filter(wrapped);
    if (heads.length && wrapped('body')) heads.push('body');
    for (const n of notes) {
      for (const k of heads) n[k] = n[k].replace(BRACKETS, '$1').trim();
      if (n.title === 'Name') n.title = ''; if (n.folder === 'Folder') n.folder = ''; // template words never filled in
    }
    return notes.filter(n => n.title || n.body);
  }
  const title = name.replace(/\.[^.]+$/, '');
  if (/\.html?$/i.test(name)) return [{ title, created: '', folder: '', body: '', html: text }];
  return text.trim() ? [{ title, created: '', folder: '', body: text.trim() }] : [];
}

function noteToHtml(n) {
  if (n.html) return cleanHtml(n.html);
  const first = n.body.split('\n')[0].replace(/^#+\s*/, '').trim();
  const has = n.title && first && (first.startsWith(n.title.slice(0, 40)) || n.title.startsWith(first.slice(0, 40)));
  return cleanHtml(mdToHtml(has || !n.title ? n.body : n.title + '\n' + n.body));
}

// Safe to run again and again: unchanged notes are skipped, changed ones updated,
// and a note you also edited here is never overwritten (the iPhone version arrives beside it).
const firstLine = html => html.replace(/<\/(div|p|h\d|li)>[\s\S]*/, '').replace(/<[^>]+>/g, '').trim().toLowerCase();
function importNotes(parsed) {
  const res = { added: 0, updated: 0, same: 0, kept: 0, dated: 0, badDate: '' };
  // A Shortcut that inserts "Current Date" stamps every note with the time it ran. Those are not creation dates.
  const times = parsed.map(n => parseWhen(n.created)).filter(Boolean);
  if (times.length > 2 && times.length === parsed.length && Math.max(...times) - Math.min(...times) < 6e5 && Math.abs(Date.now() - times[0]) < 864e5) { res.badDate = 'now'; parsed.forEach(n => { n.created = ''; }); }
  else { const b = parsed.find(n => !parseWhen(n.created)); if (b) res.badDate = b.created || 'none'; }

  const existing = Store.all('note').filter(n => n.src), used = new Set(), match = new Map();
  const count = {}; parsed.forEach(n => { if (n.created) count[n.created] = (count[n.created] || 0) + 1; });
  for (const n of parsed) { n.out = noteToHtml(n); n.h = hash(n.out); n.key = hash(n.created + '|' + n.title); }
  const take = find => { for (const n of parsed) { if (match.has(n)) continue; const c = existing.filter(e => !used.has(e.id) && find(e, n)); if (c.length) { match.set(n, c[0]); used.add(c[0].id); } } };
  take((e, n) => e.src.key === n.key);
  take((e, n) => n.created && count[n.created] === 1 && e.src.created === n.created && existing.filter(x => x.src.created === n.created).length === 1);
  // The same note from a run whose dates were missing or wrong.
  take((e, n) => e.src.h === n.h);
  const left = parsed.filter(n => !match.has(n)), names = {}; left.forEach(n => { const k = firstLine(n.out); names[k] = (names[k] || 0) + 1; });
  take((e, n) => { const k = firstLine(n.out); return k && names[k] === 1 && firstLine(e.html) === k && (!parseWhen(e.src.created) || !n.created); });

  const folders = new Map(Store.all('fold').map(f => [f.name.toLowerCase(), f.id]));
  for (const n of parsed) {
    const { out: html, h, key } = n, cur = match.get(n), born = parseWhen(n.created), changed = parseWhen(n.modified) || born;
    if (cur) {
      const mine = hash(cur.html) !== cur.src.h; // edited in this app
      const src = { ...cur.src, key, created: n.created || cur.src.created };
      if (cur.src.h === h || cur.src.seen === h) {
        if (born && (cur.cr !== born || (!mine && parseWhen(n.modified) && cur.ed !== changed))) { Store.put({ id: cur.id, cr: born, ...(mine ? {} : { ed: changed }), src }); res.dated++; }
        else res.same++;
      } else if (!mine) { Store.put({ id: cur.id, html, ed: parseWhen(n.modified) || Date.now(), ...(born ? { cr: born } : {}), src: { ...src, h } }); res.updated++; }
      else {
        Store.put({ id: cur.id + '-p' + h, t: 'note', html, folder: cur.folder, cr: cur.cr, ed: Date.now(), conflict: 1 });
        Store.put({ id: cur.id, src: { ...src, seen: h } }); res.kept++;
      }
      continue;
    }
    const id = 'n-' + key;
    if (Store.recs.get(id)?.del) { res.same++; continue; } // deleted here on purpose
    let folder = '';
    if (n.folder && !/^(notes|all icloud)$/i.test(n.folder)) {
      folder = folders.get(n.folder.toLowerCase());
      if (!folder) { folder = Store.put({ id: 'f-' + hash(n.folder.toLowerCase()), t: 'fold', name: n.folder }).id; folders.set(n.folder.toLowerCase(), folder); }
    }
    Store.put({ id, t: 'note', html, folder, cr: born || Date.now(), ed: changed || Date.now(), src: { key, created: n.created, h } }); res.added++;
  }
  return res;
}
// Tidies notes that came in before the app understood their file: dates it could not read
// (their original text was kept) and template brackets around the date, folder and text.
function unbracket(html) {
  if (!/^(?:<[^>]+>)*\[/.test(html) || !/\](?:<[^>]+>)*$/.test(html)) return html;
  html = html.replace(/\]((?:<[^>]+>)*)$/, '$1');
  // A separate title line has its own pair of brackets, and the text after it opens another.
  const two = html.match(/^(<div>)\[([^<]*)\](<\/div>(?:<[^>]+>)*)\[/);
  return two ? two[1] + two[2] + two[3] + html.slice(two[0].length) : html.replace(/^((?:<[^>]+>)*)\[/, '$1');
}
function repairImports() {
  for (const n of Store.all('note')) {
    if (!n.src) continue;
    const mine = hash(n.html) !== n.src.h, wrapped = BRACKETS.test(n.src.created), created = n.src.created.replace(BRACKETS, '$1').trim(), t = parseWhen(created);
    const html = wrapped ? unbracket(n.html) : n.html, ch = {};
    if (html !== n.html) ch.html = html;
    if (t && Math.abs(n.cr - t) > 6e4) { ch.cr = t; if (!mine) ch.ed = t; }
    if (wrapped || Object.keys(ch).length) Store.put({ id: n.id, ...ch, src: { ...n.src, created, h: mine ? n.src.h : hash(html) } });
  }
  for (const f of Store.all('fold')) {
    if (!BRACKETS.test(f.name) || f.id !== 'f-' + hash(f.name.toLowerCase())) continue;
    const name = f.name.replace(BRACKETS, '$1').trim(), plain = !name || /^(notes|all icloud|folder)$/i.test(name), twin = Store.all('fold').find(x => x.id !== f.id && x.name.toLowerCase() === name.toLowerCase());
    if (!plain && !twin) { Store.put({ id: f.id, name }); continue; }
    Store.all('note').filter(n => n.folder === f.id).forEach(n => Store.put({ id: n.id, folder: plain ? '' : twin.id }));
    Store.del(f.id);
  }
}
if (typeof module !== 'undefined') module.exports = { mdToHtml, parseNotesFile, parseWhen, hash };
