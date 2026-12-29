/* Runs the card matching away from the screen, so the camera picture stays smooth */
importScripts('scan.js');
let S, ids;
onmessage = e => {
  const m = e.data;
  try {
    if (m.index) {
      const b = m.index, hl = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))), R = CardScan.RAW; let o = 4 + hl;
      const mean = new Float32Array(b, o, R); o += R * 4; const basis = new Float32Array(b, o, h.dims * R); o += h.dims * R * 4;
      ids = h.ids; S = CardScan.Scanner({ ...h, mean, basis, rows: new Int8Array(b, o) }); return postMessage({ ready: true });
    }
    const im = CardScan.planes(m.px, m.w, m.h); let best;
    for (const box of m.boxes) { const r = S.find(im, box); if (!best || r.score > best.score) best = r; }
    postMessage({ job: m.job, sure: best.score >= .75 && best.gap >= .08, gap: best.gap, same: best.list.slice(0, best.art).map(x => ids[x.i]), list: best.list.map(x => ids[x.i]) });
  } catch (x) { postMessage({ job: m.job, error: String(x) }); }
};
