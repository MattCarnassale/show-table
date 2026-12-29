/* Recognizes a card from its picture, on the phone. Every known card is a short row of numbers; a photo is turned into
   the same numbers for many possible card positions, and the closest row wins. No page code here, so it can be tested on its own. */
(function (root) {
  const STARTS = 8, GW = 32, GH = 44, RAW = 16 * 22 + 2 * 8 * 11;
  /* RGBA pixels to three softened planes: brightness and two colours */
  function planes(px, w, h) {
    const n = w * h, out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0, j = 0; i < n; i++, j += 4) { const r = px[j], g = px[j + 1], b = px[j + 2]; out[0][i] = .299 * r + .587 * g + .114 * b; out[1][i] = r - g; out[2][i] = (r + g) / 2 - b; }
    const t = new Float32Array(n);
    for (const p of out) {
      for (let y = 0; y < h; y++) for (let x = 0, k = y * w; x < w; x++, k++) t[k] = (p[k - (x > 0)] + p[k] + p[k + (x < w - 1)]) / 3;
      for (let y = 0; y < h; y++) { const u = y > 0 ? w : 0, d = y < h - 1 ? w : 0; for (let x = 0, k = y * w; x < w; x++, k++) p[k] = (t[k - u] + t[k] + t[k + d]) / 3; }
    }
    return { w, h, p: out };
  }
  const R = 8, S = new Float64Array((GW + 1) * (GH + 1)), Q = new Float64Array((GW + 1) * (GH + 1)), grid = [0, 1, 2].map(() => new Float32Array(GW * GH));
  /* q: the card's corners [x,y] clockwise from top left */
  function raw(im, q, out) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, { w, h, p } = im;
    // the flat-to-tilted mapping for these four corners
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den, a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
    for (let j = 0, i = 0; j < GH; j++) for (let c = 0; c < GW; c++, i++) {
      const u = (c + .5) / GW, v = (j + .5) / GH, z = g * u + k * v + 1; let x = (a * u + b * v + x0) / z - .5, y = (d * u + e * v + y0) / z - .5;
      x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
      const X = x | 0, Y = y | 0, fx = x - X, fy = y - Y, o = Y * w + X, A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, E = fx * fy;
      for (let m = 0; m < 3; m++) { const s = p[m]; grid[m][i] = s[o] * A + s[o + 1] * B + s[o + w] * C + s[o + w + 1] * E; }
    }
    // brightness is measured against its surroundings, so shadows and dim rooms matter less
    const L = grid[0], W1 = GW + 1;
    for (let j = 0; j < GH; j++) { let s = 0, t = 0; for (let c = 0; c < GW; c++) { const v = L[j * GW + c]; s += v; t += v * v; const o = (j + 1) * W1 + c + 1; S[o] = S[o - W1] + s; Q[o] = Q[o - W1] + t; } }
    out.fill(0);
    for (let j = 0; j < GH; j++) for (let c = 0; c < GW; c++) {
      const t = Math.max(0, j - R), bt = Math.min(GH, j + R + 1), l = Math.max(0, c - R), r = Math.min(GW, c + R + 1), n = (bt - t) * (r - l);
      const m = (S[bt * W1 + r] - S[t * W1 + r] - S[bt * W1 + l] + S[t * W1 + l]) / n, q2 = (Q[bt * W1 + r] - Q[t * W1 + r] - Q[bt * W1 + l] + Q[t * W1 + l]) / n;
      out[(j >> 1) * 16 + (c >> 1)] += (L[j * GW + c] - m) / Math.sqrt(Math.max(0, q2 - m * m) + 120) / 4;
    }
    for (let m = 1; m < 3; m++) {
      const s = grid[m], o = 352 + (m - 1) * 88; let mean = 0, v = 0; for (let i = 0; i < s.length; i++) mean += s[i]; mean /= s.length;
      for (let j = 0; j < GH; j++) for (let c = 0; c < GW; c++) out[o + (j >> 2) * 8 + (c >> 2)] += (s[j * GW + c] - mean) / 16;
      for (let i = 0; i < 88; i++) v += out[o + i] ** 2; v = 1 / Math.sqrt(v / 88 + 60); for (let i = 0; i < 88; i++) out[o + i] *= v;
    }
    return out;
  }

  /* index: {dims, mean, basis (dims x RAW), rows (Int8, n x dims), n} */
  function Scanner(ix) {
    const { dims: D, mean, basis, rows, n } = ix, buf = new Float32Array(RAW);
    function describe(im, q) {
      raw(im, q, buf); for (let i = 0; i < RAW; i++) buf[i] -= mean[i];
      const v = new Float32Array(D); let s = 0;
      for (let d = 0; d < D; d++) { let t = 0; const o = d * RAW; for (let i = 0; i < RAW; i++) t += buf[i] * basis[o + i]; v[d] = t; s += t * t; }
      s = 1 / Math.sqrt(s || 1); for (let d = 0; d < D; d++) v[d] *= s; return v;
    }
    // the first numbers tell cards apart best, so a quick look uses only those
    const F = Math.min(32, D), quick = new Float32Array(n * F);
    for (let i = 0; i < n; i++) { let s = 0; for (let d = 0; d < F; d++) s += rows[i * D + d] ** 2; s = 1 / Math.sqrt(s || 1); for (let d = 0; d < F; d++) quick[i * F + d] = rows[i * D + d] * s; }
    const norm = new Float32Array(n); for (let i = 0, o = 0; i < n; i++) { let s = 0; for (let d = 0; d < D; d++, o++) s += rows[o] ** 2; norm[i] = 1 / Math.sqrt(s || 1); }
    const score = (v, i) => { let s = 0, o = i * D; for (let d = 0; d < D; d++) s += v[d] * rows[o + d]; return s * norm[i]; };
    const alike = (a, b) => { let s = 0, x = a * D, y = b * D; for (let d = 0; d < D; d++) s += rows[x + d] * rows[y + d]; return s * norm[a] * norm[b]; };

    /* Still shaped like a card? Without this, a badly fitting card can win by stretching the frame. */
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    function cardlike([a, b, c, d], box) {
      const t = len(a, b), r = len(b, c), m = len(c, d), l = len(d, a), w = (t + m) / 2, h = (l + r) / 2, tall = h / w * 63 / 88;
      return tall > .9 && tall < 1.1 && t / m > .85 && t / m < 1.18 && l / r > .85 && l / r < 1.18 && w > box.w * .7 && w < box.w * 1.2;
    }

    /* box: where the card should be, {x,y,w,h}. Returns {list: [{i, s}] best first, sure, art: how many of the first entries share the winner's picture} */
    function find(im, box, wide = true) {
      const best = new Float32Array(n).fill(-1), tries = [], cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const quad = (dx, dy, k, r) => { const w = box.w * k / 2, h = box.h * k / 2, c = Math.cos(r), s = Math.sin(r), X = cx + dx * box.w, Y = cy + dy * box.w; return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([a, b]) => [X + a * c - b * s, Y + a * s + b * c]); };
      const scales = wide ? [.8, .87, .94, 1.01, 1.08] : [.9, .97, 1.04], moves = wide ? [-.1, -.05, 0, .05, .1] : [-.05, 0, .05], turns = wide ? [-.07, 0, .07] : [0];
      for (const k of scales) for (const r of turns) for (const dy of moves) for (const dx of moves) {
        const q = quad(dx, dy, k, r), v = describe(im, q); let top = -1, at = 0, len = 0; for (let d = 0; d < F; d++) len += v[d] * v[d]; len = 1 / Math.sqrt(len || 1); for (let d = 0; d < F; d++) v[d] *= len;
        for (let i = 0, o = 0; i < n; i++) { let s = 0; for (let d = 0; d < F; d += 4, o += 4) s += v[d] * quick[o] + v[d + 1] * quick[o + 1] + v[d + 2] * quick[o + 2] + v[d + 3] * quick[o + 3]; if (s > best[i]) best[i] = s; if (s > top) { top = s; at = i; } }
        tries.push({ q, top, at });
      }
      // follow the most promising positions, moving one corner or side at a time, against the likeliest cards only
      const short = [...best.keys()].sort((a, b) => best[b] - best[a]).slice(0, 150), final = new Map(short.map(i => [i, -1]));
      tries.sort((a, b) => b.top - a.top);
      for (const t of tries.slice(0, 40)) { const v = describe(im, t.q); t.top = -1; for (const i of short) { const s = score(v, i); if (s > final.get(i)) final.set(i, s); if (s > t.top) { t.top = s; t.at = i; } } }
      const starts = []; for (const t of tries.slice(0, 40).sort((a, b) => b.top - a.top)) { if (starts.length < STARTS && !starts.some(s => s.at === t.at)) starts.push(t); }
      const PARTS = [[0], [1], [2], [3], [0, 1], [1, 2], [2, 3], [3, 0], [0, 1, 2, 3]];
      for (const st of starts) {
        let q = st.q, now = st.top, id = st.at;
        for (const step of [.05, .025, .012]) for (let round = 0; round < 2; round++) { let moved = false;
          for (const part of PARTS) for (const [mx, my] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const z = q.map((c, i) => part.includes(i) ? [c[0] + mx * step * box.w, c[1] + my * step * box.w] : c); if (!cardlike(z, box)) continue; const s = score(describe(im, z), id);
            if (s > now) { now = s; q = z; moved = true; }
          } if (!moved) break; }
        const v = describe(im, q); for (const i of short) { const s = score(v, i); if (s > final.get(i)) final.set(i, s); }
      }
      const order = [...final].map(([i, s]) => ({ i, s })).sort((a, b) => b.s - a.s), first = order[0];
      const same = order.filter(o => alike(o.i, first.i) > .93), rest = order.filter(o => !same.includes(o));
      return { list: [...same, ...rest].slice(0, 12), art: same.length, score: first.s, gap: first.s - (rest[0]?.s ?? 0) };
    }
    return { find, describe, alike };
  }
  root.CardScan = { planes, raw, Scanner, RAW };
})(typeof window === 'undefined' ? globalThis : window);
