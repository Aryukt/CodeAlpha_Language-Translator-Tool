# Language Translation Tool — Offline AI Edition

A translator built with HTML, CSS, and vanilla JavaScript that runs **real neural machine translation entirely in the browser** — no API key, no server, no per-request network call.

## What changed from the API version

The original version called the MyMemory Translation API for every request. This version instead **downloads small, pretrained translation models once** and runs them **on-device** using [transformers.js](https://huggingface.co/docs/transformers.js) (Hugging Face's in-browser ML runtime, built on ONNX Runtime Web). After the first download, translation works fully offline — you can turn off Wi-Fi and it still works.

This is genuine machine translation, not a dictionary or phrase lookup: the models are [Helsinki-NLP's OPUS-MT](https://github.com/Helsinki-NLP/OPUS-MT-train) family, trained on the **OPUS corpus** — millions of real, professionally- and community-sourced parallel sentence pairs scraped from sources like European Parliament proceedings, subtitles, and multilingual websites. That training data is what "the dataset" is here; nothing was hand-authored.

## Folder contents

```
language-translator-tool/
├── index.html                    → page structure/markup + inlined translation engine
├── style.css                     → all styling (fonts, layout, colors, responsive rules, mic + progress UI)
├── script.js                     → readable/editable copy of the same engine logic (see note below)
├── scripts/
│   ├── download-models.mjs       → Node script: bulk-downloads all 22 models to ./models
│   └── vendor-library.md         → how to vendor the transformers.js library file too
└── README.md                     → this file
```

## How to run it

No build tools or installs needed — but it **does need internet the first time** you use each language, to download that language's model.

1. Open the folder.
2. Serve it with any static server (double-clicking `index.html` also works in most browsers, but some browsers block ES module imports over `file://` — if translation doesn't start, run e.g. `python3 -m http.server` in the folder and open `http://localhost:8000`).
3. Pick a source and target language and translate. The first translation for a given language pair will show a progress bar while its model downloads (roughly 40–100MB, quantized). Every translation after that — even offline — is instant.

## How the AI part works

- **Engine:** [`@huggingface/transformers`](https://www.npmjs.com/package/@huggingface/transformers) loaded from a CDN, running [Helsinki-NLP OPUS-MT](https://huggingface.co/Helsinki-NLP) models converted to ONNX (via the `Xenova/opus-mt-*` repos) so they run in-browser via WebAssembly, or WebGPU when available for extra speed.
- **12 supported languages:** English, Spanish, French, German, Italian, Dutch, Russian, Chinese (Simplified), Japanese, Korean, Arabic, Hindi.
- **Pivoting through English:** OPUS-MT ships one small model per language *pair* rather than one giant model for every combination. So each non-English language has two models — `X → en` and `en → X`. Translating between two non-English languages (say Hindi → Japanese) runs both: Hindi → English → Japanese. This keeps total download size small since you only ever fetch the language pairs you actually use.
- **Caching:** transformers.js caches downloaded model files in the browser's Cache Storage automatically. Nothing to configure — the second time you translate French, it loads from disk instead of the network.
- **Long text:** input is split into sentences and translated chunk-by-chunk, then re-joined, since these models work best on sentence-length input.
- **Auto Detect:** without a server, there's no external detection API to call. Instead there's a lightweight *heuristic* detector — Unicode script matching for Chinese/Japanese/Korean/Arabic/Hindi/Russian, and common-stopword matching for the Latin-script languages. It's clearly labeled "best effort" in the UI; for guaranteed accuracy, pick the source language manually.

## Voice input (mic)

The **Speak** button under the input box uses the browser's built-in **Web Speech API** (`SpeechRecognition`) to transcribe your voice into the input box — no model download, no key, entirely native to the browser.

- Recognition uses the locale of whatever source language is currently selected (falls back to English when "Auto Detect" is selected, since recognition needs one concrete language).
- Best support: Chrome and Edge (desktop and Android). Safari has partial support. Firefox does not currently support it — the button will show as disabled with an explanatory tooltip there.
- Requires microphone permission; if you deny/block it, the status line will say so.

## Downloading everything up front (offline pack)

By default each language pair downloads lazily, the first time you use it. If you'd rather grab everything in one go — e.g. before a demo, before going offline, or before recording a video — click **"Download all languages"** in the action row. It walks through all 22 models (11 languages × 2 directions) sequentially and shows overall progress; once it finishes, every language works instantly and offline, no matter what you pick next. It's safe to click again later — anything already cached resolves immediately.

## Fully self-hosting (zero runtime network dependencies)

Two things currently come from the network the first time they're needed: the models (Hugging Face) and the transformers.js library itself (a CDN). Neither requires training anything — you're only ever downloading already-trained weights. To vendor both onto your own infrastructure:

1. **Bulk-download the models to disk:**
   ```
   npm install @huggingface/transformers
   node scripts/download-models.mjs
   ```
   This pulls all 22 ONNX models into a local `./models` folder (a few hundred MB total). Run it once, anywhere with normal internet access — not from a sandboxed environment.

2. **Vendor the library file too:** see `scripts/vendor-library.md` for the two-line change that points the app at a local copy of transformers.js and at your local `./models` folder instead of the Hub.

After both steps, the whole project folder is self-contained — copy it anywhere (internal server, USB drive, air-gapped machine) and it runs with no internet at all.

## Adjusting language coverage

To add another language, add an entry to the `LANGUAGES` array in `script.js` with its ISO code, display name, speech locale, and the two Hugging Face model IDs (`code-en` and `en-code`) — search [huggingface.co/Helsinki-NLP](https://huggingface.co/Helsinki-NLP) or the `Xenova` org for the ONNX-converted version of the pair you need. Not every language has a direct pair; some route through a regional group model instead, which would need a small tweak to the pivot logic.

## Going back to an API-based translator

If you'd rather use a cloud API again (Google Cloud Translation, Microsoft Translator, DeepL, or MyMemory as before), swap the body of `translateLocal()` in `script.js` back to a `fetch()` call to that provider. Everything else — UI, validation, mic input, error handling — stays the same either way.

## Features

- Source/target language dropdowns (12 languages + best-effort Auto Detect)
- **100% on-device translation** after first model download — no API key, no per-request network call
- **Voice input** via the browser's Web Speech API
- Swap button to flip source ↔ target instantly
- Character counter (1000 max) with a warning state near the limit
- Model download progress bar shown the first time a language pair is used
- One-click **"Download all languages"** to pre-cache the entire offline pack
- `scripts/` folder for fully self-hosting the models and library (see above) — no training required, just vendoring pretrained weights
- Loading spinner while translating
- Copy button with confirmation
- Speak button (text-to-speech) for the translated result
- Friendly error messages for empty input, failed model loads, or blocked mic access
- Fully responsive: stacks to a single column on mobile
