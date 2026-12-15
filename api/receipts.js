// GET /api/receipts — every coin SUBTITLED has stamped: market cap when it was subtitled vs now.
const L = require("./_lib");

module.exports = async (req, res) => {
  try {
    const blobs = await L.blist("st/", 2000);
    const first = new Map();
    for (const b of blobs) {
      const m = b.pathname.match(/^st\/(\d+)_(0x[0-9a-f]{40})_(\d+)\.json$/);
      if (!m) continue;
      const t = +m[1], ca = m[2], mcap = +m[3];
      const o = first.get(ca);
      if (!o || t < o.t) first.set(ca, { ca, t, then: mcap });
    }
    const list = [...first.values()].sort((a, b) => b.t - a.t).slice(0, 90);
    const now = await L.dsTokens(list.map(x => x.ca));
    const items = list.map(x => {
      const c = now.find(n => n.ca === x.ca);
      return c ? Object.assign(x, { name: c.name, symbol: c.symbol, now: c.mcap, x: x.then ? c.mcap / x.then : 0, url: c.url }) : null;
    }).filter(Boolean);
    const best = items.filter(i => i.x >= 1).sort((a, b) => b.x - a.x).slice(0, 6);
    L.send(res, 200, { at: L.now(), count: first.size, items: items.slice(0, 30), best }, 300);
  } catch (e) {
    L.send(res, 500, { error: "receipts failed", detail: String(e && e.message || e) }, 30);
  }
};
