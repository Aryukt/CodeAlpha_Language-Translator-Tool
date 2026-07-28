/**
 * download-models.mjs
 * ---------------------------------------------------------
 * Pre-downloads EVERY model this translator uses onto your
 * own disk, so the app can be fully self-hosted with zero
 * runtime calls to Hugging Face or any CDN.
 *
 * Run this once on a machine with normal internet access:
 *
 *   npm install @huggingface/transformers
 *   node scripts/download-models.mjs
 *
 * It writes ONNX model files into ./models, mirroring the
 * folder structure transformers.js expects. When done, copy
 * the whole project (including ./models) anywhere — a laptop,
 * an internal server, a USB drive — and it will run without
 * ever touching the network again (aside from loading the
 * transformers.js library itself — see vendor-library.md
 * in this folder for pinning that locally too).
 */
import { pipeline, env } from "@huggingface/transformers";

// Store everything under ./models instead of the OS-wide cache dir
env.cacheDir = new URL("../models/", import.meta.url).pathname;

// Same language table as script.js — keep these in sync if you
// edit the language list in the app.
const LANGUAGES = [
  { code: "es", name: "Spanish",  modelFrom: "Xenova/opus-mt-es-en", modelTo: "Xenova/opus-mt-en-es" },
  { code: "fr", name: "French",   modelFrom: "Xenova/opus-mt-fr-en", modelTo: "Xenova/opus-mt-en-fr" },
  { code: "de", name: "German",   modelFrom: "Xenova/opus-mt-de-en", modelTo: "Xenova/opus-mt-en-de" },
  { code: "it", name: "Italian",  modelFrom: "Xenova/opus-mt-it-en", modelTo: "Xenova/opus-mt-en-it" },
  { code: "nl", name: "Dutch",    modelFrom: "Xenova/opus-mt-nl-en", modelTo: "Xenova/opus-mt-en-nl" },
  { code: "ru", name: "Russian",  modelFrom: "Xenova/opus-mt-ru-en", modelTo: "Xenova/opus-mt-en-ru" },
  { code: "zh", name: "Chinese",  modelFrom: "Xenova/opus-mt-zh-en", modelTo: "Xenova/opus-mt-en-zh" },
  { code: "ja", name: "Japanese", modelFrom: "Xenova/opus-mt-ja-en", modelTo: "Xenova/opus-mt-en-jap" },
  { code: "ko", name: "Korean",   modelFrom: "Xenova/opus-mt-ko-en", modelTo: "Xenova/opus-mt-en-ko" },
  { code: "ar", name: "Arabic",   modelFrom: "Xenova/opus-mt-ar-en", modelTo: "Xenova/opus-mt-en-ar" },
  { code: "hi", name: "Hindi",    modelFrom: "Xenova/opus-mt-hi-en", modelTo: "Xenova/opus-mt-en-hi" }
];

const modelIds = LANGUAGES.flatMap(l => [l.modelFrom, l.modelTo]);

console.log(`Downloading ${modelIds.length} models into ${env.cacheDir}\n`);

let done = 0;
for (const modelId of modelIds) {
  process.stdout.write(`[${++done}/${modelIds.length}] ${modelId} ... `);
  try {
    await pipeline("translation", modelId, {
      progress_callback: (data) => {
        if (data.status === "progress" && data.file?.endsWith(".onnx")) {
          const pct = data.total ? Math.round((data.loaded / data.total) * 100) : 0;
          process.stdout.write(`\r[${done}/${modelIds.length}] ${modelId} ... ${pct}%   `);
        }
      }
    });
    console.log("done");
  } catch (err) {
    console.log("FAILED");
    console.error(`  -> ${err.message}`);
  }
}

console.log("\nAll set. Point env.localModelPath at ./models (and set env.allowRemoteModels = false) in your browser code to load models from disk instead of the Hub.");
