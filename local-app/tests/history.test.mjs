import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHistoryStore, initialHistory } from '../history.js';

function browserProfile() {
  let state, initialized = false, transactions = Promise.resolve();
  const channels = new Set();
  class Channel extends EventTarget {
    constructor(name) {
      super();
      this.name = name;
      channels.add(this);
    }

    postMessage(data) {
      for (const channel of channels) {
        if (channel !== this && channel.name === this.name) {
          setImmediate(() => channel.dispatchEvent(new MessageEvent('message', { data })));
        }
      }
    }
  }
  const indexedDB = {
    open() {
      const request = {};
      request.result = {
        createObjectStore() {},
        transaction() {
          const transaction = {};
          const store = {
            get() {
              const get = {};
              transactions = transactions.then(() => {
                get.result = structuredClone(state);
                get.onsuccess();
                transaction.oncomplete();
              });
              return get;
            },
            put(value) { state = structuredClone(value); },
          };
          transaction.objectStore = () => store;
          return transaction;
        },
      };
      queueMicrotask(() => {
        if (!initialized) {
          initialized = true;
          request.onupgradeneeded();
        }
        request.onsuccess();
      });
      return request;
    },
  };
  return () => Object.assign(new EventTarget(), { BroadcastChannel: Channel, indexedDB });
}

const user = content => ({ role: 'user', content });

test('conversation history starts disabled and stores nothing without opt-in', async () => {
  const openTab = browserProfile();
  const store = createHistoryStore(() => {}, openTab());
  assert.deepEqual(await store.read(), initialHistory);
  assert.deepEqual(await store.save(0, [user('private session')]), { state: initialHistory, applied: false });
  assert.deepEqual(await store.clear(), { state: initialHistory, applied: false });
});

test('opt-in, updates, clearing and disabling propagate between tabs and survive reload', async () => {
  const openTab = browserProfile();
  const tabA = createHistoryStore(() => {}, openTab());
  let observed;
  const tabB = createHistoryStore(state => observed?.(state), openTab());
  const nextChange = () => new Promise(resolve => { observed = resolve; });

  let change = nextChange();
  const { state: enabled } = await tabA.setEnabled(true, [user('saved message')]);
  assert.deepEqual(await change, enabled);
  assert.deepEqual((await tabB.read()).messages, [user('saved message')]);
  const reloaded = createHistoryStore(() => {}, openTab());
  assert.deepEqual(await reloaded.read(), enabled);

  change = nextChange();
  const { state: updated } = await tabA.save(enabled.revision, [user('saved update')]);
  assert.deepEqual(await change, updated);

  change = nextChange();
  const { state: cleared } = await tabA.clear();
  assert.deepEqual(await change, cleared);
  assert.deepEqual(cleared.messages, []);
  assert.equal(cleared.enabled, true);

  change = nextChange();
  const { state: disabled } = await tabA.setEnabled(false, []);
  assert.deepEqual(await change, disabled);
  assert.equal(disabled.enabled, false);
  assert.deepEqual(disabled.messages, []);
});

test('a stale tab cannot restore messages after a concurrent clear or opt-out', async () => {
  const openTab = browserProfile();
  const tabA = createHistoryStore(() => {}, openTab());
  const tabB = createHistoryStore(() => {}, openTab());
  const { state } = await tabA.setEnabled(true, [user('first')]);
  const [clear, staleSave] = await Promise.all([
    tabA.clear(),
    tabB.save(state.revision, [user('stale')]),
  ]);
  assert.equal(clear.applied, true);
  assert.equal(staleSave.applied, false);
  assert.deepEqual((await tabA.read()).messages, []);

  await tabB.setEnabled(false, []);
  assert.equal((await tabA.save(clear.state.revision, [user('late')])).applied, false);
  assert.equal((await tabA.setEnabled(true, [user('old migration')], clear.state.revision)).applied, false);
  assert.deepEqual((await tabA.read()).messages, []);
});

test('stored messages are filtered and bounded', async () => {
  const openTab = browserProfile();
  const tab = createHistoryStore(() => {}, openTab());
  const messages = Array.from({ length: 60 }, (_, i) => user(String(i)));
  messages.push(null, { role: 'system', content: 'invalid' }, user(' '), user('x'.repeat(17000)));
  const { state } = await tab.setEnabled(true, messages);
  assert.equal(state.messages.length, 40);
  assert.deepEqual(state.messages[0], user('21'));
  assert.equal(state.messages.at(-1).content.length, 16000);
});
