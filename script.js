/* =========================================================
   LANGUAGE TRANSLATION TOOL — 100% OFFLINE AI ENGINE
   ---------------------------------------------------------
   No API key. No server. No network call at translate-time
   (after the one-time model download).

   How it works:
   - Uses transformers.js (Hugging Face) to run real neural
     translation models — Helsinki-NLP's OPUS-MT — directly
     in the browser via WebAssembly/WebGPU (ONNX runtime).
   - OPUS-MT models are trained on the OPUS parallel-text
     corpus (millions of real translated sentence pairs),
     so this is genuine machine translation, not a lookup
     table or a dictionary.
   - Each language pair is a separate small model (~40-100MB
     quantized). The first time you translate to/from a
     language, its model downloads and is cached by the
     browser (Cache Storage). Every use after that is fully
     offline — airplane mode included.
   - For language pairs that don't have a direct model
     (e.g. Hindi -> Japanese), we pivot through English:
     Hindi -> English -> Japanese, exactly like most
     production translation systems do under the hood.
========================================================= */
import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";

(function(){
  "use strict";

  /* =========================================================
     1. LANGUAGE DATA (curated set with real OPUS-MT models)
  ========================================================= */
  const LANGUAGES = [
    { code:"en", name:"English",    speech:"en-US", modelFrom:null,               modelTo:null },
    { code:"es", name:"Spanish",    speech:"es-ES", modelFrom:"Xenova/opus-mt-es-en", modelTo:"Xenova/opus-mt-en-es" },
    { code:"fr", name:"French",     speech:"fr-FR", modelFrom:"Xenova/opus-mt-fr-en", modelTo:"Xenova/opus-mt-en-fr" },
    { code:"de", name:"German",     speech:"de-DE", modelFrom:"Xenova/opus-mt-de-en", modelTo:"Xenova/opus-mt-en-de" },
    { code:"it", name:"Italian",    speech:"it-IT", modelFrom:"Xenova/opus-mt-it-en", modelTo:"Xenova/opus-mt-en-it" },
    { code:"nl", name:"Dutch",      speech:"nl-NL", modelFrom:"Xenova/opus-mt-nl-en", modelTo:"Xenova/opus-mt-en-nl" },
    { code:"ru", name:"Russian",    speech:"ru-RU", modelFrom:"Xenova/opus-mt-ru-en", modelTo:"Xenova/opus-mt-en-ru" },
    { code:"zh", name:"Chinese (Simplified)", speech:"zh-CN", modelFrom:"Xenova/opus-mt-zh-en", modelTo:"Xenova/opus-mt-en-zh" },
    { code:"ja", name:"Japanese",   speech:"ja-JP", modelFrom:"Xenova/opus-mt-ja-en", modelTo:"Xenova/opus-mt-en-jap" },
    { code:"ko", name:"Korean",     speech:"ko-KR", modelFrom:"Xenova/opus-mt-ko-en", modelTo:"Xenova/opus-mt-en-ko" },
    { code:"ar", name:"Arabic",     speech:"ar-SA", modelFrom:"Xenova/opus-mt-ar-en", modelTo:"Xenova/opus-mt-en-ar" },
    { code:"hi", name:"Hindi",      speech:"hi-IN", modelFrom:"Xenova/opus-mt-hi-en", modelTo:"Xenova/opus-mt-en-hi" }
  ];

  const MAX_CHARS = 1000; // no external quota — this is just a sane browser-perf ceiling
  const CHUNK_SPLIT_RE = /(?<=[.!?。！？؟।])\s+/; // sentence boundaries across scripts

  /* =========================================================
     2. DOM REFERENCES
  ========================================================= */
  const sourceSelect   = document.getElementById("sourceLang");
  const targetSelect   = document.getElementById("targetLang");
  const inputText       = document.getElementById("inputText");
  const outputText      = document.getElementById("outputText");
  const charCounter     = document.getElementById("charCounter");
  const detectedLangEl  = document.getElementById("detectedLang");
  const translateBtn    = document.getElementById("translateBtn");
  const clearBtn        = document.getElementById("clearBtn");
  const clearAllBtn     = document.getElementById("clearAllBtn");
  const preloadAllBtn   = document.getElementById("preloadAllBtn");
  const swapBtn         = document.getElementById("swapBtn");
  const copyBtn         = document.getElementById("copyBtn");
  const speakBtn        = document.getElementById("speakBtn");
  const micBtn          = document.getElementById("micBtn");
  const statusMsg       = document.getElementById("statusMsg");
  const modelProgressWrap = document.getElementById("modelProgressWrap");
  const modelProgressBar  = document.getElementById("modelProgressBar");
  const modelProgressText = document.getElementById("modelProgressText");

  let lastTranslation = "";     // holds the most recent successful translation
  let lastTargetCode  = "en";   // language code used for text-to-speech

  /* =========================================================
     3. POPULATE DROPDOWNS
  ========================================================= */
  function populateSelect(selectEl, includeAuto){
    if (includeAuto){
      const opt = document.createElement("option");
      opt.value = "auto";
      opt.textContent = "Auto Detect (best effort)";
      selectEl.appendChild(opt);
    }
    LANGUAGES.forEach(lang => {
      const opt = document.createElement("option");
      opt.value = lang.code;
      opt.textContent = lang.name;
      selectEl.appendChild(opt);
    });
  }

  populateSelect(sourceSelect, true);
  populateSelect(targetSelect, false);

  sourceSelect.value = "auto";
  targetSelect.value = "es";

  /* =========================================================
     4. CHARACTER COUNTER
  ========================================================= */
  function updateCharCounter(){
    const len = inputText.value.length;
    charCounter.textContent = `${len} / ${MAX_CHARS}`;
    charCounter.classList.toggle("warn", len >= MAX_CHARS - 40);
  }
  inputText.addEventListener("input", updateCharCounter);
  updateCharCounter();

  /* =========================================================
     5. STATUS / OUTPUT HELPERS
  ========================================================= */
  function showStatus(message){
    statusMsg.textContent = message || "";
  }

  function setOutput(text, mode){
    // mode: "normal" | "empty" | "error"
    outputText.textContent = text;
    outputText.classList.remove("empty", "error");
    if (mode === "empty") outputText.classList.add("empty");
    if (mode === "error") outputText.classList.add("error");
  }

  function setLoading(isLoading){
    translateBtn.classList.toggle("loading", isLoading);
    translateBtn.disabled = isLoading;
  }

  function setResultButtonsEnabled(enabled){
    copyBtn.disabled = !enabled;
    speakBtn.disabled = !enabled;
  }

  function showModelProgress(label, pct){
    modelProgressWrap.classList.remove("hidden");
    modelProgressBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    modelProgressText.textContent = label;
  }
  function hideModelProgress(){
    modelProgressWrap.classList.add("hidden");
    modelProgressBar.style.width = "0%";
  }

  /* =========================================================
     6. SWAP LANGUAGES
  ========================================================= */
  swapBtn.addEventListener("click", () => {
    if (sourceSelect.value === "auto") return; // can't swap when auto-detecting
    const srcVal = sourceSelect.value;
    const tgtVal = targetSelect.value;
    sourceSelect.value = tgtVal;
    targetSelect.value = srcVal;

    const inVal = inputText.value;
    const outVal = lastTranslation;
    if (outVal){
      inputText.value = outVal;
      updateCharCounter();
      setOutput(inVal || "Translation will appear here…", inVal ? "normal" : "empty");
      lastTranslation = inVal;
    }
  });

  function refreshSwapAvailability(){
    swapBtn.disabled = sourceSelect.value === "auto";
  }
  sourceSelect.addEventListener("change", refreshSwapAvailability);
  refreshSwapAvailability();

  /* =========================================================
     7. CLEAR ACTIONS
  ========================================================= */
  function clearInput(){
    inputText.value = "";
    updateCharCounter();
    inputText.focus();
  }
  function clearOutput(){
    setOutput("Translation will appear here…", "empty");
    detectedLangEl.textContent = "";
    lastTranslation = "";
    setResultButtonsEnabled(false);
  }
  clearBtn.addEventListener("click", clearInput);
  clearAllBtn.addEventListener("click", () => {
    clearInput();
    clearOutput();
    showStatus("");
  });

  /* =========================================================
     8. LOCAL AI TRANSLATION ENGINE (transformers.js + OPUS-MT)
  ========================================================= */
  const pipelineCache = new Map(); // modelId -> loaded pipeline (so it's only loaded once per session)

  function langByCode(code){
    return LANGUAGES.find(l => l.code === code);
  }

  async function getPipeline(modelId, humanLabel){
    if (pipelineCache.has(modelId)) return pipelineCache.get(modelId);

    const device = (typeof navigator !== "undefined" && navigator.gpu) ? "webgpu" : "wasm";

    const loadPromise = pipeline("translation", modelId, {
      device,
      progress_callback: (data) => {
        if (data.status === "progress"){
          const pct = data.total ? (data.loaded / data.total) * 100 : 0;
          showModelProgress(`Downloading ${humanLabel} model (one-time, then works offline)…`, pct);
        } else if (data.status === "ready" || data.status === "done"){
          showModelProgress(`${humanLabel} model ready`, 100);
        }
      }
    });

    pipelineCache.set(modelId, loadPromise);
    try {
      const loaded = await loadPromise;
      hideModelProgress();
      return loaded;
    } catch (err){
      pipelineCache.delete(modelId);
      hideModelProgress();
      throw err;
    }
  }

  function splitIntoChunks(text){
    const trimmed = text.trim();
    if (trimmed.length <= 300) return [trimmed];
    return trimmed.split(CHUNK_SPLIT_RE).map(s => s.trim()).filter(Boolean);
  }

  /**
   * Downloads every model for every supported language in one pass,
   * so the whole 12-language offline pack is cached ahead of time
   * instead of lazily per-pair. Safe to re-run — already-cached
   * models resolve instantly via pipelineCache / browser Cache Storage.
   */
  async function preloadAllModels(){
    const jobs = [];
    LANGUAGES.forEach(lang => {
      if (lang.modelFrom) jobs.push({ modelId: lang.modelFrom, label: `${lang.name} → English` });
      if (lang.modelTo)   jobs.push({ modelId: lang.modelTo,   label: `English → ${lang.name}` });
    });

    preloadAllBtn.disabled = true;
    const originalLabel = preloadAllBtn.textContent;
    let failures = 0;

    for (let i = 0; i < jobs.length; i++){
      const { modelId, label } = jobs[i];
      preloadAllBtn.textContent = `Downloading ${i + 1}/${jobs.length}…`;
      try {
        await getPipeline(modelId, `(${i + 1}/${jobs.length}) ${label}`);
      } catch (err){
        console.error(`Failed to preload ${modelId}`, err);
        failures++;
      }
    }

    hideModelProgress();
    preloadAllBtn.disabled = false;

    if (failures === 0){
      preloadAllBtn.textContent = "✓ All languages ready offline";
      showStatus("");
    } else {
      preloadAllBtn.textContent = originalLabel;
      showStatus(`${failures} model${failures > 1 ? "s" : ""} failed to download — check your connection and try again.`);
    }
  }

  preloadAllBtn.addEventListener("click", preloadAllModels);

  async function runModel(modelId, humanLabel, text){
    const translator = await getPipeline(modelId, humanLabel);
    const chunks = splitIntoChunks(text);
    const outputs = [];
    for (const chunk of chunks){
      const result = await translator(chunk);
      outputs.push(Array.isArray(result) ? result[0].translation_text : result.translation_text);
    }
    return outputs.join(" ");
  }

  /**
   * Translates fully offline using local OPUS-MT models.
   * Pivots through English when neither side is English,
   * since that's the language OPUS-MT pairs are built around.
   */
  async function translateLocal(text, sourceCode, targetCode){
    const src = langByCode(sourceCode);
    const tgt = langByCode(targetCode);

    if (sourceCode === targetCode){
      return { translatedText: text, detectedSource: null };
    }

    // Source -> English
    let englishText = text;
    if (sourceCode !== "en"){
      englishText = await runModel(src.modelFrom, src.name, text);
    }

    // English -> Target
    let finalText = englishText;
    if (targetCode !== "en"){
      finalText = await runModel(tgt.modelTo, tgt.name, englishText);
    }

    return { translatedText: finalText, detectedSource: null };
  }

  /* =========================================================
     9. LIGHTWEIGHT OFFLINE LANGUAGE DETECTION
     (script-range + common-stopword heuristic — not a neural
     model, just enough to guess among our 12 languages when
     "Auto Detect" is selected. Always shown as "best effort".)
  ========================================================= */
  const SCRIPT_TESTS = [
    { code:"zh", re:/[\u4e00-\u9fff]/ },
    { code:"ja", re:/[\u3040-\u30ff]/ },
    { code:"ko", re:/[\uac00-\ud7af]/ },
    { code:"ar", re:/[\u0600-\u06ff]/ },
    { code:"hi", re:/[\u0900-\u097f]/ },
    { code:"ru", re:/[\u0400-\u04ff]/ }
  ];
  const STOPWORDS = {
    en:["the","and","is","are","you","this","that","with","for"],
    es:["el","la","los","que","es","por","con","una","para"],
    fr:["le","la","les","est","que","une","pour","avec","des"],
    de:["der","die","das","und","ist","nicht","mit","für","ein"],
    it:["il","la","che","per","con","una","gli","non","sono"],
    nl:["de","het","een","en","van","is","niet","voor","dat"]
  };

  function detectLanguage(text){
    for (const test of SCRIPT_TESTS){
      if (test.re.test(text)) return test.code;
    }
    const words = text.toLowerCase().match(/[a-zà-ÿ]+/g) || [];
    if (!words.length) return "en";
    const scores = {};
    for (const code in STOPWORDS){
      scores[code] = words.filter(w => STOPWORDS[code].includes(w)).length;
    }
    let best = "en", bestScore = -1;
    for (const code in scores){
      if (scores[code] > bestScore){ bestScore = scores[code]; best = code; }
    }
    return best;
  }

  /* =========================================================
     10. TRANSLATE BUTTON HANDLER
  ========================================================= */
  async function handleTranslate(){
    const text = inputText.value.trim();
    showStatus("");

    if (!text){
      showStatus("Please enter text to translate.");
      inputText.focus();
      return;
    }

    let sourceCode = sourceSelect.value;
    const targetCode = targetSelect.value;
    let detectedName = null;

    if (sourceCode === "auto"){
      sourceCode = detectLanguage(text);
      detectedName = langByCode(sourceCode)?.name || sourceCode;
    }

    if (sourceCode === targetCode){
      showStatus("Source and target languages are the same — pick a different target language.");
      return;
    }

    setLoading(true);
    setResultButtonsEnabled(false);

    try {
      const result = await translateLocal(text, sourceCode, targetCode);
      lastTranslation = result.translatedText;
      lastTargetCode = targetCode;

      setOutput(lastTranslation, "normal");
      setResultButtonsEnabled(true);

      detectedLangEl.textContent = detectedName ? `Detected: ${detectedName}` : "";
    } catch (err){
      console.error(err);
      setOutput("Translation failed. The model may not have finished downloading — check your connection and try again.", "error");
      showStatus("Translation failed. Please try again.");
      setResultButtonsEnabled(false);
      hideModelProgress();
    } finally {
      setLoading(false);
    }
  }

  translateBtn.addEventListener("click", handleTranslate);

  inputText.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter"){
      e.preventDefault();
      handleTranslate();
    }
  });

  /* =========================================================
     11. COPY TO CLIPBOARD
  ========================================================= */
  copyBtn.addEventListener("click", async () => {
    if (!lastTranslation) return;
    try {
      await navigator.clipboard.writeText(lastTranslation);
      copyBtn.classList.add("copied");
      const original = copyBtn.innerHTML;
      copyBtn.innerHTML = "✓ Copied";
      setTimeout(() => {
        copyBtn.classList.remove("copied");
        copyBtn.innerHTML = original;
      }, 1400);
    } catch (err){
      showStatus("Couldn't copy automatically — please copy the text manually.");
    }
  });

  /* =========================================================
     12. TEXT-TO-SPEECH
  ========================================================= */
  speakBtn.addEventListener("click", () => {
    if (!lastTranslation) return;
    if (!("speechSynthesis" in window)){
      showStatus("Text-to-speech isn't supported in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(lastTranslation);
    const langInfo = langByCode(lastTargetCode);
    utterance.lang = langInfo ? langInfo.speech : lastTargetCode;
    window.speechSynthesis.speak(utterance);
  });

  /* =========================================================
     13. MIC INPUT (Web Speech API — speech-to-text)
     Browser-native, no key, no download. Speaks into whatever
     language is selected as the source (falls back to English
     when "Auto Detect" is selected, since recognition needs a
     concrete locale).
  ========================================================= */
  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  let isListening = false;

  if (!SpeechRecognitionCtor){
    micBtn.disabled = true;
    micBtn.title = "Voice input isn't supported in this browser (try Chrome or Edge).";
  } else {
    recognizer = new SpeechRecognitionCtor();
    recognizer.continuous = false;
    recognizer.interimResults = true;

    recognizer.addEventListener("result", (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++){
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += transcript;
        else interim += transcript;
      }
      if (final){
        const needsSpace = inputText.value && !/\s$/.test(inputText.value);
        inputText.value = (inputText.value + (needsSpace ? " " : "") + final).slice(0, MAX_CHARS);
        updateCharCounter();
      }
      // interim results just preview in the status line, not committed to the box
      if (interim) showStatus(`Listening… "${interim}"`);
    });

    recognizer.addEventListener("start", () => {
      isListening = true;
      micBtn.classList.add("listening");
      showStatus("Listening…");
    });

    function stopListening(){
      isListening = false;
      micBtn.classList.remove("listening");
      showStatus("");
    }
    recognizer.addEventListener("end", stopListening);
    recognizer.addEventListener("error", (e) => {
      stopListening();
      if (e.error === "not-allowed" || e.error === "service-not-allowed"){
        showStatus("Microphone access was blocked — allow it in your browser to use voice input.");
      } else if (e.error !== "aborted"){
        showStatus("Voice input error — please try again.");
      }
    });

    micBtn.addEventListener("click", () => {
      if (isListening){
        recognizer.stop();
        return;
      }
      const sourceCode = sourceSelect.value;
      const langInfo = sourceCode === "auto" ? langByCode("en") : langByCode(sourceCode);
      recognizer.lang = langInfo ? langInfo.speech : "en-US";
      try {
        recognizer.start();
      } catch (err){
        // start() throws if called while already active; ignore
      }
    });
  }

  /* =========================================================
     14. INITIAL STATE
  ========================================================= */
  clearOutput();
})();
