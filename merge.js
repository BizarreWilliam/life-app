// Pure merge logic, kept apart so it can be tested without a browser.
'use strict';
// local: Map id->rec. remote: array of recs. synced: {id: m} = last version both sides agreed on.
// Newest version wins. If the same note was edited on both sides, the losing text is kept as a copy.
function mergeRecords(local, remote, synced) {
  const write = [], agreed = {};
  for (const r of remote) {
    if (!r || typeof r.id !== 'string' || typeof r.m !== 'number') continue;
    const l = local.get(r.id), base = synced[r.id] || 0;
    if (!l) { write.push(r); agreed[r.id] = r.m; continue; }
    if (l.m === r.m) { agreed[r.id] = r.m; continue; }
    const both = l.m > base && r.m > base;
    if (both && l.t === 'note' && !l.del && !r.del && l.html !== r.html) {
      const lose = l.m < r.m ? l : r, id = lose.id + '-c' + lose.m.toString(36);
      if (!local.has(id)) write.push({ ...lose, id, conflict: 1, src: undefined, m: lose.m });
    }
    if (r.m > l.m) { write.push(r); agreed[r.id] = r.m; }
  }
  return { write, agreed };
}
if (typeof module !== 'undefined') module.exports = { mergeRecords };
