/* The price list is stored locked, and opens with the price code. */
(function (root) {
  const clean = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function unlock(buf, code) {
    const enc = new TextEncoder(), b = new Uint8Array(buf);
    const base = await crypto.subtle.importKey('raw', enc.encode(clean(code)), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: 200000 }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    let gz; try { gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, key, b.slice(28)); } catch { throw Object.assign(new Error('code'), { code: 'wrong' }); }
    return JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }
  root.Prices = { unlock, clean };
})(window);
