// Original artwork: night landscapes drawn from a seed, so every day has its own.
'use strict';
const Scene = (() => {
  const rng = s => () => (s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5 | 0, ((s ^ (s >>> 13)) >>> 0) / 4294967296);
  const SKY = [['#0a1417', '#2b4f55', '#7fa39a'], ['#120f1c', '#4a3350', '#c98a86'], ['#0b1420', '#27506b', '#a9c4c4'], ['#15120f', '#55413a', '#d8a27c'], ['#0a1512', '#24544a', '#b5c79a']];
  const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
  function ridge(r, y, amp, rough) {
    let pts = [], a = r() * 6, b = r() * 6;
    for (let x = 0; x <= 800; x += 20) pts.push([x, y + Math.sin(x / 130 + a) * amp + Math.sin(x / 47 + b) * amp * .35 + (r() - .5) * rough]);
    return pts;
  }
  const area = p => 'M0 600L' + p.map(q => q[0] + ' ' + q[1].toFixed(1)).join('L') + 'L800 600Z';
  function pines(r, line, n, size, fill) {
    let d = '';
    for (let i = 0; i < n; i++) {
      const k = Math.floor(r() * (line.length - 1)), x = line[k][0] + r() * 20, y = line[k][1] + 8, h = size * (.55 + r() * .8), w = h * .2;
      d += `M${x.toFixed(0)} ${(y - h).toFixed(0)}`;
      for (let j = 1; j <= 4; j++) d += `l${(w * j / 4).toFixed(1)} ${(h / 4).toFixed(1)}l${(-w * .12 * j).toFixed(1)} 0`;
      d += `L${(x - w * .5).toFixed(1)} ${y.toFixed(0)}`;
      for (let j = 4; j >= 1; j--) d += `L${(x - w * j / 4).toFixed(1)} ${(y - h + h * j / 4).toFixed(1)}L${(x - w * (j - 1) / 4 * .75).toFixed(1)} ${(y - h + h * (j - 1) / 4).toFixed(1)}`;
      d += 'Z';
    }
    return `<path d="${d}" fill="${fill}"/>`;
  }
  function svg(seedText) {
    let s = 7; for (const c of seedText) s = Math.imul(s, 31) + c.charCodeAt(0) | 0;
    const r = rng(s); for (let i = 0; i < 5; i++) r();
    const [top, mid, low] = SKY[Math.floor(r() * SKY.length)], kind = Math.floor(r() * 3), id = 'k' + (s >>> 0).toString(36);
    const mx = 480 + r() * 200, my = 165 + r() * 50, ink = '#070b0c', horizon = 400;
    let stars = '';
    for (let i = 0; i < 70; i++) stars += `<circle cx="${(r() * 800).toFixed(0)}" cy="${(r() * 270).toFixed(0)}" r="${(.5 + r()).toFixed(1)}" opacity="${(.25 + r() * .6).toFixed(2)}"/>`;
    const a = ridge(r, 330, 34, 14), b = ridge(r, 375, 26, 12), c = ridge(r, kind ? 520 : 455, 20, 8);
    let g = `<path d="${area(a)}" fill="${mix(mid, low, .3)}"/><path d="${area(b)}" fill="${mix(mid, top, .35)}"/>`;
    if (kind) {
      let glints = '';
      for (let i = 0; i < 16; i++) { const w = 20 + r() * 80 * (i / 16 + .3); glints += `<rect x="${(mx - w / 2 + (r() - .5) * 26).toFixed(0)}" y="${horizon + 8 + i * 8}" width="${w.toFixed(0)}" height="2" rx="1" opacity="${(.65 - i * .03).toFixed(2)}"/>`; }
      g += `<rect y="${horizon}" width="800" height="200" fill="url(#${id}w)"/><g fill="#f3efe2">${glints}</g>`;
    }
    if (kind === 1) {
      const lx = 300 + r() * 70; // lighthouse on a headland
      g += `<path d="M${lx} 298L800 190V310Z" fill="#fff3cf" opacity=".13"/><path d="M0 412Q${lx} 372 ${lx + 130} 424Q${lx + 60} 450 0 446Z" fill="${ink}"/><path d="M${lx - 13} 395L${lx - 8} 308H${lx + 8}L${lx + 13} 395Z" fill="#dfe3dc"/><path d="M${lx + 2} 395L${lx + 1} 308H${lx + 8}L${lx + 13} 395Z" fill="#8f9a98"/><path d="M${lx - 11.5} 365h23l-1-16h-21Z" fill="#a8463c"/><rect x="${lx - 8}" y="291" width="16" height="15" fill="#ffe9a8"/><path d="M${lx - 11} 292L${lx} 278L${lx + 11} 292ZM${lx - 12} 306h24v3h-24Z" fill="${ink}"/>`;
    }
    if (kind === 2) {
      let cables = ''; // a long suspension bridge
      for (let x = 210; x < 590; x += 19) { const t = (x - 400) / 190; cables += `M${x} 388V${(372 - 92 * t * t).toFixed(0)}`; }
      for (let x = 20; x < 210; x += 19) cables += `M${x} 388V${(388 - 108 * (x / 210) ** 1.6).toFixed(0)}M${800 - x} 388V${(388 - 108 * (x / 210) ** 1.6).toFixed(0)}`;
      g += `<path d="${cables}" stroke="${ink}" stroke-width="1.4"/><path d="M0 388Q130 372 210 280Q400 464 590 280Q670 372 800 388" fill="none" stroke="${ink}" stroke-width="3.5"/><path d="M0 387H800V395H0ZM203 272H217V432H203ZM583 272H597V432H583Z" fill="${ink}"/><g fill="#ffe0a0">${Array.from({ length: 20 }, (_, i) => `<circle cx="${20 + i * 40}" cy="385" r="1.8"/>`).join('')}</g>`;
    }
    g += `<path d="${area(c)}" fill="${ink}"/>` + pines(r, c, kind ? 26 : 60, kind ? 80 : 120, ink);
    return `<svg class="scene" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".45" stop-color="${mid}"/><stop offset=".72" stop-color="${low}"/></linearGradient><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${mix(low, mid, .5)}"/><stop offset="1" stop-color="${top}"/></linearGradient></defs><rect width="800" height="600" fill="url(#${id}s)"/><g fill="#fff">${stars}</g><circle cx="${mx}" cy="${my}" r="58" fill="#f3efe2" opacity=".09"/><circle cx="${mx}" cy="${my}" r="30" fill="#f3efe2"/><circle cx="${mx + 9}" cy="${my + 5}" r="5" fill="#d9d5c6"/><circle cx="${mx - 10}" cy="${my - 8}" r="7" fill="#dedaca"/>${g}</svg>`;
  }
  return { svg };
})();
