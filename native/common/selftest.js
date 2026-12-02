(async () => {
  const params = new URLSearchParams(location.search);
  const offline = params.get('offline') === '1';
  const model = params.get('model') || 'small';
  const report = { secureContext: isSecureContext, cacheAPI: typeof caches !== 'undefined', offline, origin: location.origin };
  if (!report.secureContext || !report.cacheAPI) throw Error('Contexte local incompatible');
  const { createHistoryStore } = await import(new URL('./history.js', location.href).href);
  const store = createHistoryStore(() => {});
  const wait = async predicate => {
    const deadline = Date.now() + 10000;
    while (!await predicate()) {
      if (Date.now() > deadline) throw Error('Réglage d’historique indisponible');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  const historyKey = 'jarvis-local-history-v1';
  const existing = await store.read();
  if (!existing.enabled && (!offline || localStorage.getItem(historyKey))) {
    if (!localStorage.getItem(historyKey)) {
      localStorage.setItem(historyKey, JSON.stringify(Array.from({length:40}, (_,i) => ({ role:i%2?'assistant':'user', content:`test ${i}` }))));
    }
    if (document.querySelector('#messages .message')) throw Error('Historique rétabli avant consentement');
    document.getElementById('open-settings').click();
    const restore = document.getElementById('restore-history');
    await wait(() => !restore.hidden && !restore.disabled);
    restore.click();
    await wait(async () => (await store.read()).enabled && document.querySelectorAll('#messages .message').length === 40);
    document.getElementById('settings-dialog').close();
  }
  report.history = (await store.read()).messages.length;
  if (report.history !== 40) throw Error('Historique non conservé');
  const worker = new Worker('./inference-worker.js', {type:'module'});
  const result = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { worker.terminate(); reject(Error('Délai de test dépassé')); }, 600000);
    worker.onerror = e => { clearTimeout(timeout); reject(Error(e.message)); };
    worker.onmessage = ({data}) => {
      if (data.type === 'ready') {
        report.modelCached = data.cached;
        worker.postMessage({type:'generate', messages:[{role:'user',content:model === 'balanced' ? 'Réponds uniquement en français : dis bonjour en une courte phrase.' : 'Say hello in one short sentence.'}]});
      } else if (data.type === 'error') { clearTimeout(timeout); reject(Error(data.message)); }
      else if (data.type === 'done') { clearTimeout(timeout); resolve({text:data.text, seconds:data.seconds}); }
    };
    worker.postMessage({type:'load', key:model, offline, native:true});
  });
  worker.terminate();
  if (!result.text.trim()) throw Error('Réponse vide');
  return {...report, ...result, ok:true};
})()
