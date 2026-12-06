const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { normalizeSnifferConfig } = require('../lib/config/normalize');
const { DHTSniffer } = require('../lib/dht-sniffer');
const { CacheManager } = require('../lib/core/cache-manager');

test('normalizeSnifferConfig maps flat config to grouped config', () => {
  const normalized = normalizeSnifferConfig({
    port: 6881,
    address: '0.0.0.0',
    bootstrap: ['1.1.1.1:6881'],
    maximumParallelFetchingTorrent: 7,
    maximumWaitingQueueSize: 123,
    cacheConfig: { fetchedTupleSize: 42 },
    maxMemoryUsage: 1024,
    errorMonitorConfig: { maxRecentErrors: 5 },
    errorHandler: { fake: true }
  });

  assert.strictEqual(normalized.dht.port, 6881);
  assert.strictEqual(normalized.dht.address, '0.0.0.0');
  assert.deepStrictEqual(normalized.dht.bootstrap, ['1.1.1.1:6881']);
  assert.strictEqual(normalized.metadata.maximumParallelFetchingTorrent, 7);
  assert.strictEqual(normalized.metadata.maximumWaitingQueueSize, 123);
  assert.strictEqual(normalized.cache.fetchedTupleSize, 42);
  assert.strictEqual(normalized.cache.fetchedInfoHashSize, 5000);
  assert.strictEqual(normalized.dht.memoryThreshold, 1024);
  assert.deepStrictEqual(normalized.errorMonitorConfig, { maxRecentErrors: 5 });
  assert.strictEqual(normalized.services.errorHandler.fake, true);
});

test('DHTSniffer honors injected cacheManager and does not destroy it', async () => {
  const customCache = new CacheManager({
    fetchedTupleSize: 10,
    fetchedInfoHashSize: 10,
    findNodeCacheSize: 10,
    latestCalledPeersSize: 10,
    usefulPeersSize: 10,
    metadataFetchingCacheSize: 10
  });

  const sniffer = new DHTSniffer({
    cacheManager: customCache,
    enablePerformanceMonitoring: false,
    enableHealthCheck: false
  });

  assert.strictEqual(sniffer.getCacheManager(), customCache);
  assert.strictEqual(typeof sniffer.exportUsefulPeers, 'function');
  assert.deepStrictEqual(sniffer.exportUsefulPeers(), []);

  await sniffer.gracefulShutdown();
  assert.strictEqual(customCache.isDestroyed, false, 'external cache should not be destroyed');
});

test('fetchedInfoHashStorePath loads existing hashes', () => {
  const storePath = path.join(os.tmpdir(), `dht-sniffer-test-${process.pid}.txt`);
  const hash = 'a'.repeat(40);
  fs.writeFileSync(storePath, `${hash}\nnot-a-hash\n`);

  try {
    const sniffer = new DHTSniffer({
      fetchedInfoHashStorePath: storePath,
      enablePerformanceMonitoring: false,
      enableHealthCheck: false
    });
    assert.strictEqual(sniffer.getCacheManager().getFetchedInfoHash().has(hash), true);
    assert.strictEqual(sniffer.getCacheManager().getFetchedInfoHash().size, 1);
  } finally {
    fs.unlinkSync(storePath);
  }
});
