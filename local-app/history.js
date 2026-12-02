import { restoreHistory } from './models.js';

const database = 'jarvis-local-conversation';
const table = 'settings';
const key = 'conversation';
const signal = 'jarvis-local-conversation-change';
export const initialHistory = Object.freeze({ enabled: false, revision: 0, messages: [] });

export function createHistoryStore(onChange, browser = globalThis) {
  let connection;
  let channel;
  try { channel = new browser.BroadcastChannel(signal); } catch {}

  function open() {
    connection ??= new Promise((resolve, reject) => {
      if (!browser.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const request = browser.indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(table);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Conversation storage unavailable'));
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          connection = undefined;
        };
        resolve(request.result);
      };
    }).catch(error => { connection = undefined; throw error; });
    return connection;
  }

  async function transaction(change) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(table, change ? 'readwrite' : 'readonly');
      const store = tx.objectStore(table);
      const request = store.get(key);
      let state, applied = false;
      request.onsuccess = () => {
        state = request.result ?? initialHistory;
        const next = change?.(state);
        if (next) {
          state = { ...next, revision: state.revision + 1 };
          store.put(state, key);
          applied = true;
        }
      };
      tx.oncomplete = () => {
        if (applied) {
          try {
            if (channel) channel.postMessage(state.revision);
            else browser.localStorage.setItem(signal, String(state.revision));
          } catch {}
        }
        resolve({ state, applied });
      };
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Conversation storage unavailable'));
    });
  }

  const read = () => transaction().then(({ state }) => state);
  const refresh = () => read().then(onChange).catch(() => {});
  channel?.addEventListener('message', refresh);
  browser.addEventListener('focus', refresh);
  browser.addEventListener('storage', event => { if (!channel && event.key === signal) refresh(); });
  return {
    read,
    setEnabled: (enabled, messages, revision) => transaction(state => {
      if (revision !== undefined && state.revision !== revision) return null;
      return { enabled, messages: enabled ? restoreHistory(messages) : [] };
    }),
    clear: () => transaction(state => state.enabled ? { enabled: true, messages: [] } : null),
    save: (revision, messages) => transaction(state => {
      if (!state.enabled || state.revision !== revision) return null;
      return { enabled: true, messages: restoreHistory(messages) };
    }),
  };
}
