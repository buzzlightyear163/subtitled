# SUBTITLED

Every Chinese meme, subtitled.

A live board that translates and explains Chinese four.meme coins on BNB Chain: characters, pinyin, an English subtitle and the joke or news behind the name, matched against China's Baidu hot list. Every coin becomes a story card (9:16 and 1:1) made to be posted on X.

## Files

- `index.html` – the site. Fill in `CONFIG` at the bottom at launch (CA, X link, domain, tax and split, Deck fund wallet).
- `docs.html` – the docs.
- `api/` – Vercel functions: `deck`, `radar`, `subtitle?ca=`, `receipts`. Shared code in `_lib.js`, hand-checked subtitles in `_verified.js`.
- `fonts/` – Unbounded, Hanken Grotesk, Spline Sans Mono.
- `grafik/` – pfp options, banner, launch image, og image.

## Runs on

Vercel, functions in Stockholm (arn1, four.meme blocks some regions). Vercel Blob stores translations and stamps. AI subtitles go through Vercel AI Gateway (DeepSeek, then Qwen).
