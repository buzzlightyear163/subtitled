// GET /api/deck — today's deck: radar hits first, then the biggest Chinese coins on four.meme by 24h volume.
const L = require("./_lib");
const V = require("./_verified.js");

module.exports = async (req, res) => {
  try {
    const radar = await L.buildRadar(req);
    const picked = new Map();
    // 1) coins that match a Baidu trend, the one with the most volume first
    const hits = radar.topics.filter(t => t.hit).sort((a, b) => (b.hit.vol24 || 0) - (a.hit.vol24 || 0));
    for (const t of hits) if (!picked.has(t.hit.ca)) {
      const c = radar.pool.find(x => x.ca === t.hit.ca) || t.hit;
      picked.set(c.ca, c);
      if (picked.size >= 3) break;
    }
    // 2) a coin named after a word four.meme is searching for right now
    for (const w of radar.words.slice(0, 3)) {
      const c = radar.pool.filter(x => L.isCJK(x.name) && String(x.name).includes(w.word) && (x.mcap || 0) >= 5000).sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0))[0];
      if (c && !picked.has(c.ca)) { picked.set(c.ca, c); break; }
    }
    // 3) the biggest Chinese coins by 24h volume, one per name
    const seen = new Set([...picked.values()].map(c => c.name));
    const big = radar.pool.filter(c => L.isCJK(c.name + c.symbol) && (c.mcap || 0) >= 10000).sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0));
    for (const c of big) { if (picked.size >= 18) break; if (seen.has(c.name) || picked.has(c.ca)) continue; seen.add(c.name); picked.set(c.ca, c); }
    const coins = [...picked.values()].slice(0, 18);
    // fresh numbers for coins found only on four.meme lists
    const fresh = await L.dsTokens(coins.map(c => c.ca));
    for (const f of fresh) { const c = coins.find(x => x.ca === f.ca); if (c) Object.assign(c, { mcap: f.mcap || c.mcap, vol24: f.vol24 || c.vol24, ch24: f.ch24, url: c.url || f.url, created: c.created || f.created, src: c.src || f.src }); }
    const cards = await Promise.all(coins.map(c => L.buildCard(req, c, { radar, words: radar.words }).catch(() => null)));
    let good = cards.filter(c => c && !c.pending);
    // 4) if the AI could not read enough coins, fill up with hand-checked coins, biggest volume first
    if (good.length < 10) {
      const have = new Set(good.map(c => c.ca));
      const extra = (await L.dsTokens(Object.keys(V.byCA).filter(ca => !have.has(ca)))).filter(c => (c.mcap || 0) >= 10000).sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0)).slice(0, 10 - good.length);
      const more = await Promise.all(extra.map(c => L.buildCard(req, c, { radar, words: radar.words }).catch(() => null)));
      good = good.concat(more.filter(c => c && !c.pending));
    }
    const first = hits[0];
    L.send(res, 200, {
      at: L.now(),
      kick: first ? { rank: first.rank, ch24: first.hit.ch24, symbol: first.hit.symbol } : null,
      // a card without a subtitle never goes in the deck
      cards: good.slice(0, 10),
      errors: radar.errors
    }, 600);
  } catch (e) {
    L.send(res, 500, { error: "deck failed", detail: String(e && e.message || e) }, 30);
  }
};
