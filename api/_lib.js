// SUBTITLED · shared server code for the Vercel functions in /api.
// Runs in Stockholm (arn1, see vercel.json): four.meme blocks some countries, and it answers from Sweden.
// Sources: four.meme public API, DexScreener, Baidu hot list. AI: Vercel AI Gateway (DeepSeek, fallback Qwen).
// Cache: Vercel Blob (translations, stamps). Everything degrades gracefully if a source is down.

const VERIFIED = require("./_verified.js");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CJK = /[㐀-鿿豈-﫿]/;
const isCJK = s => CJK.test(String(s || ""));
const isCA = s => /^0x[0-9a-fA-F]{40}$/.test(String(s || "").trim());
const lc = s => String(s || "").toLowerCase();
const now = () => Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url, opt = {}, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, Object.assign({ signal: ctl.signal }, opt));
    if (!r.ok) throw new Error(url.split("?")[0] + " " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* ---------- four.meme ---------- */
const FM = "https://four.meme/meme-api/v1/public";
const fmHeaders = { "content-type": "application/json", accept: "application/json, text/plain, */*", origin: "https://four.meme", referer: "https://four.meme/en", "user-agent": UA, "accept-language": "en-US,en;q=0.9" };
let pxCache = null;
async function fmPrices() {
  if (pxCache && now() - pxCache.t < 120000) return pxCache.px;
  const j = await getJSON(FM + "/ticker", { method: "POST", headers: fmHeaders, body: "{}" });
  const px = { USDT: 1, USD1: 1 };
  for (const t of j.data || []) px[String(t.symbol).replace(/USDT$/, "")] = +t.price;
  pxCache = { t: now(), px };
  return px;
}
function fmNorm(x, px) {
  const prog = +x.progress || 0;
  const usd = prog >= 1 || x.symbol === "USDT" ? +x.cap : (+x.cap) * (px[x.symbol] || 0);
  return {
    ca: lc(x.tokenAddress), name: x.name || x.shortName, symbol: x.shortName || x.name,
    mcap: usd || 0, vol24: +x.day1Vol || 0, vol1: +x.hourVol || 0,
    ch24: (+x.day1Increase || 0) * 100, ch1: (+x.hourIncrease || 0) * 100,
    progress: prog, holders: x.hold || 0, created: +x.createDate || 0,
    img: x.img ? "https://static.four.meme" + x.img : null, src: "four.meme",
    url: "https://four.meme/token/" + lc(x.tokenAddress)
  };
}
async function fmRanking(type, pageSize = 100) {
  const [j, px] = await Promise.all([
    getJSON(FM + "/token/ranking", { method: "POST", headers: fmHeaders, body: JSON.stringify({ type, pageSize, pageIndex: 1 }) }),
    fmPrices()
  ]);
  return (j.data || []).map(x => fmNorm(x, px));
}
async function fmByCA(ca) {
  const [j, px] = await Promise.all([
    getJSON(FM + "/token/search", { method: "POST", headers: fmHeaders, body: JSON.stringify({ pageIndex: 1, pageSize: 5, keyword: ca }) }),
    fmPrices()
  ]);
  const x = (j.data || []).find(t => lc(t.tokenAddress) === lc(ca));
  return x ? fmNorm(x, px) : null;
}
async function fmHotWords() {
  const j = await getJSON(FM + "/hot/word", { headers: fmHeaders });
  return (j.data || []).map(w => ({ word: w.word, score: +w.score || 0 }));
}

/* ---------- DexScreener (BNB Chain only) ---------- */
const DS = "https://api.dexscreener.com";
function dsNorm(p) {
  return {
    ca: lc(p.baseToken.address), name: p.baseToken.name, symbol: p.baseToken.symbol,
    mcap: p.marketCap || p.fdv || 0, vol24: (p.volume && p.volume.h24) || 0, vol1: (p.volume && p.volume.h1) || 0,
    ch24: (p.priceChange && p.priceChange.h24) || 0, ch1: (p.priceChange && p.priceChange.h1) || 0,
    liq: (p.liquidity && p.liquidity.usd) || 0, created: p.pairCreatedAt || 0, dex: p.dexId,
    img: (p.info && p.info.imageUrl) || null, src: p.dexId === "fourmeme" ? "four.meme" : p.dexId === "flapsh" ? "flap.sh" : p.dexId,
    url: p.url, socials: (p.info && p.info.socials) || []
  };
}
// one row per token: keep the pair with the most liquidity, then volume
function bestPerToken(pairs) {
  const m = new Map();
  for (const p of pairs) {
    if (!p || p.chainId !== "bsc" || !p.baseToken) continue;
    const n = dsNorm(p), o = m.get(n.ca);
    if (!o || n.liq > o.liq || (n.liq === o.liq && n.vol24 > o.vol24)) {
      if (o) { n.created = Math.min(o.created || n.created, n.created || o.created); n.vol24 = Math.max(n.vol24, o.vol24); }
      m.set(n.ca, n);
    } else { o.created = Math.min(o.created || n.created, n.created || o.created); o.vol24 = Math.max(o.vol24, n.vol24); }
  }
  return [...m.values()];
}
async function dsTokens(cas) {
  const out = [];
  for (let i = 0; i < cas.length; i += 30) {
    const chunk = cas.slice(i, i + 30);
    try { out.push(...bestPerToken(await getJSON(`${DS}/tokens/v1/bsc/${chunk.join(",")}`))); } catch (e) {}
  }
  return out;
}
async function dsSearch(q) {
  try {
    const j = await getJSON(`${DS}/latest/dex/search?q=${encodeURIComponent(q)}`);
    return bestPerToken(j.pairs || []);
  } catch (e) { return []; }
}

/* ---------- Baidu hot list ---------- */
async function baidu() {
  const j = await getJSON("https://top.baidu.com/api/board?tab=realtime", { headers: { "user-agent": UA, accept: "application/json" } });
  let list = (j.data && j.data.cards && j.data.cards[0] && j.data.cards[0].content) || [];
  if (list.length && list[0].content) list = list.flatMap(c => c.content || []);
  return list.slice(0, 50).map((x, i) => ({ rank: (typeof x.index === "number" ? x.index : i) + 1, word: x.word || x.query || "", desc: x.desc || "", score: +x.hotScore || 0 }));
}

/* ---------- matching a coin to a trend ---------- */
const STOP = new Set(["中国", "美国", "日本", "今天", "网友", "回应", "官方", "发布", "最新", "世界", "国家", "公司", "视频", "时间", "明年", "今年", "我们", "什么", "一个", "人生", "币安", "宝宝", "大家", "可以", "现在", "时候", "这个", "没有", "自己", "女子", "男子", "孩子", "记者", "专家", "全国", "市场", "经济", "发展"]);
const LATIN_STOP = new Set(["the", "coin", "token", "meme", "binance", "usdt", "with", "from"]);
function latinWords(s) { return (String(s).match(/[A-Za-z][A-Za-z0-9]{3,}/g) || []).map(lc).filter(w => !LATIN_STOP.has(w)); }
function commonCJK(name, text) {
  const runs = String(name).match(/[㐀-鿿]+/g) || [];
  let best = "";
  for (const r of runs) {
    for (let len = r.length; len >= 2 && len > best.length; len--) {
      for (let i = 0; i + len <= r.length; i++) { const sub = r.slice(i, i + len); if (text.includes(sub)) { best = sub; break; } }
    }
  }
  return best;
}
// returns the shared piece ("大肥鱼", "deepseek") or ""
function matchTopic(coin, topic) {
  const title = topic.word, text = topic.word + " " + topic.desc;
  const cjkName = (String(coin.name).match(/[㐀-鿿]+/g) || []).join("");
  const sub = commonCJK(coin.name + " " + coin.symbol, text);
  if (sub.length >= 3) return sub;
  if (sub.length === 2 && sub === cjkName && title.includes(sub) && !STOP.has(sub)) return sub;
  const tw = new Set(latinWords(title));
  for (const w of latinWords(coin.symbol + " " + coin.name)) if (tw.has(w)) return w;
  return "";
}
// phrases worth searching DexScreener for, straight from a Baidu title
function searchTerms(topic) {
  const t = [];
  for (const m of topic.word.matchAll(/[“"「『]([^”"」』]{2,12})[”"」』]/g)) if (isCJK(m[1]) || latinWords(m[1]).length) t.push(m[1].trim());
  for (const w of topic.word.match(/[A-Za-z][A-Za-z0-9]{3,}/g) || []) if (!LATIN_STOP.has(lc(w))) t.push(w);
  return t;
}

/* ---------- copies: every BNB coin that shares the name ---------- */
async function copiesFor(coin) {
  const key = (String(coin.name).match(/[㐀-鿿]+/g) || []).join("") || coin.symbol;
  if (!key || key.length < 2) return null;
  const hits = (await dsSearch(key)).filter(c => (c.name + " " + c.symbol).includes(key));
  if (!hits.find(c => c.ca === coin.ca)) hits.push(coin);
  const total = hits.reduce((s, c) => s + (c.vol24 || 0), 0);
  const oldest = hits.slice().sort((a, b) => (a.created || 9e15) - (b.created || 9e15))[0];
  const above = hits.filter(c => c.mcap >= 3000).length;
  return {
    key, count: hits.length, share: total ? (coin.vol24 || 0) / total : 0,
    oldest: oldest ? { ca: oldest.ca, created: oldest.created, mcap: oldest.mcap } : null,
    isOldest: !!oldest && oldest.ca === coin.ca, onlyAbove3k: above === 1 && coin.mcap >= 3000
  };
}

/* ---------- AI (Vercel AI Gateway) ---------- */
function aiToken(req) {
  return process.env.AI_GATEWAY_API_KEY || (req && req.headers && req.headers["x-vercel-oidc-token"]) || process.env.VERCEL_OIDC_TOKEN || "";
}
const MODELS = ["deepseek/deepseek-v4-flash", "alibaba/qwen3.7-flash"];
const aiState = { ok: 0, fail: 0, last: "" };
async function ai(req, system, user, maxTokens = 700) {
  const key = aiToken(req);
  if (!key) { aiState.fail++; aiState.last = "no ai key (oidc header: " + !!(req && req.headers && req.headers["x-vercel-oidc-token"]) + ")"; throw new Error("no ai key"); }
  let last;
  for (const model of MODELS) {
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
      let j;
      try {
        const r = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
          method: "POST", signal: ctl.signal,
          headers: { "content-type": "application/json", authorization: "Bearer " + key },
          body: JSON.stringify({ model, temperature: 0.3, max_tokens: maxTokens, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] })
        });
        if (!r.ok) throw new Error(model + " " + r.status + " " + (await r.text()).slice(0, 180));
        j = await r.json();
      } finally { clearTimeout(tm); }
      const txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      const m = String(txt || "").match(/\{[\s\S]*\}/);
      if (m) { aiState.ok++; return JSON.parse(m[0]); }
      last = new Error(model + " no json");
    } catch (e) { last = e; }
  }
  aiState.fail++; aiState.last = String(last && last.message || last).slice(0, 220);
  throw last || new Error("ai failed");
}

const SUB_SYS = `You are SUBTITLED. You explain Chinese memecoin names on BNB Chain to Western crypto traders who cannot read Chinese.
You know Chinese internet culture, slang, puns, homophones, dialects and Chinese crypto culture (Binance, CZ, He Yi, four.meme).
Rules: be accurate and plain. Never invent news, dates, people or numbers. If you are not sure where a name comes from, say what the words literally mean and that the origin is not clear, and set "confidence" to "low".
Answer with one JSON object only, with these keys:
"chinese": true if the name has Chinese characters or is an English rendering of a Chinese meme, else false.
"py": pinyin with tone marks for the Chinese characters, syllables separated by spaces; keep Latin letters as they are. Empty string if no Chinese.
"en": the English subtitle of the name, at most 5 words, title case, the way a film subtitle would say it.
"kind": "The joke", "The news" or "The meaning".
"why": one or two short sentences (max 220 characters) on the meaning, joke or news behind the name. Wrap the one or two key phrases in <b></b>. No other markup.
"wave": a short theme tag shared with similar coins, like "马 horse", "币安 Binance", "AI", "cats", "He Yi", "food", or "" if none.
"confidence": "high" or "low".`;

const TOPIC_SYS = `You read China's Baidu hot list for Western crypto traders. For each numbered topic, give a short English translation of the title (max 9 words) and up to 2 meme-able keywords: short Chinese words (2 to 6 characters) or English names that a memecoin could be named after (people, brands, slang, objects, catchphrases). Skip keywords for disasters, deaths, accidents, war and politics: give "kw": [] there.
Answer with one JSON object: {"items":[{"i":1,"en":"...","kw":["..."]}, ...]} in the same order.`;

/* ---------- Blob cache (translations, stamps, topic translations) ---------- */
let blobLib = null;
function blob() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  if (!blobLib) { try { blobLib = require("@vercel/blob"); } catch (e) { blobLib = false; } }
  return blobLib || null;
}
async function bget(path) {
  const b = blob(); if (!b) return null;
  try {
    const l = await b.list({ prefix: path, limit: 1 });
    const hit = l.blobs.find(x => x.pathname === path);
    if (!hit) return null;
    const r = await fetch(hit.url + "?v=" + (hit.uploadedAt ? new Date(hit.uploadedAt).getTime() : now()));
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}
async function bput(path, data) {
  const b = blob(); if (!b) return false;
  try { await b.put(path, JSON.stringify(data), { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" }); return true; }
  catch (e) { return false; }
}
async function blist(prefix, limit = 1000) {
  const b = blob(); if (!b) return [];
  try {
    let cursor, out = [];
    do { const l = await b.list({ prefix, limit: Math.min(1000, limit - out.length), cursor }); out.push(...l.blobs); cursor = l.hasMore ? l.cursor : null; } while (cursor && out.length < limit);
    return out;
  } catch (e) { return []; }
}

/* ---------- a full card for one coin ---------- */
function verifiedFor(coin) {
  return VERIFIED.byCA[coin.ca] || VERIFIED.byName[coin.name] || null;
}
function cleanWhy(s) {
  const esc = String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  return esc.replace(/&lt;b&gt;/g, "<b>").replace(/&lt;\/b&gt;/g, "</b>").slice(0, 400);
}
// translation: verified file > blob cache > AI. Also stamps the coin the first time it is subtitled.
async function subtitleOf(req, coin, topic, opts = {}) {
  const v = verifiedFor(coin);
  let tr = v ? Object.assign({ verified: true, confidence: "high" }, v) : null;
  let cached = await bget(`tr/${coin.ca}.json`);
  if (!tr && cached && cached.en) tr = cached;
  if (!tr && opts.allowAI !== false) {
    try {
      const ctx = { name: coin.name, ticker: coin.symbol, launched: coin.created ? new Date(coin.created).toISOString().slice(0, 10) : undefined, chinaTrend: topic ? { baiduRank: topic.rank, title: topic.word, desc: topic.desc.slice(0, 200) } : undefined };
      const a = await ai(req, SUB_SYS, JSON.stringify(ctx));
      tr = { py: String(a.py || ""), en: String(a.en || coin.symbol || "").slice(0, 40), k: ["The joke", "The news", "The meaning"].includes(a.kind) ? a.kind : "The meaning", w: cleanWhy(a.why), wave: String(a.wave || "").slice(0, 24), chinese: a.chinese !== false, verified: false, confidence: a.confidence === "high" ? "high" : "low" };
    } catch (e) { tr = null; }
  }
  // the stamp: when SUBTITLED first saw this coin, and its market cap then
  let stamp = cached && cached.stamp;
  if (!stamp && opts.stamp !== false && coin.mcap > 0) {
    stamp = { t: now(), mcap: Math.round(coin.mcap) };
    const b = blob();
    if (b) {
      await bput(`tr/${coin.ca}.json`, Object.assign({}, tr && !tr.verified ? tr : {}, { stamp, name: coin.name, symbol: coin.symbol }));
      try { await b.put(`st/${stamp.t}_${coin.ca}_${stamp.mcap}.json`, "{}", { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" }); } catch (e) {}
    } else stamp = null;
  } else if (tr && !tr.verified && (!cached || !cached.en)) {
    await bput(`tr/${coin.ca}.json`, Object.assign({}, cached || {}, tr, { name: coin.name, symbol: coin.symbol }));
  }
  return { tr, stamp };
}

function send(res, status, data, maxAge = 300) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", `public, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 4}`);
  res.setHeader("access-control-allow-origin", "*");
  res.status(status).send(JSON.stringify(data));
}

module.exports = { aiState, isCJK, isCA, lc, now, sleep, getJSON, fmRanking, fmByCA, fmHotWords, fmPrices, dsTokens, dsSearch, baidu, matchTopic, searchTerms, copiesFor, ai, TOPIC_SYS, bget, bput, blist, subtitleOf, verifiedFor, send };

/* ---------- China radar: Baidu hot list -> BNB coins ---------- */
const SRC_LABEL = { "four.meme": "four.meme", "flap.sh": "flap.sh", pancakeswap: "PancakeSwap", uniswap: "Uniswap" };
async function topicMap(req, topics, words) {
  // one cached map of {chinese text: {en, kw}} so the AI only sees titles it has not seen before
  const map = (await bget("bd/map.json")) || {};
  const want = [...topics.slice(0, 30).map(t => t.word), ...words.map(w => w.word)].filter(w => w && !map[w]);
  if (want.length) {
    try {
      const a = await ai(req, TOPIC_SYS, want.map((w, i) => `${i + 1}. ${w}`).join("\n"), 2200);
      (a.items || []).forEach((it, i) => { const w = want[(+it.i || i + 1) - 1]; if (w) map[w] = { en: String(it.en || "").slice(0, 90), kw: (it.kw || []).map(String).filter(k => k.length >= 2 && k.length <= 12).slice(0, 2), t: now() }; });
      const cut = now() - 4 * 864e5;
      for (const k of Object.keys(map)) if ((map[k].t || 0) < cut) delete map[k];
      await bput("bd/map.json", map);
    } catch (e) {}
  }
  return map;
}
let radarMemo = null;
async function buildRadar(req, { deep = true } = {}) {
  if (radarMemo && now() - radarMemo.t < 240000 && (radarMemo.deep || !deep)) return radarMemo.v;
  const errors = [];
  const [topics, words, ...lists] = await Promise.all([
    baidu().catch(() => { errors.push("baidu"); return []; }),
    fmHotWords().catch(() => { errors.push("four.meme words"); return []; }),
    ...["HOT", "VOL_DAY_1", "VOL_HOUR_1", "NEW"].map(t => fmRanking(t).catch(() => { errors.push("four.meme " + t); return []; }))
  ]);
  const map = await topicMap(req, topics, words);
  const pool = new Map();
  for (const c of lists.flat()) if (!pool.has(c.ca)) pool.set(c.ca, c);
  if (deep) {
    const terms = new Set();
    for (const t of topics) {
      if (/地震|遇难|死亡|去世|事故|爆炸|火灾|伤亡|默哀|战争|习近平|特朗普|普京/.test(t.word + t.desc)) continue;
      searchTerms(t).forEach(x => terms.add(x));
      ((map[t.word] && map[t.word].kw) || []).forEach(x => terms.add(x));
    }
    const list = [...terms].slice(0, 30);
    const found = await Promise.all(list.map(q => dsSearch(q)));
    for (const c of found.flat()) { const o = pool.get(c.ca); if (!o || (c.vol24 || 0) > (o.vol24 || 0)) pool.set(c.ca, Object.assign({}, o || {}, c)); }
  }
  const coins = [...pool.values()].filter(c => (c.vol24 || 0) >= 300 || (c.mcap || 0) >= 5000);
  // disasters, deaths, war and politics are never matched to a coin
  const BLOCK = /地震|遇难|死亡|去世|身亡|逝世|事故|爆炸|火灾|伤亡|遇害|默哀|救援|震区|灾区|战争|袭击|枪击|坠机|习近平|总书记|国务院|外交部|特朗普|普京|泽连斯基|选举/;
  const out = topics.map(t => {
    const m = map[t.word] || {};
    if (BLOCK.test(t.word + t.desc)) return { rank: t.rank, word: t.word, desc: t.desc, en: m.en || "", kw: [], hit: null, blocked: true };
    const cands = coins.map(c => ({ c, piece: matchTopic(c, t) })).filter(x => x.piece);
    const live = cands.filter(x => (x.c.vol24 || 0) >= 1000 || (x.c.mcap || 0) >= 10000).sort((a, b) => (b.c.vol24 || 0) - (a.c.vol24 || 0));
    const best = live[0];
    return {
      rank: t.rank, word: t.word, desc: t.desc, en: m.en || "", kw: m.kw || [],
      hit: best ? { ca: best.c.ca, name: best.c.name, symbol: best.c.symbol, mcap: best.c.mcap, ch24: best.c.ch24, vol24: best.c.vol24, src: best.c.src, url: best.c.url, created: best.c.created, piece: best.piece, copies: cands.filter(x => x.piece === best.piece).length } : null
    };
  });
  const v = { at: now(), topics: out, words: words.slice(0, 8).map(w => ({ word: w.word, en: (map[w.word] && map[w.word].en) || "", score: w.score })), pool: coins, errors };
  radarMemo = { t: now(), v, deep };
  return v;
}
function topicFor(radar, coin) {
  if (!radar) return null;
  const hit = radar.topics.find(t => t.hit && t.hit.ca === coin.ca);
  if (hit) return hit;
  return radar.topics.find(t => matchTopic(coin, t)) || null;
}

/* ---------- one story card ---------- */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TZ = "Europe/Stockholm";
const dayOf = ms => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const hmOf = ms => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
function launched(coin) {
  if (!coin.created) return "";
  const src = SRC_LABEL[coin.src] || coin.src || "BNB Chain";
  if (dayOf(coin.created) === dayOf(now())) return `${src} · launched ${hmOf(coin.created)} today`;
  const d = new Date(coin.created);
  return `${src} · ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
function usd(v) {
  v = +v || 0; const a = Math.abs(v);
  if (a >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
  return "$" + v.toFixed(0);
}
async function buildCard(req, coin, { radar, words, allowAI = true, stamp = true } = {}) {
  const topic = topicFor(radar, coin);
  const [sub, cp] = await Promise.all([subtitleOf(req, coin, topic, { allowAI, stamp }), copiesFor(coin).catch(() => null)]);
  const tr = sub.tr || { py: "", en: coin.symbol || coin.name, k: "The meaning", w: "Subtitle is on its way. Check back in a minute.", wave: "", verified: false, confidence: "low", pending: true };
  const tags = [], hotIdx = (words || []).findIndex(w => w.word && String(coin.name).includes(w.word));
  if (topic) tags.push(["hot", `Baidu #${topic.rank}`]);
  else if (hotIdx >= 0) tags.push(["hot", `#${hotIdx + 1} search on four.meme`]);
  let tile = topic ? `Baidu #${topic.rank}` : "";
  if (cp && cp.count > 1) {
    const pct = Math.round(cp.share * 100);
    const t = cp.onlyAbove3k ? `1 of ${cp.count} copies · only one above $3K` : cp.isOldest ? `Original · ${cp.count - 1} ${cp.count === 2 ? "copy" : "copies"}` : pct >= 50 ? `${cp.count} share ${cp.key} · ${pct}% of vol` : `${cp.count} copies · not the oldest`;
    tags.push(["", t]);
    if (!tile) tile = cp.isOldest ? "Original" : `${cp.count} copies`;
  } else if (tr.wave) tags.push(["", "Wave · " + tr.wave]);
  if (!tile && tr.wave) tile = "Wave · " + tr.wave.replace(/^[㐀-鿿]+\s*/, "");
  if (!tile && hotIdx >= 0) tile = "Searched now";
  tags.push(tr.verified ? ["ok", "✓ Verified"] : ["ai", "AI read"]);
  return {
    ca: coin.ca, h: coin.name, tk: coin.symbol, py: tr.py, en: tr.en, k: tr.k, w: tr.w, wave: tr.wave || "", verified: !!tr.verified, pending: !!tr.pending,
    chinese: tr.chinese !== false || isCJK(coin.name), tags: tags.slice(0, 3), tile: tile || (tr.verified ? "Verified" : "AI read"),
    from: launched(coin), mcap: coin.mcap, vol24: coin.vol24, ch24: coin.ch24, mc: usd(coin.mcap), v: usd(coin.vol24), c: +(+coin.ch24 || 0).toFixed(2),
    url: coin.url || `https://dexscreener.com/bsc/${coin.ca}`, src: coin.src, img: coin.img || null,
    stamp: sub.stamp || null, topic: topic ? { rank: topic.rank, word: topic.word, en: topic.en } : null, copies: cp
  };
}
module.exports.buildRadar = buildRadar;
module.exports.buildCard = buildCard;
module.exports.usd = usd;
