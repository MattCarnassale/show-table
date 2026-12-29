/* Everything Matt enters is kept here, in this phone's own storage (IndexedDB). Nothing is sent anywhere. */
(function (root) {
  const STORES = ['items', 'sales', 'offers', 'shows'];
  let db, bus;
  const D = { items: [], sales: [], offers: [], shows: [] };
  const done = t => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error || new Error('storage')); });
  const get = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  async function open(changed) {
    const r = indexedDB.open('show-table', 1);
    r.onupgradeneeded = () => { for (const s of STORES) r.result.createObjectStore(s, { keyPath: 'id' }); };
    db = await get(r); await load();
    if ('BroadcastChannel' in root) { bus = new BroadcastChannel('show-table'); bus.onmessage = async () => { await load(); changed(); }; }
  }
  async function load() { const t = db.transaction(STORES), all = await Promise.all(STORES.map(s => get(t.objectStore(s).getAll()))); STORES.forEach((s, i) => { D[s] = all[i]; }); }
  /* ops: [['put','items',record], ['del','sales',id]]. All of them are saved, or none is. */
  async function write(ops) {
    const t = db.transaction([...new Set(ops.map(o => o[1]))], 'readwrite'), end = done(t);
    try { for (const [op, s, v] of ops) op === 'put' ? t.objectStore(s).put(v) : t.objectStore(s).delete(v); } catch (e) { t.abort(); await end.catch(() => {}); throw e; }
    await end;
    for (const [op, s, v] of ops) { const key = op === 'put' ? v.id : v, i = D[s].findIndex(x => x.id === key); if (op === 'del') { if (i >= 0) D[s].splice(i, 1); } else if (i >= 0) D[s][i] = v; else D[s].push(v); }
    bus?.postMessage(1);
  }
  async function replace(all) {
    const t = db.transaction(STORES, 'readwrite'), end = done(t);
    for (const s of STORES) { t.objectStore(s).clear(); for (const x of all[s]) t.objectStore(s).put(x); }
    await end; await load(); bus?.postMessage(1);
  }
  const copy = () => JSON.parse(JSON.stringify(Object.fromEntries(STORES.map(s => [s, D[s]]))));
  /* A backup file, checked before it can replace anything */
  function read(text) {
    let f; try { f = JSON.parse(text); } catch { throw new Error('This is not a backup file.'); }
    if (f?.app !== 'show-table' || !f.data) throw new Error('This is not a backup from this app.');
    const num = v => v == null || Number.isFinite(v), out = {};
    for (const s of STORES) { const l = f.data[s]; if (!Array.isArray(l) || l.some(x => !x || typeof x.id !== 'string')) throw new Error('This backup is damaged.'); out[s] = l; }
    if (out.items.some(x => !Number.isInteger(x.qty) || ![x.cost, x.manual, x.floor].every(num)) || out.sales.some(x => !Array.isArray(x.lines) || x.lines.some(l => !Number.isFinite(l.amt) || !Number.isInteger(l.qty))) || out.offers.some(x => !Array.isArray(x.cards))) throw new Error('This backup is damaged.');
    return { at: f.at, settings: f.settings, data: out };
  }
  root.Data = { D, open, write, replace, copy, read, id };
})(window);
