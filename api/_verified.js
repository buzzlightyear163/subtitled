// Subtitles checked by hand against sources. These win over the AI.
// byCA: the exact coin. byName: any coin with exactly this name gets the same meaning (the original/copy badge still tells them apart).
// verified:false = written by hand but the origin is not confirmed yet (shown as "AI read").
const L = [
  { ca: "0xf230ee4940979723a3f5e586f193c76876d58b2b", name: "蓝色大肥鱼", py: "lán sè dà féi yú", en: "Big Blue Fat Fish", k: "The news", wave: "AI", w: "The Chinese internet's nickname for <b>DeepSeek</b>: asked to read its own whale logo, the AI called it a big blue fat fish. Now the face of every DeepSeek meme." },
  { ca: "0xbadec5fe77f02adedc486d3ebfff9451baaeffff", name: "海水过滤器", py: "hǎi shuǐ guò lǜ qì", en: "Seawater Filter", k: "The meaning", wave: "", verified: false, w: "Literally a seawater filter. The oldest coin carries the full line <b>“you're one seawater filter away from turning your life around”</b>. Where the line comes from is not verified yet." },
  { ca: "0xf9c6e80e9a5807a1214a79449009b48104f94444", name: "黑马", py: "hēi mǎ", en: "Dark Horse", k: "The meaning", wave: "马 horse", w: "Chinese for <b>the underdog nobody saw coming</b>. A horse coin for 2026, the Year of the Horse." },
  { ca: "0x924fa68a0fc644485b8df8abfa0a41c2e7744444", name: "币安人生", py: "bì ān rén shēng", en: "Binance Life", k: "The joke", wave: "币安 Binance", w: "Binance co-founder He Yi wished a fan BNB, <b>a Binance car, a Binance home and a Binance life</b>. The line went viral and became the flagship Chinese meme." },
  { ca: "0xeccbb861c0dda7efd964010085488b69317e4444", name: "龙虾", py: "lóng xiā", en: "Lobster", k: "The news", wave: "AI", w: "Chinese AI fans call running the OpenClaw agent <b>“raising a lobster”</b> (养龙虾). The coin rides that agent craze." },
  { ca: "0x82ec31d69b3c289e541b50e30681fd1acad24444", name: "哈基米", py: "hā jī mǐ", en: "Hachimi (Cat)", k: "The joke", wave: "cats", w: "Netspeak for <b>cat</b>. It grew out of a catchy anime chant about honey and took over cat videos on Douyin." },
  { ca: "0x1a5f9d77ca46646cd4937fd8d093f460b66f4444", name: "老子", py: "lǎo zi", en: "Your Old Man", k: "The joke", wave: "四川 Sichuan", w: "Sichuan slang for <b>a cocky “I”</b>, and also the name of the Daoist sage Laozi. The BSC Foundation bought $50K of it in January." },
  { ca: "0x1a1e69f1e6182e2f8b9e8987e83c016ac9444444", name: "人生K线", py: "rén shēng K xiàn", en: "Life K-Line", k: "The news", wave: "AI", w: "An <b>AI fortune-teller</b> that draws your whole life as a candlestick chart. A CCTV feature sent the coin from $2M to $42M." },
  { ca: "0x3ac8e2c113d5d7824ac6ebe82a3c60b1b9d64444", name: "客服小何", py: "kè fú xiǎo hé", en: "Customer Service Little He", k: "The joke", wave: "He Yi", w: "He Yi answers users herself and calls herself Binance's <b>chief customer service officer</b>. The community made the nickname a coin." },
  { ca: "0x44443dd87ec4d1bea3425acc118adb023f07f91b", name: "修仙", py: "xiū xiān", en: "Cultivating Immortality", k: "The meaning", wave: "", w: "From <b>cultivation fantasy</b>, the novel genre where heroes train for centuries to become immortal. Millions of Chinese readers know it." },
  { ca: "0x44440f83419de123d7d411187adb9962db017d03", name: "币安Holder", py: "bì ān Holder", en: "Binance Holder", k: "The meaning", wave: "币安 Binance", w: "Half Chinese, half English: <b>a Binance holder</b>. It launched five days after 币安人生, in the first wave of Binance-name coins." },
  { ca: "0xc51a9250795c0186a6fb4a7d20a90330651e4444", name: "我踏马来了", py: "wǒ tà mǎ lái le", en: "I'm F*cking Here", k: "The joke", wave: "马 horse", w: "He Yi rang in 2026 with this line and a photo on horseback. <b>踏马, “stepping horse”</b>, sounds like the swear word 他妈: a pun for the Year of the Horse." },
  { ca: "0xd1d42dfa10934f14d0948c15e6665debef3d7777", name: "DeepSeek", py: "", en: "DeepSeek", k: "The news", wave: "AI", w: "Named after <b>DeepSeek</b>, China's best-known AI lab. The chatbot is on Baidu's hot list today after going down for the <b>fifth time this month</b>." },
  { ca: "0xdebd250455c39b13c57bcd524e652db4839c7777", name: "JEPA", py: "", en: "JEPA", k: "The news", wave: "AI", w: "Named after <b>JEPA</b>, Yann LeCun's design for AI that learns how the world works. It hit Baidu's hot list after a Zhejiang University PhD claimed to have <b>fully solved</b> it." },
];
const byCA = {}, byName = {};
for (const x of L) {
  const v = { py: x.py, en: x.en, k: x.k, w: x.w, wave: x.wave, chinese: true, verified: x.verified !== false, confidence: x.verified === false ? "low" : "high" };
  byCA[x.ca] = v;
  if (!byName[x.name]) byName[x.name] = v;
}
// English for Baidu hot-list titles, used when the AI translation is not available
const byTopic = {
  "DeepSeek出现月内第五次故障": "DeepSeek goes down for the fifth time this month",
  "浙大博士称彻底解决JEPA引爆AI圈": "Zhejiang Univ. PhD says he fully solved JEPA, AI world erupts",
  "王菲时隔23年空降新专辑": "Faye Wong drops a surprise album, her first in 23 years",
  "充电宝成了“年抛”": "Power banks are now thrown away every year",
  "1元圆卡爆火引小学生抢购": "1-yuan round cards go viral, kids rush to buy",
  "“岚”字当选日本2026年度汉字": "“岚” (storm) named Japan's kanji of the year 2026"
};
module.exports = { byCA, byName, byTopic };
