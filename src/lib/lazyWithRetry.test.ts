import assert from 'node:assert/strict';
import test from 'node:test';
import {
  importWithRetry,
  isDynamicImportError,
  type StorageLike,
} from './lazyWithRetry';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('isDynamicImportError recognizes dynamic import and chunk load errors', () => {
  assert.equal(
    isDynamicImportError(
      new TypeError(
        'Failed to fetch dynamically imported module: https://example.run.app/src/components/video/VideoStudioWorkspace.tsx'
      )
    ),
    true
  );
  assert.equal(
    isDynamicImportError(new Error('Importing a module script failed.')),
    true
  );
  assert.equal(
    isDynamicImportError(new Error('ChunkLoadError: Loading chunk 42 failed.')),
    true
  );
  assert.equal(
    isDynamicImportError(new Error('Outdated Optimize Dep')),
    true
  );
  assert.equal(
    isDynamicImportError(new TypeError('Cannot read properties of undefined')),
    false
  );
});

test('importWithRetry recovers on subsequent attempt after transient dynamic import failure', async () => {
  let calls = 0;
  let reloaded = false;
  const storage = createMemoryStorage();

  const result = await importWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) {
        throw new TypeError(
          'Failed to fetch dynamically imported module: /src/components/video/VideoStudioWorkspace.tsx'
        );
      }
      return { ok: true };
    },
    {
      retryDelaysMs: [1, 1],
      sleep: async () => {},
      storage,
      triggerReload: () => {
        reloaded = true;
      },
    }
  );

  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 3);
  assert.equal(reloaded, false);
});

test('importWithRetry does not retry non-import runtime errors', async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      importWithRetry(
        async () => {
          calls += 1;
          throw new Error('Syntax or runtime error inside component');
        },
        {
          retryDelaysMs: [1, 1],
          sleep: async () => {},
          storage: createMemoryStorage(),
          triggerReload: () => {
            throw new Error('Should not reload');
          },
        }
      ),
    /Syntax or runtime error/
  );
  assert.equal(calls, 1);
});

test('importWithRetry triggers guarded reload once after retries exhausted and respects cooldown', async () => {
  const storage = createMemoryStorage();
  let reloads = 0;
  let currentTime = 1_000_000;

  const failingImporter = async () => {
    throw new TypeError(
      'Failed to fetch dynamically imported module: /src/components/video/VideoStudioWorkspace.tsx'
    );
  };

  // First exhausted failure triggers reload once
  await assert.rejects(() =>
    importWithRetry(failingImporter, {
      retryDelaysMs: [1],
      sleep: async () => {},
      storage,
      now: () => currentTime,
      cooldownMs: 15_000,
      triggerReload: () => {
        reloads += 1;
      },
    })
  );
  assert.equal(reloads, 1);

  // Within cooldown window, does NOT trigger an infinite reload loop
  currentTime += 5_000;
  await assert.rejects(() =>
    importWithRetry(failingImporter, {
      retryDelaysMs: [1],
      sleep: async () => {},
      storage,
      now: () => currentTime,
      cooldownMs: 15_000,
      triggerReload: () => {
        reloads += 1;
      },
    })
  );
  assert.equal(reloads, 1);
});
