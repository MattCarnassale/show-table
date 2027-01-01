{
const $ = id => document.getElementById(id), { D } = Data, L = ShowLogic, { CONDITIONS, worth } = CardMatch;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null ? 'No price' : (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = n => (n > 0 ? '+' : '') + money(n);
const amount = v => { const s = String(v ?? '').replace(/[$,\s]/g, ''); return /^\d*\.?\d+$|^\d+\.$/.test(s) ? L.round(parseFloat(s)) : null; };
const blank = v => String(v ?? '').trim() === '';
const count = v => Math.max(1, Math.min(9999, parseInt(v, 10) || 1));
const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const nice = d => { const [y, m, a] = String(d).split('-').map(Number); return y ? new Date(y, m - 1, a).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const pctOf = (a, b) => a != null && b > 0 ? Math.round(a / b * 100) + '%' : '';
const local = { get(k, d) { try { return JSON.parse(localStorage.getItem('st-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('st-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const options = (list, now) => list.map(o => `<option${o === now ? ' selected' : ''}>${esc(o)}</option>`).join('');
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

const PRICE_FILE = 'prices.60b8aaa364.bin', SCAN_FILE = 'scan.40581c31d8.bin';
const START = { offerPct: 60, floorPct: 85, feePct: 2.6, feeFixed: .15, tradePct: 80, lists: [] };
let set = { ...START, ...local.get('set', {}) }, tab = local.get('tab', 'sell'), cat = null, meta = null, priceState = 'loading', sheet = null, fresh = null;
let cart = local.get('cart', { lines: [], agreed: '' }), finds = { sell: '', stock: '' }, shown = 60;
const phone = /iPhone|iPod|iPad/.test(navigator.userAgent), installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* ---------- cards and values ---------- */
const cardOf = it => it.cid ? cat?.byId.get(it.cid) : null;
const numberOf = c => c.num ? c.num + (c.set.o ? '/' + c.set.o : '') : '';
const valueOf = it => { const v = worth(cardOf(it), it.fin, it.cond || 'Near Mint', it.manual ?? null).v; return v == null ? null : L.round(v); };
const low = it => L.lowest(it, valueOf(it), set.floorPct);
const about = it => [it.set, it.num, it.fin, it.cond].filter(Boolean).join(', ');
const mainOf = c => c.vars[cat.variant(c)]?.label || '';
const fromCard = (c, fin) => ({ cid: c.id, name: c.name, num: numberOf(c), set: c.set.n, fin: fin || mainOf(c), cond: 'Near Mint', manual: null });
/* Pictures come from TCGdex, a free card database. The service worker keeps each one that has been shown. */
const pic = (c, big) => { const at = c && !c.sealed && !meta.nopic.has(c.id) && meta.pics[c.set.id]; return at ? `<img class="card${big ? ' large' : ''}" alt="" crossorigin="anonymous" loading="lazy" width="63" height="88" src="https://assets.tcgdex.net/en/${esc(at + '/' + encodeURIComponent(c.id.slice(c.set.id.length + 1)))}/low.webp">` : big ? '' : '<span class="card"></span>'; };
document.addEventListener('error', e => { if (e.target.matches?.('img.card')) e.target.classList.add('gone'); }, true);
const showNow = () => D.shows.find(s => !s.end);
function lookup(q, max = 30) {
  if (!cat || q.trim().length < 2) return [];
  const { list } = cat.find(q, max); if (list.length) return list;
  const m = q.match(/[a-z]*\d+[a-z]?\s*\/\s*[a-z]*\d+/i); return m ? cat.search(m[0], max) : [];      // text scanned with the camera brings extra words
}
const inStock = q => { const w = CardMatch.plain(q).split(' ').filter(Boolean); return D.items.filter(it => { const t = CardMatch.plain([it.name, it.num, it.set, it.fin, it.cond, it.loc, it.note].join(' ')); return w.every(x => t.includes(x)); }); };

/* ---------- messages and saving ---------- */
let timer;
function say(text, undo) { $('toast').firstElementChild.textContent = text; $('undo').hidden = !undo; $('undo').onclick = () => { $('toast').hidden = true; undo(); }; $('toast').hidden = false; clearTimeout(timer); timer = setTimeout(() => $('toast').hidden = true, undo ? 9000 : 4500); 
  ($('dlg').open ? $('dlg') : document.body).append($('toast')); }
let busy = false;
async function save(ops, text, undo) {
  if (busy) return false; busy = true;
  try { await Data.write(ops); local.set('changes', local.get('changes', 0) + 1); draw(); if (text) say(text, undo); return true; }
  catch { say('Not saved. Your phone may be out of space. Try again.'); return false; } finally { busy = false; }
}
const keepCart = () => local.set('cart', cart);

/* ---------- sell ---------- */
const lineItem = l => l.item ? D.items.find(x => x.id === l.item) : null;
const lineTotal = l => (amount(l.price) ?? 0) * l.qty;
const listed = () => L.round(cart.lines.reduce((s, l) => s + lineTotal(l), 0));
const due = () => blank(cart.agreed) ? listed() : amount(cart.agreed);
function cartLow() { let v = 0, unknown = 0; for (const l of cart.lines) { const it = lineItem(l), f = it ? low(it).v : null; if (f == null) unknown += l.qty; else v += f * l.qty; } return { v: L.round(v), unknown }; }
function addToCart(it) {
  const old = cart.lines.find(l => l.item === it.id);
  if (old) { if (old.qty >= it.qty) return say(`You only have ${it.qty} in stock.`); old.qty++; }
  else { const p = it.ask ?? valueOf(it); cart.lines.push({ item: it.id, name: it.name, about: about(it), qty: 1, price: p == null ? '' : p.toFixed(2) }); }
  cart.agreed = ''; keepCart(); finds.sell = ''; draw(); say(`${it.name} added to the sale.`);
}
function viewSell() {
  const s = showNow(), q = finds.sell;
  cart.lines = cart.lines.filter(l => !l.item || lineItem(l)); for (const l of cart.lines) { const it = lineItem(l); if (it) l.qty = Math.min(l.qty, it.qty); }
  const lines = cart.lines.map((l, i) => { const it = lineItem(l), f = it ? low(it).v : null; return `<li><div><h3>${esc(l.name)}</h3><p>${esc(l.about || 'Not from your stock')}</p></div><button data-act="uncart" data-i="${i}" aria-label="Remove ${esc(l.name)}">Remove</button>
    <div class="cartline"><span class="qty"><button data-act="less" data-i="${i}" aria-label="One fewer">−</button><b>${l.qty}</b><button data-act="plus" data-i="${i}" aria-label="One more">+</button></span>
    <input data-line="${i}" inputmode="decimal" aria-label="Price each for ${esc(l.name)}" placeholder="Price each" value="${esc(l.price)}"><span class="amt"><small>Lowest</small><b>${f == null ? '–' : money(f)}</b></span></div></li>`; }).join('');
  return (s ? '' : `<div class="box"><p>No show is open, so sales won't count toward a show.</p><button data-act="open-show">Start a show</button></div>`) +
  (cart.lines.length ? `<section class="box"><h2>This sale</h2><ul class="rows">${lines}</ul>
    <label class="lab" for="agreed">Agreed price for everything<input id="agreed" inputmode="decimal" placeholder="${listed().toFixed(2)}" value="${esc(cart.agreed)}"></label>
    <div id="sale-sum"></div>
    <div class="acts pay">${['Cash', 'Card', 'Other'].map(p => `<button class="big${p === 'Cash' ? ' go' : ''}" data-act="pay" data-pay="${p}">${p}</button>`).join('')}</div>
    <div class="acts"><button data-act="clear-cart">Clear sale</button></div></section>` : '') +
  `<div class="acts" style="margin:0 0 14px"><button class="go big" data-act="scan-sell">Scan to sell</button><button class="big" data-act="trade">${tradeOn() ? 'Continue trade' : 'Trade'}</button></div>
  <section><label class="lab" for="find-sell">Find a card in your stock<input id="find-sell" type="search" autocomplete="off" autocorrect="off" placeholder="Name, set or number" value="${esc(q)}"></label>
    <ul class="rows" id="sell-hits" style="margin-top:10px"></ul><div class="acts"><button data-act="loose">Sell something not in stock</button></div></section>`;
}
function drawSellHits() {
  const l = inStock(finds.sell).sort((a, b) => (b.at || 0) - (a.at || 0)), n = 30;
  $('sell-hits').innerHTML = l.slice(0, n).map(it => { const f = low(it), v = valueOf(it); return `<li><div class="with">${pic(cardOf(it))}<div><h3>${esc(it.name)}</h3><p>${esc(about(it))}</p><p>${it.qty} in stock${it.loc ? ', ' + esc(it.loc) : ''}</p></div></div>
    <div class="amt"><b>${money(it.ask ?? v)}</b><small>Lowest ${f.v == null ? 'not set' : money(f.v)}</small></div><button class="go full" data-act="cart" data-id="${esc(it.id)}">Add to sale</button></li>`; }).join('')
    || `<li><p class="full">${D.items.length ? 'Nothing in your stock matches.' : 'Your stock is empty. Add cards under Stock, or sell something not in stock.'}</p></li>`;
  if (l.length > n) $('sell-hits').insertAdjacentHTML('beforeend', `<li><p class="full">${l.length - n} more. Type to narrow the list.</p></li>`);
}
function drawSum() {
  if (!$('sale-sum')) return; const t = due(), f = cartLow(), under = t != null && f.v > 0 && !f.unknown && t < f.v;
  $('sale-sum').innerHTML = t == null ? '<p class="bad">Enter an amount such as 12.50.</p>' : `<div class="figs" style="margin-top:12px"><div class="lead"><span>Total</span><b>${money(t)}</b></div></div>` +
    (under ? `<p class="bad">${money(f.v - t)} under your lowest price of ${money(f.v)}.</p>` : f.v ? `<p class="q">Your lowest is ${money(f.v)}${f.unknown ? ` for the cards that have one` : ''}.</p>` : '');
}
async function pay(kind) {
  if (busy || !cart.lines.length) return;
  const t = due(); if (t == null) return say('Check the agreed price.');
  if (blank(cart.agreed)) { const bad = cart.lines.find(l => amount(l.price) == null); if (bad) return say(`Enter a price for ${bad.name}.`); }
  const amts = L.split(t, cart.lines.map(lineTotal)), ops = [], lines = cart.lines.map((l, i) => {
    const it = lineItem(l); if (it) ops.push(it.qty > l.qty ? ['put', 'items', { ...it, qty: it.qty - l.qty }] : ['del', 'items', it.id]);
    return { item: it?.id || null, name: l.name, about: l.about || '', qty: l.qty, amt: amts[i], cost: it ? it.cost : l.cost ?? null, snap: it ? { ...it } : null }; });
  const sale = { id: Data.id(), at: Date.now(), date: day(), show: showNow()?.id || null, pay: kind, fee: L.cardFee(t, kind, set), lines };
  const old = cart; cart = { lines: [], agreed: '' };
  if (await save([...ops, ['put', 'sales', sale]], `${money(t)} ${kind === 'Other' ? '' : kind.toLowerCase() + ' '}sale recorded.`, () => unsell(sale.id))) keepCart(); else { cart = old; draw(); }
}
function unsell(id) {
  const s = D.sales.find(x => x.id === id); if (!s) return; if (s.trade) return untrade(s);
  const back = new Map();
  for (const l of s.lines) if (l.snap) { const now = back.get(l.item) || D.items.find(x => x.id === l.item); back.set(l.item, now ? { ...now, qty: now.qty + l.qty } : { ...l.snap, qty: l.qty }); }
  return save([...[...back.values()].map(v => ['put', 'items', v]), ['del', 'sales', id]], back.size ? 'Sale removed. The cards are back in stock.' : 'Sale removed.');
}

/* ---------- trades ---------- */
const newTrade = () => ({ give: [], get: [], pct: set.tradePct, cash: '', way: 'in', pay: 'Cash', note: '' });
let trade = local.get('trade', null) || newTrade();              // kept until it is saved or cleared, so closing the app loses nothing
const tradeOn = () => trade.give.length + trade.get.length > 0, keepTrade = () => local.set('trade', trade);
function tradeSums() {
  const f = trade, gave = f.give.reduce((a, l) => a + (amount(l.price) ?? 0) * l.qty, 0), got = f.get.reduce((a, c) => a + (valueOf(c) ?? 0) * c.qty, 0), credit = got * (amount(f.pct) ?? 0) / 100, cash = (amount(f.cash) || 0) * (f.way === 'in' ? 1 : -1);
  return { gave: L.round(gave), got: L.round(got), credit: L.round(credit), even: L.round(gave - credit), cash, ahead: L.round(got + cash - gave) };
}
function tradeSheet() {
  const f = trade;
  f.give = f.give.filter(l => !l.item || lineItem(l)); for (const l of f.give) { const it = lineItem(l); if (it) l.qty = Math.min(l.qty, it.qty); }
  return head('Trade', 'This is kept if you close it, until you save or clear it.') + `<section><h2>You give</h2><ul class="rows">${f.give.map((l, i) => { const it = lineItem(l); return `<li><div class="with">${pic(cardOf(it || l))}<div><h3>${esc(l.name)}</h3><p>${esc(l.about || 'Not from your stock')}</p></div></div><button data-act="ungive" data-i="${i}" aria-label="Remove ${esc(l.name)}">Remove</button>
      <div class="full form"><label>How many${it ? ` of ${it.qty}` : ''}<input data-give="${i}" data-k="qty" type="number" inputmode="numeric" min="1" max="${it ? it.qty : 99}" value="${l.qty}"></label><label>Your price each<input data-give="${i}" data-k="price" inputmode="decimal" value="${esc(l.price)}"></label></div></li>`; }).join('')}</ul><div class="acts"><button class="go" data-act="scan-give">Scan</button><button data-act="find-give">Pick from stock</button></div></section>
    <section><h2>You get</h2><ul class="rows">${f.get.map((c, i) => `<li><div class="with">${pic(cardOf(c))}<div><h3>${esc(c.name)}</h3><p>${esc([c.set, c.num, c.fin].filter(Boolean).join(', '))}</p></div></div><div class="amt"><b>${money(valueOf(c) == null ? null : valueOf(c) * c.qty)}</b></div>
      <div class="full cartline"><select data-get="${i}" data-k="cond" aria-label="Condition of ${esc(c.name)}">${options(CONDITIONS, c.cond)}</select><input data-get="${i}" data-k="qty" type="number" inputmode="numeric" min="1" value="${c.qty}" aria-label="How many ${esc(c.name)}"><button data-act="unget" data-i="${i}">Remove</button></div></li>`).join('')}</ul><div class="acts"><button class="go" data-act="scan-get">Scan</button><button data-act="find-get">Add by name</button></div></section>
    <div class="form"><label class="full">Credit you give on their cards, % of value<input data-t="pct" inputmode="decimal" value="${esc(f.pct)}"></label></div>
    <div class="box" id="trade-sum" style="margin:14px 0"></div>
    <div class="chips" role="group" aria-label="Who adds cash"><button data-act="way" data-k="in" aria-pressed="${f.way === 'in'}">They pay you</button><button data-act="way" data-k="out" aria-pressed="${f.way === 'out'}">You pay them</button></div>
    <div class="form" style="margin-top:10px"><label>Cash added<input data-t="cash" inputmode="decimal" placeholder="0.00" value="${esc(f.cash)}"></label><label>Paid with<select data-t="pay">${options(['Cash', 'Other'], f.pay)}</select></label><label class="full">Note<textarea data-t="note">${esc(f.note)}</textarea></label></div>
    <p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-trade">Save trade</button><button data-act="clear-trade">Clear</button></div>`;
}
function tradeSum() {
  const el = $('trade-sum'); if (!el) return; const t = tradeSums(), un = trade.get.filter(c => valueOf(c) == null).length, x = Math.abs(t.even);
  el.innerHTML = `<div class="figs"><div><span>Your cards</span><b>${money(t.gave)}</b></div><div><span>Credit for theirs</span><b>${money(t.credit)}</b></div></div><p style="margin:10px 0 0"><b>${x < .01 ? 'Even trade.' : t.even > 0 ? `They should add ${money(x)}.` : `You would owe ${money(x)}.`}</b> <button data-act="use-even" class="small">Use this</button></p>
    <p class="q" style="margin:8px 0 0">With the cash below, you come out ${t.ahead < 0 ? money(-t.ahead) + ' behind' : money(t.ahead) + ' ahead'} at market value.${un ? ` ${plural(un, 'card')} coming in has no price.` : ''}</p>`;
}
async function saveTrade(b) {
  const f = trade; if (!f.give.length) return complain('Add the cards you give. If you give only money, log it under Offers.'); if (!f.get.length) return complain('Add the cards you get. If you get only money, record a sale.');
  const bad = f.give.find(l => amount(l.price) == null); if (bad) return complain(`Enter your price for ${bad.name}.`); if (!blank(f.cash) && amount(f.cash) == null) return complain('Cash needs to be an amount such as 20.');
  const id = Data.id(), t = tradeSums(), ops = [], lines = f.give.map(l => { const it = lineItem(l); return { item: it?.id || null, name: l.name, about: l.about || '', qty: l.qty, amt: 0, worth: amount(l.price), cost: it ? it.cost : null, snap: it ? { ...it } : null }; });
  for (const l of lines) if (l.snap) ops.push(l.snap.qty > l.qty ? ['put', 'items', { ...l.snap, qty: l.snap.qty - l.qty }] : ['del', 'items', l.item]);
  const { gain, costs } = L.tradeCosts(lines, t.cash, f.get.map(c => (valueOf(c) || 0) * c.qty));
  const got = f.get.map((c, i) => ({ ...c, id: Data.id(), cost: costs[i] == null ? null : Math.round(costs[i] / c.qty * 1e4) / 1e4, ask: null, floor: null, loc: '', src: 'Trade', note: '', star: false, lists: [], got: day(), at: Date.now(), trade: id }));
  for (const g of got) ops.push(['put', 'items', g]);
  ops.push(['put', 'sales', { id, at: Date.now(), date: day(), show: showNow()?.id || null, trade: true, pay: f.pay, fee: 0, cash: t.cash, gain, lines, got: got.map(g => ({ item: g.id, name: g.name, about: about(g), qty: g.qty, worth: valueOf(g), cost: g.cost })), note: f.note }]);
  const old = trade; trade = newTrade(); b.disabled = true;
  if (await save(ops, 'Trade saved. Your stock is updated.', () => unsell(id))) { keepTrade(); closeSheet(); draw(); } else { trade = old; b.disabled = false; }
}
function untrade(s) {
  const items = s.got.map(g => D.items.find(i => i.id === g.item)); if (items.some((it, i) => !it || it.qty !== s.got[i].qty)) return say('Some cards from this trade have already left your stock, so it can\'t be undone.');
  const back = new Map(); for (const l of s.lines) if (l.snap) { const now = back.get(l.item) || D.items.find(x => x.id === l.item); back.set(l.item, now ? { ...now, qty: now.qty + l.qty } : { ...l.snap, qty: l.qty }); }
  return save([...items.map(i => ['del', 'items', i.id]), ...[...back.values()].map(v => ['put', 'items', v]), ['del', 'sales', s.id]], 'Trade undone. Your cards are back in stock.');
}
function giveCard(it) {
  const old = trade.give.find(l => l.item === it.id); if (old) { if (old.qty >= it.qty) return say(`You only have ${it.qty} in stock.`), false; old.qty++; }
  else { const p = it.ask ?? valueOf(it); trade.give.push({ item: it.id, cid: it.cid, name: it.name, about: about(it), qty: 1, price: p == null ? '' : p.toFixed(2) }); }
  keepTrade(); return true;
}
/* cards from his stock, for a sale or a trade */
const ownRows = (l, to) => l.map(it => `<li><div class="with">${pic(cardOf(it))}<div><h3>${esc(it.name)}</h3><p>${esc(about(it))}</p><p>${it.qty} in stock${it.loc ? ', ' + esc(it.loc) : ''}</p></div></div><div class="amt"><b>${money(it.ask ?? valueOf(it))}</b><small>Lowest ${low(it).v == null ? 'not set' : money(low(it).v)}</small></div><button class="go full" data-act="own-pick" data-id="${esc(it.id)}">${to === 'give' ? 'Add to trade' : 'Add to sale'}</button></li>`).join('');
const ownSheet = f => head('Pick from stock') + `<input id="own-q" type="search" autocomplete="off" autocorrect="off" placeholder="Name, set or number" aria-label="Card in your stock" value="${esc(f.q)}"><ul class="rows" id="own-hits" style="margin-top:10px"></ul>`;
const drawOwn = () => { $('own-hits').innerHTML = ownRows(inStock(sheet.f.q).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 40), sheet.f.to) || '<li><p class="full">Nothing in your stock matches.</p></li>'; };

/* ---------- offers ---------- */
const RESULT = { open: 'Waiting', yes: 'Accepted', no: 'Declined' };
const offerValue = o => o.cards.length ? L.round(o.cards.reduce((s, c) => s + (valueOf(c) || 0) * c.qty, 0)) : amount(o.typed);
function viewOffers() {
  const s = L.offerStats(D.offers), list = [...D.offers].sort((a, b) => b.at - a.at);
  return `<button class="go big wide" data-act="new-offer">Log an offer</button>` +
  (D.offers.length ? `<section class="box" style="margin-top:16px"><div class="figs"><div class="lead"><span>${s.done ? `Accepted, of ${plural(s.done, 'answered offer')}` : 'No answers yet'}</span><b>${s.done ? Math.round(s.yes / s.done * 100) + '%' : '–'}</b></div>
    <div><span>Sellers asked, on average</span><b>${s.asked == null ? '–' : Math.round(s.asked) + '%'}</b></div><div><span>You paid, on average</span><b>${s.paid == null ? '–' : Math.round(s.paid) + '%'}</b></div></div>
    <p class="q" style="margin-top:8px">Shares of market value.${s.done < 20 ? ` Too few answers to rely on yet: ${s.done} of a suggested 20.` : ''}</p>
    ${s.done ? '<h3>Accepted at each offer level</h3>' + s.bands.map(b => `<div class="bar"><span>${b.label}</span><i style="--w:${b.n ? b.yes / b.n * 100 : 0}%"></i><span>${b.n ? `${b.yes} of ${b.n}` : 'None'}</span></div>`).join('') : ''}</section>` : '<p class="q" style="margin-top:14px">Log every collection you make an offer on, including the ones you don\'t get. After about 20 answers this page shows how much sellers near you accept.</p>') +
  `<ul class="rows">${list.slice(0, shown).map(o => `<li><div><button class="name" data-act="offer" data-id="${esc(o.id)}">${esc(o.who || 'Offer')}</button><p>${esc([nice(o.date), o.where, o.cards.length ? plural(o.cards.reduce((n, c) => n + c.qty, 0), 'card') : ''].filter(Boolean).join(', '))}</p><p><span class="tag ${o.result}">${RESULT[o.result]}</span>${o.why ? ' ' + esc(o.why) : ''}</p></div>
    <div class="amt"><b>${money(o.result === 'yes' ? o.paid : o.offer)}</b><small>${pctOf(o.result === 'yes' ? o.paid : o.offer, o.value)} of ${money(o.value)}</small>${o.ask == null ? '' : `<small>Asked ${money(o.ask)}</small>`}</div></li>`).join('')}</ul>${list.length > shown ? '<button class="wide" data-act="more">Show more</button>' : ''}`;
}
const WHERES = ['Card show', 'Facebook', 'Craigslist or OfferUp', 'Friend or family', 'Garage sale', 'Other'], WHYS = ['Wanted more', 'Keeping it', 'Sold elsewhere', 'No answer', 'Other'];
const newOffer = () => ({ who: '', where: showNow() ? 'Card show' : local.get('where', 'Card show'), cards: [], typed: '', ask: '', offer: '', result: 'open', paid: '', pay: 'Cash', why: '', note: '', stock: true });
function offerSheet(f) {
  const done = f.stocked, v = offerValue(f);
  return head(f.id ? 'Offer' : 'Log an offer', done ? 'These cards are in your stock, so the deal itself is locked. You can still change the note.' : '') +
  `<fieldset ${done ? 'disabled' : ''} style="border:0;padding:0;margin:0"><section><h2>Cards</h2><ul class="rows">${f.cards.map((c, i) => `<li><div class="with">${pic(cardOf(c))}<div><h3>${esc(c.name)}</h3><p>${esc([c.set, c.num, c.fin].filter(Boolean).join(', '))}</p></div></div><div class="amt"><b>${money(valueOf(c) == null ? null : valueOf(c) * c.qty)}</b></div>
      <div class="full cartline"><select data-cond="${i}" aria-label="Condition of ${esc(c.name)}">${options(CONDITIONS, c.cond)}</select><input data-qty="${i}" type="number" inputmode="numeric" min="1" value="${c.qty}" aria-label="How many ${esc(c.name)}"><button data-act="drop-card" data-i="${i}">Remove</button></div></li>`).join('')}</ul>
    <div class="acts"><button class="go" data-act="offer-scan">Scan cards</button><button data-act="offer-find">Add by name</button></div></section>
  <div class="form">${f.cards.length ? '' : field('typed', 'Market value, if you don\'t list the cards', f.typed, 'full')}
    ${field('ask', 'They asked', f.ask)}${field('offer', 'Your offer', f.offer, '', v == null ? '' : (v * set.offerPct / 100).toFixed(2))}</div>
  <p class="q" id="offer-sum" style="margin:8px 0 14px"></p>
  <div class="chips" role="group" aria-label="Answer">${Object.entries(RESULT).map(([k, t]) => `<button data-act="result" data-k="${k}" aria-pressed="${f.result === k}">${t}</button>`).join('')}</div>
  <div class="form" style="margin-top:12px">
    ${f.result === 'yes' ? field('paid', 'You paid', f.paid, '', String(f.offer || '')) + `<label>Paid with<select data-f="pay">${options(['Cash', 'Other'], f.pay)}</select></label>` + (f.cards.length ? `<label class="full" style="display:flex;align-items:center;gap:10px"><input type="checkbox" data-f="stock" style="width:22px;min-height:22px" ${f.stock ? 'checked' : ''}>Add these cards to my stock</label>` : '') : ''}
    ${f.result === 'no' ? `<label class="full">Why, if they said<select data-f="why"><option value="">Not said</option>${options(WHYS, f.why)}</select></label>` : ''}
    <label>Where<select data-f="where">${options(WHERES, f.where)}</select></label><label>Label<input data-f="who" autocomplete="off" placeholder="Binder, blue shirt" value="${esc(f.who)}"></label></div></fieldset>
  <div class="form" style="margin-top:10px"><label class="full">Note<textarea data-f="note">${esc(f.note)}</textarea></label></div>
  <p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-offer">Save</button>${f.id ? '<button data-act="del-offer">Delete</button>' : ''}</div>`;
}
function offerSum() { const f = sheet.f, el = $('offer-sum'); if (!el) return; const v = offerValue(f), un = f.cards.filter(c => valueOf(c) == null).length, a = amount(f.ask), o = amount(f.offer);
  el.textContent = v == null ? 'Add cards or a market value to see percentages.' : [`Market value ${money(v)}${un ? `, with ${plural(un, 'card')} not priced` : ''}.`, a == null ? '' : `They asked ${pctOf(a, v)}.`, o == null ? `${set.offerPct}% would be ${money(v * set.offerPct / 100)}.` : `Your offer is ${pctOf(o, v)}.`].filter(Boolean).join(' ');
  const i = document.querySelector('#dlg [data-f=offer]'); if (i && v != null) i.placeholder = (v * set.offerPct / 100).toFixed(2); }
async function saveOffer(b) {
  const f = sheet.f, prev = D.offers.find(o => o.id === f.id);
  if (prev?.stocked) { if (await save([['put', 'offers', { ...prev, note: f.note }]], 'Saved.')) closeSheet(); return; }
  for (const [k, t] of [['typed', 'Market value'], ['ask', 'They asked'], ['offer', 'Your offer'], ['paid', 'You paid']]) if (!blank(f[k]) && amount(f[k]) == null) return complain(`${t} needs to be an amount such as 120.`);
  const same = prev && prev.typed === (f.cards.length ? '' : f.typed) && JSON.stringify(prev.cards) === JSON.stringify(f.cards);
  const value = same ? prev.value : offerValue(f), offer = amount(f.offer), yes = f.result === 'yes', paid = yes ? amount(f.paid) ?? offer : null;
  if (offer == null) return complain('Enter your offer.'); if (yes && paid == null) return complain('Enter what you paid.');
  const id = f.id || Data.id(), at = prev?.at || Date.now(), show = prev ? prev.show : showNow()?.id || null, ops = [], stocked = yes && f.stock && f.cards.length > 0;
  if (stocked) { const parts = L.split(paid, f.cards.map(c => (valueOf(c) || 0) * c.qty)); f.cards.forEach((c, i) => ops.push(['put', 'items', { ...c, id: Data.id(), cost: Math.round(parts[i] / c.qty * 1e4) / 1e4, ask: null, floor: null, loc: '', src: [f.where, f.who].filter(Boolean).join(', '), note: '', got: day(), at: Date.now(), offer: id }])); }
  // the value from the day of the offer is kept, so later price moves don't change what was learned
  ops.push(['put', 'offers', { id, at, date: prev?.date || day(at), show, who: f.who.trim(), where: f.where, cards: f.cards, typed: f.cards.length ? '' : f.typed, value, ask: amount(f.ask), offer, result: f.result, paid, pay: f.pay, why: f.result === 'no' ? f.why : '', note: f.note, stocked, paidDate: yes ? prev?.paidDate || day() : null, paidShow: yes ? (prev?.result === 'yes' ? prev.paidShow : showNow()?.id || null) : null }]);
  local.set('where', f.where); b.disabled = true;
  if (await save(ops, stocked ? `Saved. ${plural(f.cards.reduce((n, c) => n + c.qty, 0), 'card')} added to stock.` : 'Saved.')) closeSheet(); else b.disabled = false;
}
function deleteOffer(id) {
  const o = D.offers.find(x => x.id === id), mine = D.items.filter(i => i.offer === id); if (!o) return;
  if (o.stocked) return ask(`Delete this offer?`, `The cards it added stay in your stock${mine.length ? '' : ', if any are left'}.`, 'Delete offer', () => save([['del', 'offers', id]], 'Offer deleted.', () => save([['put', 'offers', o]], 'Put back.')));
  closeSheet(); save([['del', 'offers', id]], 'Offer deleted.', () => save([['put', 'offers', o]], 'Put back.'));
}

/* ---------- stock ---------- */
const NOFILTER = { sort: 'new', cond: '', set: '', kind: '', min: '', max: '', nocost: false };
const SORTS = { new: 'Newest first', high: 'Highest value', low: 'Lowest value', gain: 'Biggest gain', loss: 'Biggest loss', name: 'Name', set: 'Set' }, KINDS = { raw: 'Ungraded cards', graded: 'Graded cards', sealed: 'Sealed products' };
let filter = { ...NOFILTER }, inList = local.get('list', 'all'), picked = null;      // picked: ids ticked while selecting, or null
const listOf = id => set.lists.find(l => l.id === id), listsOn = it => (it.lists || []).map(listOf).filter(Boolean);
const saveSet = () => local.set('set', set) && (local.set('changes', local.get('changes', 0) + 1), true);
const filters = () => ['cond', 'set', 'min', 'max', 'kind'].filter(k => !blank(filter[k])).length + (filter.nocost ? 1 : 0);
const kindOf = it => cardOf(it)?.sealed ? 'sealed' : /^PSA|^Other grade/.test(it.cond) ? 'graded' : 'raw';
function stockShown() {
  const min = amount(filter.min), max = amount(filter.max), gain = it => { const v = valueOf(it); return v == null || it.cost == null ? null : v - it.cost; };
  const l = inStock(finds.stock).filter(it => (inList === 'all' || (inList === 'star' ? it.star : it.lists?.includes(inList))) && (!filter.cond || it.cond === filter.cond) && (!filter.set || it.set === filter.set) && (!filter.kind || kindOf(it) === filter.kind)
    && (min == null || (valueOf(it) ?? -1) >= min) && (max == null || (valueOf(it) ?? Infinity) <= max) && (!filter.nocost || it.cost == null));
  const by = (f, up) => (a, b) => { const x = f(a), y = f(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : up ? x - y : y - x; }, text = k => (a, b) => String(a[k] || '').localeCompare(String(b[k] || '')) || a.name.localeCompare(b.name);
  return l.sort({ new: by(i => i.at || 0), high: by(valueOf), low: by(valueOf, true), gain: by(gain), loss: by(gain, true), name: text('name'), set: text('set') }[filter.sort]);
}
function viewStock() {
  if (!['all', 'star'].includes(inList) && !listOf(inList)) inList = 'all';
  const chip = (id, t) => `<button data-act="list" data-id="${esc(id)}" aria-pressed="${inList === id}">${esc(t)}</button>`, own = listOf(inList), n = filters();
  return `<button class="go big wide" data-act="scan-stock">Scan a card</button><div class="acts"><button data-act="add-card">Add by name or number</button></div>
    <div class="chips scroll" role="group" aria-label="Stock lists">${chip('all', 'All stock')}${chip('star', '★ Starred')}${set.lists.map(l => chip(l.id, l.name)).join('')}<button data-act="new-list">+ New list</button></div>
    ${own ? `<p class="q" style="margin:0 0 6px">Cards you add now go in ${esc(own.name)}.</p><div class="acts" style="margin:0 0 12px"><button data-act="edit-list">Rename list</button><button data-act="del-list">Delete list</button></div>` : ''}
    <label class="lab" for="find-stock">Search your stock<input id="find-stock" type="search" autocomplete="off" autocorrect="off" placeholder="Name, set, number or box" value="${esc(finds.stock)}"></label>
    <div class="acts" style="margin-top:8px"><button data-act="filter">Filter and sort${n ? ` (${n})` : ''}</button>${n ? '<button data-act="clear-filter">Clear filters</button>' : ''}<button data-act="select">${picked ? 'Stop selecting' : 'Select'}</button></div>
    <div id="pickbar"></div><p class="q" id="stock-n" style="margin:10px 0 8px"></p><ul class="rows" id="stock-list"></ul>`;
}
function drawStockList() {
  const l = stockShown(), n = l.reduce((s, i) => s + i.qty, 0);
  if (picked) picked = new Set([...picked].filter(id => D.items.some(i => i.id === id)));
  $('pickbar').innerHTML = !picked ? '' : `<div class="box pick"><b>${plural(picked.size, 'entry').replace('entrys', 'entries')} selected</b><div class="acts"><button data-act="pick-all">Select all ${l.length}</button><button data-act="pick-list"${picked.size ? '' : ' disabled'}>Add to list</button>${listOf(inList) ? `<button data-act="pick-off"${picked.size ? '' : ' disabled'}>Remove from this list</button>` : ''}<button data-act="pick-star"${picked.size ? '' : ' disabled'}>Star</button></div></div>`;
  $('stock-n').textContent = D.items.length ? `${plural(n, 'card')}, ${money(l.reduce((s, i) => s + (valueOf(i) || 0) * i.qty, 0))} at market value` : 'Nothing in stock yet.';
  $('stock-list').innerHTML = l.slice(0, shown).map(it => { const f = low(it), v = valueOf(it), id = esc(it.id), on = listsOn(it).filter(x => x.id !== inList).map(x => x.name).join(', ');
    return `<li class="sw" data-row="${id}"><div class="under" inert><button data-act="star" data-id="${id}">${it.star ? 'Unstar' : 'Star'}</button><button data-act="del-row" data-id="${id}" class="del">Delete</button></div>
      <div class="face"><div class="with">${picked ? `<input type="checkbox" data-pick="${id}" aria-label="Select ${esc(it.name)}"${picked.has(it.id) ? ' checked' : ''}>` : ''}${pic(cardOf(it))}<div><button class="name" data-act="edit" data-id="${id}">${it.star ? '<span class="star" role="img" aria-label="Starred">★</span> ' : ''}${esc(it.name)}</button><p>${esc(about(it))}</p><p>${it.qty} in stock${it.loc ? ', ' + esc(it.loc) : ''}</p>${on ? `<p>In ${esc(on)}</p>` : ''}</div></div>
      <div class="amt"><b>${money(v)}</b><small>Lowest ${f.v == null ? 'not set' : money(f.v)}</small><small>${it.cost == null ? 'No cost' : 'Paid ' + money(it.cost)}</small></div></div></li>`; }).join('')
    + (l.length > shown ? '<li><button class="full" data-act="more">Show more</button></li>' : '') || (D.items.length ? '<li><p class="full">No cards here. Try another list, or clear the search and filters.</p></li>' : '');
}
const pickOne = (k, t, o, v, none) => `<label class="full">${t}<select data-f="${k}"><option value="">${none}</option>${Object.entries(o).map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
function filterSheet(f) {
  const same = l => Object.fromEntries([...new Set(l)].filter(Boolean).sort().map(x => [x, x]));
  return head('Filter and sort') + `<div class="form"><label class="full">Sort by<select data-f="sort">${Object.entries(SORTS).map(([k, t]) => `<option value="${k}"${k === f.sort ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    ${pickOne('kind', 'Type', KINDS, f.kind, 'Everything')}${pickOne('set', 'Set', same(D.items.map(i => i.set)), f.set, 'Any set')}${pickOne('cond', 'Condition', Object.fromEntries(CONDITIONS.map(c => [c, c])), f.cond, 'Any condition')}${field('min', 'Value from', f.min)}${field('max', 'Value up to', f.max)}
    <label class="full check"><input type="checkbox" data-f="nocost"${f.nocost ? ' checked' : ''}>Only cards with no cost entered</label></div><p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="use-filter">Show cards</button><button data-act="clear-filter">Clear filters</button></div>`;
}
const listSheet = f => head(f.id ? 'Rename list' : 'New list') + `<div class="form"><label class="full">List name<input data-f="name" autocomplete="off" maxlength="40" placeholder="Show binder" value="${esc(f.name)}"></label></div>${f.cards ? `<p class="q" style="margin-top:10px">${f.cards.length} selected will go in it.</p>` : ''}<p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-list">Save</button></div>`;
const intoSheet = f => head('Add to which list?') + `<div class="acts" style="flex-direction:column">${set.lists.map(l => `<button class="big" data-act="into" data-id="${esc(l.id)}">${esc(l.name)}</button>`).join('')}<button data-act="new-list">+ New list</button></div>`;
async function putInList(id, ids) {
  const old = D.items.filter(i => ids.includes(i.id) && !i.lists?.includes(id));
  if (!old.length || await save(old.map(i => ['put', 'items', { ...i, lists: [...(i.lists || []), id] }]))) { picked = null; closeSheet(); draw(); say(`${ids.length} in ${listOf(id).name}.`); }
}
function saveList() {
  const f = sheet.f, name = f.name.trim(); if (!name) return complain('Give the list a name.');
  if (set.lists.some(l => l.id !== f.id && l.name.toLowerCase() === name.toLowerCase())) return complain('You already have a list with that name.');
  const id = f.id || Data.id(), was = set; set = { ...set, lists: f.id ? set.lists.map(l => l.id === id ? { ...l, name } : l) : [...set.lists, { id, name }] };
  if (!saveSet()) { set = was; return complain('Not saved. Your phone may be out of space.'); }
  if (f.back) { f.back.f.lists = [...(f.back.f.lists || []), id]; return openSheet('item', f.back.f, f.back.back); }
  if (f.cards) return putInList(id, f.cards);
  inList = id; local.set('list', id); closeSheet(); draw(); say(f.id ? 'Renamed.' : `${name} created.`);
}
function deleteList() {
  const l = listOf(inList), n = D.items.filter(i => i.lists?.includes(l.id)).length;
  ask(`Delete ${l.name}?`, n ? 'The cards in it stay in your stock.' : 'It has no cards.', 'Delete list', () => {
    const at = set.lists.indexOf(l); set = { ...set, lists: set.lists.filter(x => x !== l) }; saveSet(); inList = 'all'; local.set('list', inList); draw();
    say(`${l.name} deleted.`, () => { set = { ...set, lists: [...set.lists.slice(0, at), l, ...set.lists.slice(at)] }; saveSet(); inList = l.id; local.set('list', inList); draw(); }); });
}
function removeItem(id) { const it = D.items.find(x => x.id === id); if (it) save([['del', 'items', id]], `${it.qty > 1 ? `All ${it.qty} of ${it.name}` : it.name} deleted.`, () => save([['put', 'items', it]], 'Put back.')); }

/* swipe a stock row left to uncover Star and Delete */
let drag = null, opened = null, slid = 0;
const slide = (row, x) => { row.querySelector('.face').style.transform = x ? `translateX(${x}px)` : ''; row.querySelector('.under').inert = x === 0; };
function shutRow() { if (opened?.isConnected) { opened.classList.remove('drag'); slide(opened, 0); } opened = null; }
document.addEventListener('pointerdown', e => {
  const row = e.target.closest?.('.sw'); if (opened && row !== opened) shutRow();
  if (!row || picked || (e.pointerType === 'mouse' && e.button)) return; if (e.target.closest('.under')) return;
  drag = { row, x: e.clientX, y: e.clientY, from: opened === row ? -row.querySelector('.under').offsetWidth : 0, on: false, id: e.pointerId };
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } if (Math.abs(dx) < 10) return; drag.on = true; drag.row.classList.add('drag'); }
  const w = drag.row.querySelector('.under').offsetWidth; drag.at = Math.max(-w - 24, Math.min(0, drag.from + dx)); slide(drag.row, drag.at);
});
const drop = e => { if (!drag || e.pointerId !== drag.id) return; const { row, on, at, from } = drag; drag = null; if (!on) return; slid = Date.now(); row.classList.remove('drag'); const w = row.querySelector('.under').offsetWidth, open = e.type === 'pointerup' && (from ? at < -w * .7 : at < -w * .3); slide(row, open ? -w : 0); opened = open ? row : null; };
document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
const field = (k, t, v, cls = '', ph = '') => `<label class="${cls}">${esc(t)}<input data-f="${k}" inputmode="decimal" autocomplete="off" placeholder="${esc(ph)}" value="${esc(v)}"></label>`;
function versions(c, now) { const have = c ? c.vars.map(v => v.label) : [], rest = ['Normal', 'Holo', 'Reverse holo', '1st Edition', 'Stamped promo'].filter(l => !have.includes(l)); if (now && !have.includes(now) && !rest.includes(now)) rest.unshift(now);
  return (c ? '' : '<option value="">Not set</option>') + (c ? c.vars.map(v => `<option value="${esc(v.label)}"${v.label === now ? ' selected' : ''}>${esc(v.label)}, ${money(v.price)}</option>`).join('') : '') + (c?.sealed ? '' : options(rest, now)); }
function itemSheet(f) {
  const c = cardOf(f);
  return head(f.id ? f.name : c ? 'Add ' + f.name : 'Add a card', f.cid ? [f.set, f.num].filter(Boolean).join(', ') : '') + pic(c, true) + `<div class="form">
    ${f.cid ? '' : `<label class="full">Card name<input data-f="name" autocomplete="off" value="${esc(f.name)}"></label><label>Set<input data-f="set" value="${esc(f.set)}"></label><label>Number<input data-f="num" value="${esc(f.num)}"></label>`}
    <label class="full">Version<select data-f="fin">${versions(c, f.fin)}</select></label><label>Condition<select data-f="cond">${options(CONDITIONS, f.cond)}</select></label>
    <label>How many<input data-f="qty" type="number" inputmode="numeric" min="1" value="${esc(f.qty)}"></label>
    ${field('cost', 'You paid, each', f.cost == null ? '' : typeof f.cost === 'number' ? f.cost.toFixed(2) : f.cost)}${field('ask', 'Price you ask', f.ask)}${field('floor', 'Lowest you\'ll take', f.floor)}${field('manual', 'Your own market value', f.manual)}
    <label class="full">Box or binder<input data-f="loc" autocomplete="off" value="${esc(f.loc)}"></label><label class="full">Note<textarea data-f="note">${esc(f.note)}</textarea></label></div>
    <div class="lab" style="margin-top:10px">Star and lists<div class="chips"><button data-act="f-star" aria-pressed="${!!f.star}">★ Star</button>${set.lists.map(l => `<button data-act="f-list" data-id="${esc(l.id)}" aria-pressed="${!!f.lists?.includes(l.id)}">${esc(l.name)}</button>`).join('')}<button data-act="new-list">+ New list</button></div></div>
    <p class="q" id="item-sum" style="margin-top:10px"></p><p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-item">${f.id ? 'Save' : 'Add to stock'}</button>${f.id ? '<button data-act="del-item">Delete</button>' : ''}</div>`;
}
function itemSum() { const f = sheet.f, el = $('item-sum'); if (!el) return; const t = { ...f, cost: amount(f.cost), floor: amount(f.floor), manual: amount(f.manual) }, v = valueOf(t), l = low(t);
  el.textContent = `Market value ${v == null ? 'unknown, so enter your own' : money(v)}. ` + (l.v == null ? '' : l.own ? '' : `If you leave the lowest price empty, it is ${money(l.v)}: ${set.floorPct}% of value, or what you paid if that is more.`);
  const s = document.querySelector('#dlg [data-f=floor]'), a = document.querySelector('#dlg [data-f=ask]'); if (s) s.placeholder = low({ ...t, floor: null }).v?.toFixed(2) || ''; if (a) a.placeholder = v?.toFixed(2) || ''; }
async function saveItem(b) {
  const f = sheet.f; if (blank(f.name)) return complain('Enter the card name.');
  for (const [k, t] of [['cost', 'You paid'], ['ask', 'Price you ask'], ['floor', 'Lowest you\'ll take'], ['manual', 'Your own market value']]) if (!blank(f[k]) && amount(f[k]) == null) return complain(`${t} needs to be an amount such as 12.50.`);
  const old = D.items.find(x => x.id === f.id); if (f.id && !old) return complain('This card is no longer in stock.');
  const sameCost = old && typeof f.cost === 'number';
  const it = { got: day(), at: Date.now(), src: '', ...f, id: f.id || Data.id(), name: f.name.trim(), qty: count(f.qty), cost: sameCost ? f.cost : amount(f.cost), ask: amount(f.ask), floor: amount(f.floor), manual: amount(f.manual), loc: f.loc.trim() };
  b.disabled = true; local.set('loc', it.loc);
  if (await save([['put', 'items', it]], f.id ? 'Saved.' : `${it.name} added.`)) { if (f.id || !sheet.back) closeSheet(); else openSheet(sheet.back, { q: '', to: 'stock' }); } else b.disabled = false;
}

/* ---------- card search ---------- */
function findSheet(f) {
  return head('Find a card', cat ? 'Type a name, a number, or both.' : 'The price list is not open, so search is off.') +
    `<input id="q" type="search" autocomplete="off" autocorrect="off" placeholder="charizard 199/165" aria-label="Card to find" value="${esc(f.q)}"><ul class="rows" id="hits" style="margin-top:10px"></ul><div class="acts"><button data-act="to-scan">Scan instead</button><button data-act="own-card">Type it in myself</button></div>`;
}
const hitRows = l => l.map(c => { const id = esc(c.id); return `<li><div class="with hit">${pic(c)}<div><h3>${esc(c.name)}</h3><p>${esc([c.set.n, numberOf(c), c.sealed ? '' : c.rarity].filter(Boolean).join(', '))}</p></div></div><span></span><div class="full acts" style="margin:4px 0 0">${c.vars.map(v => `<button data-act="pick" data-id="${id}" data-fin="${esc(v.label)}">${esc(v.label)} ${v.price == null ? '' : money(v.price)}</button>`).join('')}</div></li>`; }).join('');
function drawHits() { $('hits').innerHTML = hitRows(lookup(sheet.f.q)) || (cat && sheet.f.q.trim().length > 1 ? '<li><p class="full">No card found. Try fewer words, or the number such as 199/165.</p></li>' : ''); }
function pick(card) {
  const { to, back } = sheet.f, scan = sheet.kind === 'scan';
  if (to === 'sell' || to === 'give') {           // scanned, but not in his stock
    const v = valueOf(card), l = { item: null, cid: card.cid, name: card.name, about: [card.set, card.num, card.fin].filter(Boolean).join(', '), qty: 1, price: v == null ? '' : v.toFixed(2), cost: null };
    if (to === 'sell') { cart.lines.push(l); cart.agreed = ''; keepCart(); draw(); } else { trade.give.push(l); keepTrade(); } openSheet('scan', { to }); return say(`${card.name} added.`); }
  if (to === 'get') { const same = trade.get.find(c => c.cid && c.cid === card.cid && c.fin === card.fin && c.cond === card.cond); if (same) same.qty++; else trade.get.push({ ...card, qty: 1 }); keepTrade(); if (!scan) return openSheet('trade', {}); openSheet('scan', { to }); return say(`${card.name} added to the trade.`); }
  if (to === 'offer') { const same = back.cards.find(c => c.cid && c.cid === card.cid && c.fin === card.fin && c.cond === card.cond); if (same) same.qty++; else back.cards.push({ ...card, qty: 1 }); if (!scan) return openSheet('offer', back); openSheet('scan', { to, back }); return say(`${card.name} added to the offer.`); }
  openSheet('item', { ...card, qty: 1, cost: '', ask: '', floor: '', manual: '', loc: local.get('loc', ''), note: '', star: false, lists: listOf(inList) ? [inList] : [] }, scan ? 'scan' : 'find');
}

/* ---------- scanning ---------- */
let camera = null, scanNo = 0;
const stopCamera = () => { scanNo++; camera?.stop(); camera = null; };
function scanSheet(f) {
  const n = f.back?.cards.reduce((a, c) => a + c.qty, 0) || 0, l = (f.ids || []).map(i => cat?.byId.get(i)).filter(Boolean), sum = l => l.reduce((a, c) => a + c.qty, 0),
    done = f.to === 'stock' ? '' : `<button data-act="scan-done">Done, ${f.to === 'offer' ? plural(n, 'card') + ' in this offer' : f.to === 'sell' ? plural(sum(cart.lines), 'card') + ' in this sale' : plural(sum(trade[f.to]), 'card') + (f.to === 'give' ? ' you give' : ' you get')}</button>`;
  if (f.ids && (f.to === 'sell' || f.to === 'give')) {
    const own = f.ids.flatMap(i => D.items.filter(it => it.cid === i));
    if (own.length) return head(own.length > 1 ? 'Which one is it?' : own[0].name, f.sure ? 'In your stock. Check the version and condition.' : 'I am not sure about this one. Check that it matches your card.') + `<ul class="rows">${ownRows(own, f.to)}</ul><div class="acts"><button data-act="scan-again">Scan again</button><button data-act="scan-find">Search my stock</button>${done}</div>`;
    return head(l.length ? 'Not in your stock' : 'No match', l.length ? (f.sure ? '' : 'I am not sure about these. ') + 'You can still use it: pick the version. Its cost will be blank, so profit leaves it out.' : '') + `<ul class="rows">${hitRows(l)}</ul><div class="acts"><button data-act="scan-again">Scan again</button><button data-act="scan-find">Search my stock</button>${done}</div>`;
  }
  if (f.ids) return head(!l.length ? 'No match' : f.sure ? (l.length > 1 ? 'Which one is it?' : l[0].name) : 'Closest matches', f.sure ? 'Scanning goes by the picture only. Check that the set and number match your card, and that it is in English, then pick the version.' : 'I am not sure about these. Pick one only if the name, set and number match.') +
    `<ul class="rows">${hitRows(l)}</ul><div class="acts"><button data-act="scan-again">Scan again</button><button data-act="scan-find">Search by name</button>${done}</div>`;
  return head({ sell: 'Scan to sell', give: 'Scan cards you give', get: 'Scan cards you get' }[f.to] || 'Scan a card') + `<div class="cam"><video id="video" playsinline muted autoplay></video><i aria-hidden="true"></i></div><p id="scan-say" role="status">Starting the camera.</p>
    <div class="acts">${done}<button data-act="scan-near" id="scan-near" hidden>Show closest matches</button><button data-act="scan-photo">Use a photo</button><button data-act="scan-find">Search by name</button></div>
    <p class="q" style="margin-top:12px">Lay the card flat on a plain surface and fill the yellow frame, away from glare. Some promos and trainer kit cards can't be scanned yet, so search for those by name.</p>`;
}
const scanSay = t => { if ($('scan-say')) $('scan-say').textContent = t; };
const scanned = (f, r) => { stopCamera(); openSheet('scan', { ...f, ids: (r.sure ? r.same : r.list).slice(0, 8), sure: r.sure }); };
async function runScan() {
  const f = sheet.f, me = ++scanNo, mine = () => me === scanNo && sheet?.f === f;
  if (!cat) return scanSay('Open your price list first, under Backup.');
  try { scanSay('Getting ready.'); await Camera.start(SCAN_FILE); } catch { if (mine()) scanSay('Scanning could not load. Connect to the internet once, then try again.'); return; }
  if (!mine()) return;
  try { const c = await Camera.live($('video'), r => { camera = null; if (mine()) scanned(f, r); }); if (!mine()) return c.stop(); camera = c; scanSay('Hold the card steady inside the frame.'); }
  catch (e) { if (mine()) scanSay(e?.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this app in your phone\'s settings, or use a photo.' : 'The camera is not available here. Use a photo instead.'); return; }
  setTimeout(() => { if (mine() && camera) { $('scan-near').hidden = false; scanSay('Still looking. Try moving closer, or away from glare.'); } }, 5000);
}
async function scanPhoto(file) {
  const f = sheet?.kind === 'scan' ? sheet.f : null; if (!f) return; stopCamera(); scanSay('Reading the photo.');
  if (!cat) return scanSay('Open your price list first, under Backup.');
  try { await Camera.start(SCAN_FILE); const r = await Camera.photo(file); if (sheet?.f === f) scanned(f, r); } catch { scanSay('That photo could not be read. Try another one.'); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (camera) stopCamera(); } else if (sheet?.kind === 'scan' && !sheet.f.ids && !camera) runScan(); });

/* ---------- shows ---------- */
const showCosts = s => (s.fee || 0) + (s.costs || 0);
const salesOf = s => D.sales.filter(x => x.show === s.id), boughtAt = s => D.offers.filter(o => o.result === 'yes' && o.paidShow === s.id);
function showBox(s) {
  const t = L.totals(salesOf(s), showCosts(s)), buys = boughtAt(s), spent = buys.filter(o => o.pay === 'Cash').reduce((a, o) => a + o.paid, 0), all = buys.reduce((a, o) => a + o.paid, 0);
  return `<div class="box"><div class="figs"><div class="lead"><span>Profit</span><b class="${t.profit < 0 ? 'down' : 'up'}">${signed(t.profit)}</b></div>
    <div><span>Taken, ${plural(t.cards, 'card')}</span><b>${money(t.taken)}</b></div><div><span>Table fee and costs</span><b>${money(showCosts(s))}</b></div>
    <div><span>Cash sales</span><b>${money(t.Cash)}</b></div><div><span>Card sales</span><b>${money(t.Card)}</b></div>${t.Other ? `<div><span>Other sales</span><b>${money(t.Other)}</b></div>` : ''}
    ${t.trades ? `<div><span>Cash from ${plural(t.trades, 'trade')}</span><b>${money(t.tradeCash)}</b></div>` : ''}<div><span>Card fees, estimated</span><b>${money(t.fees)}</b></div><div><span>Spent on collections</span><b>${money(all)}</b></div><div><span>Cash you should have</span><b>${money(L.round((s.float || 0) + t.Cash + t.tradeCash - spent))}</b></div></div>
    ${t.noCost ? `<p class="q" style="margin:10px 0 0">${plural(t.noCost, 'card')} had no cost entered, so profit leaves ${t.noCost === 1 ? 'it' : 'them'} out.</p>` : ''}${all ? '<p class="q" style="margin:6px 0 0">Money spent on collections is not counted as a loss, because you still have the cards.</p>' : ''}</div>`;
}
const tradeRow = s => `<li><div><h3>Traded ${esc(s.lines.map(l => (l.qty > 1 ? l.qty + ' × ' : '') + l.name).join(', '))}</h3><p>For ${esc(s.got.map(l => (l.qty > 1 ? l.qty + ' × ' : '') + l.name).join(', '))}</p><p>${esc(nice(s.date))}, ${clock(s.at)}</p></div><div class="amt"><b>${s.cash ? signed(s.cash) : 'Even'}</b>${s.cash ? `<small>${esc(s.pay.toLowerCase())}</small>` : ''}</div><div class="full acts" style="margin:0"><button data-act="unsell" data-id="${esc(s.id)}">Undo trade</button></div></li>`;
const saleRow = s => s.trade ? tradeRow(s) : `<li><div><h3>${esc(s.lines.map(l => (l.qty > 1 ? l.qty + ' × ' : '') + l.name).join(', '))}</h3><p>${esc(nice(s.date))}, ${clock(s.at)}, ${esc(s.pay.toLowerCase())}</p></div><div class="amt"><b>${money(s.lines.reduce((a, l) => a + l.amt, 0))}</b></div><div class="full acts" style="margin:0"><button data-act="unsell" data-id="${esc(s.id)}">Undo sale</button></div></li>`;
function viewDay() {
  const s = showNow(), past = D.shows.filter(x => x.end).sort((a, b) => b.at - a.at), loose = D.sales.filter(x => !x.show), by = l => [...l].sort((a, b) => b.at - a.at);
  return (s ? `<h2>${esc(s.name)}</h2>${showBox(s)}<div class="acts" style="margin:0 0 20px"><button data-act="edit-show" data-id="${esc(s.id)}">Edit fee and costs</button><button data-act="end-show">End show</button></div><section><h2>Sales</h2>${salesOf(s).length ? `<ul class="rows">${by(salesOf(s)).map(saleRow).join('')}</ul>` : '<p class="q">No sales yet.</p>'}</section>`
    : `<button class="go big wide" data-act="open-show">Start a show</button><p class="q" style="margin-top:12px">Start one when you set up your table. Every sale after that counts toward it.</p>`) +
  (past.length ? `<section><h2>Past shows</h2><ul class="rows">${past.map(x => { const t = L.totals(salesOf(x), showCosts(x)); return `<li><div><button class="name" data-act="past" data-id="${esc(x.id)}">${esc(x.name)}</button><p>${esc(nice(x.date))}, ${plural(t.cards, 'card')} sold</p></div><div class="amt"><b class="${t.profit < 0 ? 'down' : 'up'}">${signed(t.profit)}</b><small>${money(t.taken)} taken</small></div></li>`; }).join('')}</ul></section>` : '') +
  (loose.length ? `<section><h2>Sales outside a show</h2><ul class="rows">${by(loose).slice(0, shown).map(saleRow).join('')}</ul></section>` : '');
}
const showSheet = f => head(f.id ? 'Edit show' : 'Start a show') + `<div class="form"><label class="full">Show name<input data-f="name" autocomplete="off" placeholder="Lindenwold" value="${esc(f.name)}"></label>${field('fee', 'Table fee', f.fee)}${field('costs', 'Other costs', f.costs, '', 'Gas, food, supplies')}${field('float', 'Cash you start with', f.float, 'full')}</div><p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-show">${f.id ? 'Save' : 'Start'}</button></div>`;
async function saveShow() {
  const f = sheet.f; for (const [k, t] of [['fee', 'Table fee'], ['costs', 'Other costs'], ['float', 'Starting cash']]) if (!blank(f[k]) && amount(f[k]) == null) return complain(`${t} needs to be an amount such as 60.`);
  const old = D.shows.find(x => x.id === f.id); if (!old && showNow()) return complain('A show is already open. End it first.');
  if (await save([['put', 'shows', { at: Date.now(), date: day(), end: null, ...old, id: f.id || Data.id(), name: f.name.trim() || 'Card show', fee: amount(f.fee), costs: amount(f.costs), float: amount(f.float) }]], old ? 'Saved.' : 'Show started.')) closeSheet();
}

/* ---------- backup and settings ---------- */
const CODE = () => local.get('code', '');
function viewMore() {
  const last = local.get('backup', 0), n = local.get('changes', 0);
  return `<section><h2>Backup</h2><p>Your records are only on this ${phone ? 'phone' : 'device'}. Save a backup after every show, and keep it somewhere else, such as iCloud Drive.</p><p class="q">${last ? `Last backup ${nice(day(last))}, ${clock(last)}. ${n ? plural(n, 'change') + ' since then.' : 'Nothing has changed since.'}` : 'No backup yet.'}</p>
    <button class="go big wide" data-act="backup">Save a backup</button><div class="acts"><button data-act="restore">Restore a backup</button></div></section>
  <section><h2>Spreadsheets</h2><div class="acts"><button data-act="csv" data-k="stock">Stock</button><button data-act="csv" data-k="sales">Sales</button><button data-act="csv" data-k="trades">Trades</button><button data-act="csv" data-k="offers">Offers</button></div></section>
  <section><h2>Your numbers</h2><div class="form">${[['offerPct', 'Usual offer, % of value'], ['floorPct', 'Lowest price, % of value'], ['tradePct', 'Trade credit, % of value'], ['feePct', 'Card fee, %'], ['feeFixed', 'Card fee per sale, $']].map(([k, t]) => `<label>${t}<input data-set="${k}" inputmode="decimal" value="${esc(set[k])}"></label>`).join('')}</div><p class="q" style="margin-top:8px">The card fee starts at Square's usual in-person rate. Change it to match your card reader.</p></section>
  <section><h2>Prices</h2><p class="q">${cat ? `${plural(meta.count, 'card')} and sealed products. Singles ${nice(meta.cards)}, graded ${nice(meta.graded)}, sealed ${nice(meta.sealed)}. Worn-condition values are estimates.` : priceState === 'loading' ? 'Opening the price list.' : priceState === 'missing' ? 'The price list could not load. Connect to the internet and reopen the app.' : 'Enter the price code to open the price list.'}</p>
    <label class="lab">Price code<input id="code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" value="${esc(CODE())}"></label><div class="acts"><button data-act="code">Open prices</button>${fresh ? '<button class="go" data-act="update">Update the app</button>' : ''}</div></section>`;
}
async function give(name, text, type) {           // the iPhone share sheet offers Save to Files; elsewhere it downloads
  const file = new File([text], name, { type });
  if (phone && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'), u = URL.createObjectURL(file); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return true;
}
async function backup() {
  const n = local.get('changes', 0), at = Date.now();
  if (await give(`show-table-backup-${day()}.json`, JSON.stringify({ app: 'show-table', v: 1, at, settings: set, data: Data.copy() }), 'application/json')) { local.set('backup', at); local.set('changes', Math.max(0, local.get('changes', 0) - n)); draw(); say('Backup made.'); }
}
async function restore(file) {
  let r; try { r = Data.read(await file.text()); } catch (e) { return say(e.message); }
  const c = d => `${plural(d.items.reduce((n, i) => n + i.qty, 0), 'card')} in stock, ${plural(d.sales.length, 'sale')} and ${plural(d.offers.length, 'offer')}`;
  ask('Restore this backup?', `It has ${c(r.data)}, saved ${r.at ? nice(day(r.at)) : 'on an unknown date'}. It replaces what is here now: ${c(D)}.`, 'Replace everything', async () => {
    const old = Data.copy(), oldSet = set; const put = async (d, s, t, u) => { try { await Data.replace(d); set = { ...START, ...s }; local.set('set', set); cart = { lines: [], agreed: '' }; keepCart(); draw(); say(t, u); } catch { say('Not restored. Nothing was changed.'); } };
    await put(r.data, r.settings, 'Backup restored.', () => put(old, oldSet, 'Put back as it was.')); });
}
function csv(k) {
  const cell = v => { let s = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, r = n => n == null ? '' : L.round(n), name = id => D.shows.find(s => s.id === id)?.name || '';
  const T = { stock: [['Card', 'Set', 'Number', 'Version', 'Condition', 'Quantity', 'Paid each', 'Value each', 'Asking', 'Lowest', 'Box or binder', 'Bought from', 'Bought on', 'Note', 'Starred', 'Lists'], D.items.map(i => [i.name, i.set, i.num ? '#' + i.num : '', i.fin, i.cond, i.qty, r(i.cost), r(valueOf(i)), r(i.ask), r(low(i).v), i.loc, i.src, i.got, i.note, i.star ? 'Yes' : '', listsOn(i).map(l => l.name).join('; ')])],
    sales: [['Date', 'Show', 'Card', 'Details', 'Quantity', 'Taken', 'Paid each', 'Paid by', 'Card fee for whole sale'], D.sales.filter(s => !s.trade).flatMap(s => s.lines.map((l, i) => [s.date, name(s.show), l.name, l.about, l.qty, l.amt, r(l.cost), s.pay, i ? '' : s.fee]))],
    trades: [['Date', 'Show', 'Direction', 'Card', 'Details', 'Quantity', 'Value each', 'Cost each', 'Cash for whole trade', 'Paid with', 'Note'], D.sales.filter(s => s.trade).flatMap(s => [...s.lines.map(l => ['Gave', l]), ...s.got.map(l => ['Got', l])].map(([w, l], i) => [s.date, name(s.show), w, l.name, l.about, l.qty, r(l.worth), r(l.cost), i ? '' : s.cash, s.pay, i ? '' : s.note]))],
    offers: [['Date', 'Show', 'Where', 'Label', 'Market value', 'Asked', 'Your offer', 'Answer', 'Paid', 'Reason', 'Note'], D.offers.map(o => [o.date, name(o.show), o.where, o.who, r(o.value), r(o.ask), r(o.offer), RESULT[o.result], r(o.paid), o.why, o.note])] }[k];
  give(`${k}-${day()}.csv`, '\ufeff' + [T[0], ...T[1]].map(x => x.map(cell).join(',')).join('\r\n'), 'text/csv');
}

/* ---------- the full-screen sheet ---------- */
const head = (t, s) => `<div class="dh"><div><h2 id="dlg-title">${esc(t)}</h2>${s ? `<p class="q">${esc(s)}</p>` : ''}</div><button data-act="close">Close</button></div>`;
const looseSheet = f => head('Sell something not in stock') + `<div class="form"><label class="full">What is it?<input data-f="name" autocomplete="off" value="${esc(f.name)}"></label>${field('price', 'Price', f.price)}${field('cost', 'You paid, if you know', f.cost)}</div><p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-loose">Add to sale</button></div>`;
const askSheet = f => head(f.title) + `<p>${esc(f.text)}</p><div class="acts"><button class="go big" data-act="yes">${esc(f.yes)}</button><button data-act="close">Cancel</button></div>`;
const pastSheet = f => { const s = D.shows.find(x => x.id === f.id); return s ? head(s.name, nice(s.date)) + showBox(s) + `<div class="acts" style="margin-bottom:16px"><button data-act="edit-show" data-id="${esc(s.id)}">Edit fee and costs</button>${showNow() ? '' : `<button data-act="reopen" data-id="${esc(s.id)}">Reopen</button>`}</div><ul class="rows">${salesOf(s).sort((a, b) => b.at - a.at).map(saleRow).join('')}</ul>` : ''; };
const SHEETS = { offer: offerSheet, item: itemSheet, find: findSheet, show: showSheet, loose: looseSheet, ask: askSheet, past: pastSheet, scan: scanSheet, filter: filterSheet, list: listSheet, into: intoSheet, trade: tradeSheet, 'own-stock': ownSheet };
function openSheet(kind, f, back) { stopCamera(); sheet = { kind, f, back }; drawSheet(); if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0; if (kind === 'find') $('q').focus(); if (kind === 'scan' && !f.ids) runScan(); }
function drawSheet() { const y = $('dlg').scrollTop; document.body.append($('toast')); $('dlg').innerHTML = SHEETS[sheet.kind](sheet.f); if (sheet.kind === 'offer') offerSum(); if (sheet.kind === 'item') itemSum(); if (sheet.kind === 'find') drawHits(); if (sheet.kind === 'trade') tradeSum(); if (sheet.kind === 'own-stock') drawOwn(); $('dlg').scrollTop = y; }
const closeSheet = () => { $('dlg').close(); };
const ask = (title, text, yes, run) => openSheet('ask', { title, text, yes, run });
const complain = t => { $('bad').textContent = t; $('bad').hidden = false; $('bad').scrollIntoView({ block: 'nearest' }); };
$('dlg').addEventListener('close', () => { const was = sheet?.kind; stopCamera(); sheet = null; if (was === 'trade' && tab === 'sell') draw(); document.body.append($('toast')); });

/* ---------- drawing ---------- */
const VIEWS = { sell: ['Sell', viewSell], offers: ['Offers', viewOffers], stock: ['Stock', viewStock], day: ['Shows', viewDay], more: ['Backup', viewMore] };
function banner() {
  const b = [];
  if (phone && !installed) b.push('<div class="warn"><h3>Put this on your Home Screen first</h3><p>Tap Share at the bottom of Safari, then Add to Home Screen, and use the app from its icon. Anything you enter here in Safari does not carry over to it.</p></div>');
  if (!cat && priceState === 'code' && tab !== 'more') b.push('<div class="warn"><p>Prices are locked. Enter your price code to search cards.</p><button data-tab="more">Enter code</button></div>');
  if (tab !== 'more' && local.get('changes', 0) >= 25) b.push('<div class="warn"><p>You have changes that are not backed up.</p><button data-act="backup">Save a backup</button></div>');
  return b.join('');
}
function draw() {
  if (!VIEWS[tab]) tab = 'sell'; const s = showNow(), at = document.activeElement?.id, focus = at && ['find-sell', 'find-stock'].includes(at) ? at : '';
  $('title').textContent = VIEWS[tab][0]; $('sub').textContent = s ? `${s.name}: ${money(L.totals(salesOf(s)).taken)} taken` : '';
  $('banner').innerHTML = banner(); $('view').innerHTML = VIEWS[tab][1]();
  for (const k in VIEWS) k === tab ? $('nav-' + k).setAttribute('aria-current', 'page') : $('nav-' + k).removeAttribute('aria-current');
  if (tab === 'sell') { drawSellHits(); drawSum(); } if (tab === 'stock') drawStockList(); if (focus) $(focus)?.focus();
  if (sheet?.kind === 'past') drawSheet();
}
function go(t) { tab = t; picked = null; local.set('tab', t); shown = 60; draw(); scrollTo(0, 0); }

/* ---------- presses ---------- */
const ACTS = {
  close() { const f = sheet?.f; if (sheet?.kind === 'list' && f.back) return openSheet('item', f.back.f, f.back.back); if (f?.to === 'give' || f?.to === 'get') return openSheet('trade', {}); if (f?.to === 'offer' || sheet?.kind === 'own') return openSheet('offer', f.back); closeSheet(); }, more() { shown += 60; draw(); },
  cart: b => addToCart(D.items.find(x => x.id === b.dataset.id)),
  uncart(b) { cart.lines.splice(+b.dataset.i, 1); cart.agreed = ''; keepCart(); draw(); },
  less(b) { const l = cart.lines[+b.dataset.i]; if (l.qty > 1) l.qty--; else cart.lines.splice(+b.dataset.i, 1); cart.agreed = ''; keepCart(); draw(); },
  plus(b) { const l = cart.lines[+b.dataset.i], it = lineItem(l); if (it && l.qty >= it.qty) return say(`You only have ${it.qty} in stock.`); l.qty++; cart.agreed = ''; keepCart(); draw(); },
  'clear-cart'() { const old = cart; cart = { lines: [], agreed: '' }; keepCart(); draw(); say('Sale cleared.', () => { cart = old; keepCart(); draw(); }); },
  pay: b => pay(b.dataset.pay), unsell: b => unsell(b.dataset.id),
  loose: () => openSheet('loose', { name: '', price: '', cost: '' }),
  'save-loose'() { const f = sheet.f; if (blank(f.name)) return complain('Say what it is.'); if (amount(f.price) == null) return complain('Enter the price, such as 12.50.'); if (!blank(f.cost) && amount(f.cost) == null) return complain('What you paid needs to be an amount.');
    cart.lines.push({ item: null, name: f.name.trim(), about: '', qty: 1, price: amount(f.price).toFixed(2), cost: amount(f.cost) }); cart.agreed = ''; keepCart(); closeSheet(); draw(); },
  'new-offer': () => openSheet('offer', newOffer()),
  offer(b) { const o = D.offers.find(x => x.id === b.dataset.id), s = v => v ?? ''; openSheet('offer', { ...JSON.parse(JSON.stringify(o)), ask: s(o.ask), offer: s(o.offer), paid: s(o.paid), stock: true }); },
  'offer-find': () => openSheet('find', { q: '', to: 'offer', back: sheet.f }),
  'drop-card'(b) { sheet.f.cards.splice(+b.dataset.i, 1); drawSheet(); },
  result(b) { sheet.f.result = b.dataset.k; drawSheet(); },
  'save-offer': saveOffer, 'del-offer': () => deleteOffer(sheet.f.id),
  'scan-stock': () => openSheet('scan', { to: 'stock' }), 'offer-scan': () => openSheet('scan', { to: 'offer', back: sheet.f }),
  'to-scan'() { const { to, back } = sheet.f; openSheet('scan', { to, back }); }, 'scan-again'() { const { to, back } = sheet.f; openSheet('scan', { to, back }); },
  'scan-find'() { const { to, back } = sheet.f; if (to === 'sell' || to === 'give') return openSheet('own-stock', { q: '', to }); openSheet('find', { q: '', to, back }); }, 'scan-done'() { const { to, back } = sheet.f; if (to === 'offer') openSheet('offer', back); else if (to === 'sell') { closeSheet(); draw(); scrollTo(0, 0); } else openSheet('trade', {}); },
  'scan-sell': () => openSheet('scan', { to: 'sell' }), 'scan-give': () => openSheet('scan', { to: 'give' }), 'scan-get': () => openSheet('scan', { to: 'get' }),
  trade() { if (!tradeOn()) trade = newTrade(); openSheet('trade', {}); }, 'find-give': () => openSheet('own-stock', { q: '', to: 'give' }), 'find-get': () => openSheet('find', { q: '', to: 'get' }),
  'own-pick'(b) { const { to, ids } = sheet.f, scan = sheet.kind === 'scan', it = D.items.find(x => x.id === b.dataset.id); if (!it) return;
    if (to === 'sell') { addToCart(it); if (scan) openSheet('scan', { to }); else closeSheet(); return; }
    const ok = giveCard(it); if (!ok) return; if (scan) { openSheet('scan', { to }); say(`${it.name} added to the trade.`); } else openSheet('trade', {}); },
  ungive(b) { trade.give.splice(+b.dataset.i, 1); keepTrade(); drawSheet(); }, unget(b) { trade.get.splice(+b.dataset.i, 1); keepTrade(); drawSheet(); },
  way(b) { trade.way = b.dataset.k; keepTrade(); drawSheet(); }, 'use-even'() { const t = tradeSums(); trade.way = t.even < 0 ? 'out' : 'in'; trade.cash = Math.abs(t.even).toFixed(2); keepTrade(); drawSheet(); },
  'save-trade': saveTrade, 'clear-trade'() { const old = trade; trade = newTrade(); keepTrade(); closeSheet(); draw(); say('Trade cleared.', () => { trade = old; keepTrade(); draw(); }); },
  'scan-near'() { const r = camera?.latest(); if (r) scanned(sheet.f, { ...r, sure: false }); }, 'scan-photo': () => $('photo-file').click(),
  'add-card': () => openSheet('find', { q: '', to: 'stock' }),
  pick(b) { pick(fromCard(cat.byId.get(b.dataset.id), b.dataset.fin)); },
  'own-card'() { if (sheet.f.to !== 'offer' && sheet.f.to !== 'get') return pick({ cid: '', name: sheet.f.q, num: '', set: '', fin: '', cond: 'Near Mint', manual: null }); openSheet('own', { name: sheet.f.q, value: '', to: sheet.f.to, back: sheet.f.back }); },
  'save-own'() { const f = sheet.f, v = amount(f.value); if (blank(f.name)) return complain('Enter the card name.'); if (v == null) return complain('Enter its market value, such as 25.'); const c = { cid: '', name: f.name.trim(), num: '', set: '', fin: '', cond: 'Near Mint', manual: v, qty: 1 }; if (f.to === 'get') { trade.get.push(c); keepTrade(); return openSheet('trade', {}); } f.back.cards.push(c); openSheet('offer', f.back); },
  edit(b) { const it = D.items.find(x => x.id === b.dataset.id); if (it) openSheet('item', { ...it, ask: it.ask ?? '', floor: it.floor ?? '', manual: it.manual ?? '' }); },
  'save-item': saveItem,
  'del-item'() { const { id } = sheet.f; closeSheet(); removeItem(id); }, 'del-row': b => removeItem(b.dataset.id),
  star(b) { const it = D.items.find(x => x.id === b.dataset.id); if (it) save([['put', 'items', { ...it, star: !it.star }]], it.star ? 'Star removed.' : `${it.name} starred.`); },
  'f-star'() { sheet.f.star = !sheet.f.star; drawSheet(); }, 'f-list'(b) { const l = sheet.f.lists || [], id = b.dataset.id; sheet.f.lists = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; drawSheet(); },
  list(b) { inList = b.dataset.id; local.set('list', inList); shown = 60; draw(); },
  'new-list'() { openSheet('list', { name: '', back: sheet?.kind === 'item' ? { f: sheet.f, back: sheet.back } : null, cards: sheet?.kind === 'into' ? sheet.f.cards : null }); },
  'edit-list': () => openSheet('list', { ...listOf(inList) }), 'save-list': saveList, 'del-list': deleteList,
  filter: () => openSheet('filter', { ...filter }), 'clear-filter'() { filter = { ...NOFILTER, sort: filter.sort }; if (sheet) closeSheet(); draw(); },
  'use-filter'() { const f = sheet.f; for (const [k, t] of [['min', 'Value from'], ['max', 'Value up to']]) if (!blank(f[k]) && amount(f[k]) == null) return complain(`${t} needs to be an amount such as 20.`); filter = { ...f }; shown = 60; closeSheet(); draw(); },
  select() { picked = picked ? null : new Set(); draw(); }, 'pick-all'() { picked = new Set(stockShown().map(i => i.id)); drawStockList(); },
  'pick-list'() { openSheet(set.lists.length ? 'into' : 'list', { name: '', cards: [...picked] }); }, into: b => putInList(b.dataset.id, sheet.f.cards),
  async 'pick-off'() { const l = D.items.filter(i => picked.has(i.id)); if (await save(l.map(i => ['put', 'items', { ...i, lists: (i.lists || []).filter(x => x !== inList) }]), `Removed from ${listOf(inList).name}. The cards are still in your stock.`)) { picked = null; draw(); } },
  async 'pick-star'() { const l = D.items.filter(i => picked.has(i.id)); if (await save(l.map(i => ['put', 'items', { ...i, star: true }]), `${l.length} starred.`)) { picked = null; draw(); } },
  'open-show': () => openSheet('show', { name: '', fee: '', costs: '', float: '' }),
  'edit-show'(b) { const s = D.shows.find(x => x.id === b.dataset.id); openSheet('show', { ...s, fee: s.fee ?? '', costs: s.costs ?? '', float: s.float ?? '' }); },
  'save-show': saveShow,
  'end-show'() { const s = showNow(); save([['put', 'shows', { ...s, end: Date.now() }]], 'Show ended. Save a backup next.', () => showNow() ? say('Another show is open.') : save([['put', 'shows', { ...s, end: null }]], 'Show reopened.')); },
  reopen(b) { const s = D.shows.find(x => x.id === b.dataset.id); closeSheet(); if (!showNow()) save([['put', 'shows', { ...s, end: null }]], 'Show reopened.'); },
  past: b => openSheet('past', { id: b.dataset.id }),
  yes() { const run = sheet.f.run; closeSheet(); run(); },
  backup, restore: () => $('restore-file').click(), csv: b => csv(b.dataset.k),
  code() { local.set('code', Prices.clean($('code').value)); openPrices(true); },
  update() { fresh?.postMessage('use'); }
};
SHEETS.own = f => head('Type in a card') + `<div class="form"><label class="full">Card name<input data-f="name" autocomplete="off" value="${esc(f.name)}"></label>${field('value', 'Market value', f.value, 'full')}</div><p class="bad" id="bad" hidden></p><div class="acts"><button class="go big" data-act="save-own">Add</button></div>`;
document.addEventListener('click', e => { const b = e.target.closest('button'); if (Date.now() - slid < 350 && e.target.closest('.face')) return; if (opened && e.target.closest('.face')) return shutRow(); if (!b || b.disabled) return; if (b.dataset.tab) return go(b.dataset.tab); ACTS[b.dataset.act]?.(b); });
let wait;
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'find-sell') { finds.sell = t.value; drawSellHits(); } else if (t.id === 'find-stock') { finds.stock = t.value; shown = 60; drawStockList(); }
  else if (t.id === 'q') { sheet.f.q = t.value; clearTimeout(wait); wait = setTimeout(() => sheet?.kind === 'find' && drawHits(), 120); }
  else if (t.id === 'agreed') { cart.agreed = t.value; keepCart(); drawSum(); }
  else if (d.line) { cart.lines[+d.line].price = t.value; cart.agreed = ''; $('agreed').value = ''; $('agreed').placeholder = listed().toFixed(2); keepCart(); drawSum(); }
  else if (d.cond) { sheet.f.cards[+d.cond].cond = t.value; drawSheet(); } else if (d.qty) { sheet.f.cards[+d.qty].qty = count(t.value); offerSum(); }
  else if (t.id === 'own-q') { sheet.f.q = t.value; drawOwn(); }
  else if (d.t) { trade[d.t] = t.value; keepTrade(); tradeSum(); }
  else if (d.give) { const l = trade.give[+d.give], it = lineItem(l); l[d.k] = d.k === 'qty' ? Math.min(count(t.value), it ? it.qty : 9999) : t.value; keepTrade(); tradeSum(); }
  else if (d.get) { const c = trade.get[+d.get]; c[d.k] = d.k === 'qty' ? count(t.value) : t.value; keepTrade(); if (d.k === 'cond') drawSheet(); else tradeSum(); }
  else if (d.pick) { t.checked ? picked.add(d.pick) : picked.delete(d.pick); drawStockList(); document.querySelector(`[data-pick="${CSS.escape(d.pick)}"]`)?.focus(); }
  else if (d.f && sheet) { sheet.f[d.f] = t.type === 'checkbox' ? t.checked : t.value; if (sheet.kind === 'offer') offerSum(); if (sheet.kind === 'item') itemSum(); }
});
document.addEventListener('change', e => { const k = e.target.dataset.set, v = parseFloat(e.target.value);
  if (k) { if (Number.isFinite(v) && v >= 0 && v <= 100) { set[k] = v; local.set('set', set); say('Saved.'); } else say('Enter a number from 0 to 100.'); e.target.value = set[k]; }
  if (e.target.id === 'photo-file') { const f = e.target.files[0]; e.target.value = ''; if (f) scanPhoto(f); }
  if (e.target.id === 'restore-file') { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); } });

/* ---------- start ---------- */
async function openPrices(loud) {
  const code = CODE(); if (!code) { priceState = 'code'; draw(); return; }
  priceState = 'loading';
  try { const r = await fetch(PRICE_FILE); if (!r.ok) throw new Error('net'); const p = await Prices.unlock(await r.arrayBuffer(), code); meta = p.meta; meta.nopic = new Set(meta.nopic); cat = CardMatch.Catalog(p.cards, p.meta.sets); priceState = 'open'; if (loud) say('Prices are open.'); }
  catch (e) { priceState = e.code === 'wrong' ? 'code' : 'missing'; if (loud) say(e.code === 'wrong' ? 'That code did not work.' : 'The price list could not load. Check your connection.'); }
  if (sheet?.kind === 'find') drawHits(); draw();
}
async function worker() {
  if (!('serviceWorker' in navigator)) return;
  let had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
  const reg = await navigator.serviceWorker.register('sw.js'), ready = w => { if (!w || !navigator.serviceWorker.controller) return; fresh = w; if (!cart.lines.length && !sheet && performance.now() < 8000) return w.postMessage('use'); if (tab === 'more') draw(); };
  ready(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => w.state === 'installed' && ready(w)); });
}
(async () => {
  const linked = new URLSearchParams(location.hash.slice(1)).get('code'); if (linked) local.set('code', Prices.clean(linked));   // the link carries the code, and stays in the address so the Home Screen icon has it too
  try { await Data.open(draw); } catch { $('view').innerHTML = '<div class="warn"><h3>This browser cannot keep your records</h3><p>Turn off Private Browsing, then open the app again.</p></div>'; return; }
  draw(); worker().catch(() => {}); navigator.storage?.persist?.().catch(() => {});
  await openPrices();
})();
}
