import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AutoConfig, env } from '../vendor/transformers.min.js';
import { MODELS, modelURL } from '../models.js';

test('the shipped Transformers bundle finds pinned model metadata without network access', async () => {
  const keys = new Map([
    [modelURL('small', 'config.json'), 'llama'],
    [modelURL('balanced', 'config.json'), 'qwen3'],
  ]);
  const cacheLookups = [];
  env.useFS = env.useFSCache = env.useBrowserCache = false;
  env.useCustomCache = true;
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.customCache = {
    async match(url) {
      cacheLookups.push(url);
      if (keys.has(url)) return Response.json({ model_type: keys.get(url), vocab_size: 100 });
    },
    async put() {},
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Network access was unexpected'); };
  try {
    for (const [key, model] of Object.entries(MODELS)) {
      const config = await AutoConfig.from_pretrained(model.id, { revision: model.revision, local_files_only: true });
      assert.equal(config.model_type, keys.get(modelURL(key, 'config.json')));
    }
    assert.ok([...keys.keys()].every(url => cacheLookups.includes(url)));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
