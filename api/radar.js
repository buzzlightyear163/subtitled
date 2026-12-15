// GET /api/radar — China's Baidu hot list matched against coins on BNB Chain, plus what four.meme is searching for.
const L = require("./_lib");
const { byTopic } = require("./_verified.js");
const en = t => t.en || byTopic[t.word] || "";

module.exports = async (req, res) => {
  try {
    const r = await L.buildRadar(req);
    const hits = r.topics.filter(t => t.hit);
    const watching = r.topics.filter(t => !t.hit && t.kw && t.kw.length).slice(0, 3);
    L.send(res, 200, {
      at: r.at,
      hits: hits.sort((a, b) => (b.hit.vol24 || 0) - (a.hit.vol24 || 0)).map(t => ({ rank: t.rank, word: t.word, en: en(t), hit: t.hit })),
      watching: watching.map(t => ({ rank: t.rank, word: t.word, en: en(t), kw: t.kw })),
      top: r.topics.slice(0, 50).map(t => ({ rank: t.rank, word: t.word, en: en(t), hit: t.hit ? { ca: t.hit.ca, symbol: t.hit.symbol } : null })),
      words: r.words,
      checked: r.topics.length,
      errors: r.errors,
      ai: { ok: L.aiState.ok, fail: L.aiState.fail, last: String(L.aiState.last || "").slice(0, 30) }
    }, 600);
  } catch (e) {
    L.send(res, 500, { error: "radar failed", detail: String(e && e.message || e) }, 30);
  }
};
