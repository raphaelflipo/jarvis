import { prepareWeights } from './download.js';
import { MODEL_CACHE, MODELS, boundedHistory } from './models.js';
import { engineURL } from './engine.js';

let tokenizer, model, modelKey, engine, busy = false;
let storageWarning = false;
function warnStorage() {
  if (!storageWarning) postMessage({ type: 'cache-warning' });
  storageWarning = true;
}
const modelStorage = {
  async match(request) {
    try { return await (await caches.open(MODEL_CACHE)).match(request); }
    catch { warnStorage(); return undefined; }
  },
  async put(request, response) {
    try { await (await caches.open(MODEL_CACHE)).put(request, response); }
    catch { warnStorage(); }
  },
};

async function loadEngine(native) {
  const url = file => engineURL(file, import.meta.url, native);
  const library = await import(url('transformers.min.js'));
  const { env } = library;
  env.useBrowserCache = false;
  env.useCustomCache = true;
  env.customCache = modelStorage;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.backends.onnx.wasm.wasmPaths = native ? new URL('./vendor/', import.meta.url).href : {
    mjs: url('ort-wasm-simd-threaded.jsep.mjs'),
    wasm: url('ort-wasm-simd-threaded.jsep.wasm'),
  };
  return library;
}

const send = (type, extra = {}) => postMessage({ type, ...extra });
self.onmessage = async ({ data }) => {
  if (busy) return;
  busy = true;
  let phase = data.type;
  try {
    if (data.type === 'load') {
      const selected = MODELS[data.key];
      if (!selected) throw new Error('Modèle inconnu');
      modelKey = data.key;
      if (!engine) {
        phase = 'engine';
        engine = await loadEngine(Boolean(data.native));
        phase = 'load';
      }
      const { AutoTokenizer, AutoModelForCausalLM, env } = engine;
      env.allowLocalModels = Boolean(data.offline);
      env.allowRemoteModels = !data.offline;
      storageWarning = false;
      const options = { revision: selected.revision, local_files_only: data.offline,
        progress_callback: p => { if (p.status === 'progress') send('progress', { file: p.file, loaded: p.loaded, total: p.total, progress: p.progress }); } };
      if (!data.offline) await prepareWeights(data.key, p => send('progress', p));
      tokenizer = await AutoTokenizer.from_pretrained(selected.id, options);
      tokenizer.truncation_side = 'left';
      model = await AutoModelForCausalLM.from_pretrained(selected.id, { ...options, device: 'wasm', dtype: 'q8' });
      send('ready');
    } else if (data.type === 'generate') {
      if (!model || !tokenizer) throw new Error('Chargez d’abord un modèle.');
      const history = boundedHistory(data.messages);
      const prompt = tokenizer.apply_chat_template([
        { role: 'system', content: 'You are Jarvis, a helpful local assistant. Reply briefly in the language of the user. You cannot browse the web or control other apps. Be honest when unsure.' },
        ...history,
      ], { tokenize: false, add_generation_prompt: true, enable_thinking: false });
      const inputs = tokenizer(prompt, { truncation: true, max_length: 1024 });
      const start = performance.now();
      const streamer = new engine.TextStreamer(tokenizer, { skip_prompt: true, skip_special_tokens: true,
        callback_function: text => send('token', { text }) });
      const sampling = modelKey === 'balanced' ? { do_sample: true, temperature: 0.7, top_p: 0.8, top_k: 20 } : { do_sample: false };
      const output = await model.generate({ ...inputs, ...sampling, max_new_tokens: 192, repetition_penalty: 1.08, streamer });
      const generated = output.tolist()[0].slice(inputs.input_ids.dims[1]);
      send('done', { text: tokenizer.decode(generated, { skip_special_tokens: true }), seconds: (performance.now() - start) / 1000, tokens: generated.length });
    }
  } catch (error) {
    send('error', { message: String(error.message || error).slice(0, 500), phase });
  } finally { busy = false; }
};
