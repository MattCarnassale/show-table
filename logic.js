/* Money rules for the show app. No page code here, so it can be tested on its own. Amounts are dollars. */
(function (root) {
  const cents = n => Math.round((Number(n) || 0) * 100), round = n => Math.round(n * 100) / 100;

  /* Share a total across weights so the parts add up to it exactly, to the cent. Equal shares when nothing has a weight. */
  function split(total, weights) {
    if (!weights.length) return [];
    const T = cents(total), sum = weights.reduce((a, b) => a + b, 0), w = sum > 0 ? weights : weights.map(() => 1), all = sum > 0 ? sum : weights.length;
    const raw = w.map(x => T * x / all), out = raw.map(Math.floor);
    let left = T - out.reduce((a, b) => a + b, 0);
    for (const i of raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).map(x => x[1])) { if (left-- <= 0) break; out[i]++; }
    return out.map(c => c / 100);
  }

  /* The lowest price to accept: his own if set, else a share of value but never under what he paid. */
  function lowest(item, value, pct) {
    if (item.floor != null) return { v: item.floor, own: true };
    const share = value == null ? null : value * pct / 100;
    if (share == null && item.cost == null) return { v: null, own: false };
    return { v: Math.ceil(Math.max(share || 0, item.cost || 0) * 100 - 1e-6) / 100, own: false };
  }

  const cardFee = (total, pay, set) => pay === 'Card' && total > 0 ? round(total * set.feePct / 100 + set.feeFixed) : 0;

  /* Sales with no known cost are counted as money taken but left out of profit. */
  function totals(sales, costs = 0) {
    const t = { taken: 0, Cash: 0, Card: 0, Other: 0, fees: 0, cost: 0, cards: 0, noCost: 0, profit: 0 };
    for (const s of sales) {
      t.fees += s.fee || 0;
      for (const l of s.lines) {
        t.taken += l.amt; t[s.pay] += l.amt; t.cards += l.qty;
        if (l.cost == null) t.noCost += l.qty; else { t.cost += l.cost * l.qty; t.profit += l.amt - l.cost * l.qty; }
      }
    }
    t.profit = t.profit - t.fees - costs;
    for (const k in t) t[k] = round(t[k]);
    return t;
  }

  /* What sellers answered, grouped by the offer as a share of market value. Open offers are not counted. */
  const BANDS = [[0, 50, 'Under 50%'], [50, 60, '50 to 59%'], [60, 70, '60 to 69%'], [70, 80, '70 to 79%'], [80, Infinity, '80% or more']];
  function offerStats(offers) {
    const done = offers.filter(o => o.result !== 'open'), yes = done.filter(o => o.result === 'yes');
    const avg = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
    const share = (a, o) => a != null && o.value > 0 ? a / o.value * 100 : null;
    const bands = BANDS.map(([lo, hi, label]) => { const l = done.filter(o => { const p = share(o.offer, o); return p != null && p >= lo && p < hi; }); return { label, n: l.length, yes: l.filter(o => o.result === 'yes').length }; });
    return { done: done.length, yes: yes.length, open: offers.length - done.length, bands,
      asked: avg(offers.map(o => share(o.ask, o)).filter(x => x != null)), paid: avg(yes.map(o => share(o.paid, o)).filter(x => x != null)) };
  }
  root.ShowLogic = { split, lowest, cardFee, totals, offerStats, round };
})(typeof window === 'undefined' ? globalThis : window);
