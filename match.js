/* Turns what was read off a card into the right catalog card. No page code here, so it can be tested on its own. */
(function (root) {
  const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const tight = s => plain(s).replace(/ /g, '');
  // "004" and "4" are the same number, and so are "TG05" and "tg5"
  const number = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]*)0+(?=\d)/, '$1');
  const pairs = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  function alike(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const x = pairs(a), y = pairs(b); let hit = 0;
    for (const [k, n] of x) hit += Math.min(n, y.get(k) || 0);
    return 2 * hit / Math.max(1, a.length + b.length - 2);
  }

  function Catalog(rows, sets) {
    const S = sets.map(s => ({ ...s, key: tight(s.n) }));
    const cards = rows.map(r => ({
      id: r[0], name: r[1], num: r[2], set: S[r[3]], rarity: r[4], sealed: r[4] === 'Sealed',
      artist: r[6]?.[0] || '', hp: r[6]?.[1] || 0, type: r[6]?.[2] || '',
      vars: r[5].map(v => ({ label: v[0], price: v[1], tp: v[2], g: v[3] })), key: tight(r[1]), nk: number(r[2]),
      words: ' ' + plain(`${r[1]} ${S[r[3]].n} ${S[r[3]].a}`) + ' '
    }));
    const byId = new Map(cards.map(c => [c.id, c])), byNum = new Map();
    for (const c of cards) if (c.nk) { byNum.has(c.nk) || byNum.set(c.nk, []); byNum.get(c.nk).push(c); }

    /* read: {name, number, total, set, code, sealed}. Returns {list: best cards first, sure: true when one clearly wins} */
    function match(read) {
      const name = tight(read.name), setKey = tight(read.set), total = number(read.total), code = tight(read.code);
      let nk = number(read.number);
      let pool = nk ? (byNum.get(nk) || []) : [];
      if (!pool.length && /^[A-Z]+\d+$/.test(nk)) pool = byNum.get(nk.replace(/^[A-Z]+0*/, '')) || []; // "SVP 044" is stored as 044
      const numbered = new Set(pool);
      const scored = [];
      for (const c of cards) {
        if (!!read.sealed !== c.sealed) continue;
        const byNumber = numbered.has(c);
        if (!byNumber && !name) continue;
        const n = c.key === name ? 1 : (byNumber || c.key[0] === name[0]) ? alike(name, c.key) : 0;
        if (!byNumber && n < .6) continue;
        let s = n * 50 + (byNumber ? 40 : 0);
        if (total) s += number(c.set.o) === total ? 22 : number(c.set.t) === total ? 10 : -6;
        if (setKey) s += (setKey === c.set.key ? 1 : alike(setKey, c.set.key)) * 14;
        if (code && code === tight(c.set.a)) s += 14;
        scored.push([s, n, c]);
      }
      scored.sort((a, b) => b[0] - a[0] || (b[2].set.d > a[2].set.d ? 1 : -1));
      const [a, b] = scored;
      const sure = !!a && a[1] > .7 && (read.sealed || numbered.has(a[2])) && a[0] >= 85 && (!b || a[0] - b[0] >= 8);
      return { list: scored.filter(x => x[0] >= 40).slice(0, 8).map(x => x[2]), sure };
    }

    /* search, and when nothing fits, again with each unknown word swapped for the closest known one */
    let vocab;
    function find(q, max = 40) {
      const list = search(q, max); if (list.length) return { list, used: '' };
      vocab ||= [...new Set(cards.flatMap(c => c.words.trim().split(' ')))].filter(w => w.length > 2 && !/^\d/.test(w));
      const known = new Set(vocab);
      const used = String(q).split(/\s+/).filter(Boolean).map(raw => {
        const w = tight(raw); if (/\d/.test(raw) || w.length < 3 || known.has(w) || vocab.some(v => v.startsWith(w))) return raw;
        let best = .38, pick = raw; for (const v of vocab) { if (v[0] !== w[0] && v[1] !== w[1]) continue; const s = alike(w, v); if (s > best) { best = s; pick = v; } } return pick;
      }).join(' ');
      return used === q ? { list, used: '' } : { list: search(used, max), used };
    }

    function search(q, max = 40) {
      const m = String(q).match(/([a-z]*\d+[a-z]?)\s*\/\s*([a-z]*\d+)/i);
      const rest = plain(m ? q.replace(m[0], ' ') : q).split(' ').filter(Boolean);
      if (!m && !rest.length) return [];
      const out = [];
      for (const c of cards) {
        if (m && (c.nk !== number(m[1]) || (number(c.set.o) !== number(m[2]) && number(c.set.t) !== number(m[2])))) continue;
        let s = 0, ok = true;
        for (const w of rest) {
          if (c.words.includes(' ' + w + ' ')) s += 3;
          else if (c.words.includes(' ' + w)) s += 1;
          else if (/\d/.test(w) && c.nk === number(w)) s += 3;
          else { ok = false; break; }
        }
        if (!ok) continue;
        for (const w of rest) if ((' ' + plain(c.name) + ' ').includes(' ' + w + ' ')) s += 2;
        if (rest.length && c.key.startsWith(tight(rest[0]))) s += 2;
        out.push([s, Math.max(0, ...c.vars.map(v => v.price || 0)), c]);
      }
      return out.sort((a, b) => b[0] - a[0] || b[1] - a[1]).slice(0, max).map(x => x[2]);
    }

    /* Which printing the photo shows. Falls back to the first priced one. */
    function variant(card, read = {}) {
      const L = card.vars.map(v => v.label.toLowerCase());
      const find = f => L.findIndex(f);
      let i = -1;
      if (read.first) i = find(l => l.startsWith('1st'));
      if (i < 0 && read.pattern) { const p = plain(read.pattern).split(' ')[0]; if (p) i = find(l => plain(l).includes(p)); }
      if (i < 0 && read.finish === 'reverse') i = find(l => l.startsWith('reverse holo'));
      if (i < 0 && read.finish === 'holo') i = find(l => /^(unlimited )?holo/.test(l));
      if (i < 0 && read.finish === 'normal') i = find(l => l === 'normal' || l === 'unlimited');
      if (i < 0) i = find(l => !l.startsWith('1st') && !l.startsWith('reverse') && card.vars[L.indexOf(l)].price != null);
      if (i < 0) i = card.vars.findIndex(v => v.price != null);
      return Math.max(0, i);
    }
    return { cards, byId, match, search, find, variant };
  }

  /* Worn-card shares of the Near Mint price, by era: the project's collection offer calculator. */
  const WORN = {
    wotc: [.66, .49, .35], ex: [.62, .41, .24], dp: [.6, .35, .22], bw: [.58, .37, .29],
    xy: [.63, .41, .33], sm: [.73, .54, .39], swsh: [.9, .76, .5], sv: [.94, .78, .5]
  };
  const CONDITIONS = ['Near Mint', 'Lightly Played', 'Moderately Played', 'Heavily Played', 'Damaged', 'PSA 10', 'PSA 9', 'PSA 8', 'Other grade'];
  /* {v: dollars or null, how: 'market' | 'worn' | 'graded' | 'manual' | 'none'} for one copy */
  function worth(card, label, cond, manual) {
    if (manual != null) return { v: manual, how: 'manual' };
    const p = card && (card.vars.find(v => v.label === label));
    if (!p) return { v: null, how: 'none' };
    if (cond.startsWith('PSA')) { const g = p.g && p.g[{ 'PSA 8': 0, 'PSA 9': 1, 'PSA 10': 2 }[cond]]; return g ? { v: g, how: 'graded' } : { v: null, how: 'none' }; }
    if (p.price == null || cond === 'Damaged' || cond === 'Other grade') return { v: null, how: 'none' };
    if (card.sealed || cond === 'Near Mint') return { v: p.price, how: 'market' };
    const w = WORN[card.set.e]; return w ? { v: p.price * w[CONDITIONS.indexOf(cond) - 1], how: 'worn' } : { v: null, how: 'none' };
  }
  root.CardMatch = { Catalog, worth, CONDITIONS, number, plain };
})(typeof window === 'undefined' ? globalThis : window);
