/* Camera and photo scanning. onFound({same: ids that share this picture, list: closest ids, sure}) */
(function (root) {
  const W = 150, H = 200, BOX = k => { const w = W * k, h = w * 88 / 63; return { x: (W - w) / 2, y: (H - h) / 2, w, h }; };
  let worker, ready, job = 0; const wait = new Map();
  function start(file) {
    return ready ||= (async () => {
      const r = await fetch(file); if (!r.ok) throw new Error('net'); const index = await r.arrayBuffer();
      await new Promise((ok, no) => {
        worker = new Worker('scan-worker.js'); worker.onerror = () => no(new Error('worker'));
        worker.onmessage = e => { if (e.data.ready) return ok(); const w = wait.get(e.data.job); wait.delete(e.data.job); if (w) e.data.error ? w[1](new Error(e.data.error)) : w[0](e.data); else if (e.data.error) no(new Error(e.data.error)); };
        worker.postMessage({ index }, [index]);
      });
    })().catch(e => { ready = null; worker?.terminate(); throw e; });
  }
  const ask = (px, boxes) => new Promise((ok, no) => { wait.set(++job, [ok, no]); worker.postMessage({ job, px, w: W, h: H, boxes }, [px.buffer]); });
  const steps = [[600, 800], [300, 400], [W, H]].map(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
  function shrink(src, sw, sh) {          // the middle 3:4 part, made smaller in steps so fine detail does not turn to noise
    const k = Math.max(3 / sw, 4 / sh), w = 3 / k, h = 4 / k; let from = src, a = [(sw - w) / 2, (sh - h) / 2, w, h];
    for (const c of steps) { const x = c.getContext('2d', { willReadFrequently: c.width === W }); x.imageSmoothingQuality = 'high'; x.drawImage(from, ...a, 0, 0, c.width, c.height); from = c; a = [0, 0, c.width, c.height]; }
    return from.getContext('2d').getImageData(0, 0, W, H).data;
  }
  async function photo(file) {
    const u = URL.createObjectURL(file), im = new Image();
    try { im.src = u; await im.decode(); return await ask(shrink(im, im.naturalWidth, im.naturalHeight), [BOX(.72), BOX(.56), BOX(.92)]); } finally { URL.revokeObjectURL(u); }
  }
  /* Watches the camera until one card is seen clearly: once with a wide lead, or twice in a row */
  async function live(video, onFound) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    let on = true, last = '', latest = null; const stop = () => { on = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
    try { video.srcObject = stream; await video.play(); } catch (e) { stop(); throw e; }
    (async () => {
      while (on) {
        if (video.videoWidth && !video.paused) {
          let r; try { r = await ask(shrink(video, video.videoWidth, video.videoHeight), [BOX(.72)]); } catch { r = null; }
          if (!on) return; if (r) { latest = r; if (r.sure && (r.gap >= .18 || last === r.same[0])) { stop(); return onFound(r); } last = r.sure ? r.same[0] : ''; }
        }
        await new Promise(ok => setTimeout(ok, 60));
      }
    })();
    return { stop, latest: () => latest };
  }
  root.Camera = { start, photo, live };
})(window);
