const test = require('node:test');
const assert = require('node:assert');
const { DHTSniffer } = require('../lib/dht-sniffer');

function waitingItem(port) {
  const infoHash = Buffer.alloc(20, 1);
  return {
    infoHash,
    infoHashStr: infoHash.toString('hex'),
    peer: { host: '1.2.3.4', port }
  };
}

test('importWaitingQueue deduplicates and respects the queue limit', async () => {
  const sniffer = new DHTSniffer({
    maximumWaitingQueueSize: 2,
    maximumParallelFetchingTorrent: 1,
    enablePerformanceMonitoring: false,
    enableHealthCheck: false
  });
  const manager = sniffer.getMetadataManager();

  manager.importWaitingQueue([waitingItem(1), waitingItem(1)]);
  assert.strictEqual(manager.exportWaitingQueue().length, 1, 'duplicate tuple should be ignored');

  manager.importWaitingQueue([waitingItem(2), waitingItem(3), waitingItem(4)]);
  assert.strictEqual(manager.exportWaitingQueue().length, 2, 'queue should be capped');

  const stats = manager.getStats();
  assert.strictEqual(stats.metadataWaitingQueueSize, 2);
  assert.strictEqual(stats.activeFetchingCount, 0);

  await sniffer.gracefulShutdown();
});
