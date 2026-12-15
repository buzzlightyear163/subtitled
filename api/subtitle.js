// GET /api/subtitle?ca=0x… — one card for any BNB Chain token.
const L = require("./_lib");

module.exports = async (req, res) => {
  const ca = L.lc((req.query && req.query.ca) || "").trim();
  if (!L.isCA(ca)) return L.send(res, 400, { error: "That is not a BNB Chain contract address." }, 60);
  try {
    let coin = (await L.dsTokens([ca]))[0] || null;
    if (!coin) coin = await L.fmByCA(ca).catch(() => null);
    if (!coin) return L.send(res, 404, { error: "No token with trades found for this CA on BNB Chain yet." }, 60);
    const radar = await L.buildRadar(req, { deep: false }).catch(() => null);
    const card = await L.buildCard(req, coin, { radar, words: radar ? radar.words : [] });
    if (card.pending) card.w = "The AI subtitle did not come through this time. Try again in a few minutes.";
    L.send(res, 200, { at: L.now(), card }, card.pending ? 30 : 300);
  } catch (e) {
    L.send(res, 500, { error: "Could not subtitle this coin right now.", detail: String(e && e.message || e) }, 15);
  }
};
