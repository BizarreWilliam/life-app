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
const parseWhen = s => { const t = Date.parse(String(s || '').replace(/[\u202f\u00a0]/g, ' ').replace(/ at /i, ' ')); return isNaN(t) ? 0 : t; };

// -> [{title, created, folder, body, html?}]
function parseNotesFile(name, text) {
  text = text.replace(/^\uFEFF/, '');
  if (text.includes('@@@NOTE@@@')) {
    return text.split(/^@@@NOTE@@@[ \t]*\r?\n?/m).slice(1).map(chunk => {
      const [head, ...rest] = chunk.split(/^@@@BODY@@@[ \t]*\r?\n?/m);
      const f = k => (head.match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'mi')) || [, ''])[1].trim();
      return { title: f('Title'), created: f('Created'), folder: f('Folder'), body: rest.join('').trim() };
    }).filter(n => n.title || n.body);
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
function importNotes(parsed) {
  const res = { added: 0, updated: 0, same: 0, kept: 0 };
  const existing = Store.all('note').filter(n => n.src);
  const count = {}; parsed.forEach(n => { if (n.created) count[n.created] = (count[n.created] || 0) + 1; });
  const folders = new Map(Store.all('fold').map(f => [f.name.toLowerCase(), f.id]));
  for (const n of parsed) {
    const html = noteToHtml(n), h = hash(html);
    const full = hash(n.created + '|' + n.title);
    let cur = existing.find(e => e.src.key === full);
    if (!cur && n.created && count[n.created] === 1) {
      const c = existing.filter(e => e.src.created === n.created);
      if (c.length === 1) cur = c[0];
    }
    if (cur && (cur.src.h === h || cur.src.seen === h)) { res.same++; continue; }
    const src = { key: full, created: n.created, h };
    let folder = '';
    if (n.folder && !/^(notes|all icloud)$/i.test(n.folder)) {
      folder = folders.get(n.folder.toLowerCase());
      if (!folder) { folder = Store.put({ id: 'f-' + hash(n.folder.toLowerCase()), t: 'fold', name: n.folder }).id; folders.set(n.folder.toLowerCase(), folder); }
    }
    if (!cur) {
      const id = 'n-' + full;
      if (Store.recs.get(id)?.del) { res.same++; continue; } // deleted here on purpose
      const when = parseWhen(n.created) || Date.now();
      existing.push(Store.put({ id, t: 'note', html, folder, cr: when, ed: when, src })); res.added++;
    } else if (hash(cur.html) === cur.src.h) {
      Object.assign(cur, Store.put({ id: cur.id, html, ed: Date.now(), src })); res.updated++;
    } else {
      Store.put({ id: cur.id + '-p' + h, t: 'note', html, folder: cur.folder, cr: cur.cr, ed: Date.now(), conflict: 1 });
      Object.assign(cur, Store.put({ id: cur.id, src: { ...cur.src, seen: h } })); res.kept++;
    }
  }
  return res;
}
if (typeof module !== 'undefined') module.exports = { mdToHtml, parseNotesFile, parseWhen, hash };
