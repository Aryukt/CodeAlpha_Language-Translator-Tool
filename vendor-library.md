# Vendoring the transformers.js library itself

By default `index.html` imports the engine straight from a CDN:

```js
import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";
```

That's the *only* runtime network dependency that isn't already solved by `download-models.mjs`. To remove it too:

1. Download the built browser bundle:
   ```
   curl -o vendor/transformers.min.js https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/dist/transformers.min.js
   ```
   (or `npm install @huggingface/transformers` and copy `node_modules/@huggingface/transformers/dist/transformers.min.js` into `vendor/`).

2. In `index.html`, change the import to the local copy:
   ```js
   import { pipeline } from "./vendor/transformers.min.js";
   ```

3. In that same script block, point it at your locally downloaded models instead of the Hugging Face Hub:
   ```js
   import { pipeline, env } from "./vendor/transformers.min.js";
   env.localModelPath = "./models/";
   env.allowRemoteModels = false; // hard-fail instead of falling back to the network
   ```

After both steps, the entire app — library and models — is self-contained. You can zip the folder, drop it on an offline machine, and it will run with no internet at all.
