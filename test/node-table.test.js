const test = require('node:test');
const assert = require('node:assert');
const { NodeTable } = require('../lib/core/node-table');

test('NodeTable deduplicates and respects max size', () => {
  const table = new NodeTable(2, 60_000);

  assert.strictEqual(table.add({ host: '1.1.1.1', port: 1 }), true);
  assert.strictEqual(table.add({ host: '1.1.1.1', port: 1 }), false);
  assert.strictEqual(table.add({ host: '2.2.2.2', port: 2 }), true);
  assert.strictEqual(table.add({ host: '3.3.3.3', port: 3 }), false);
  assert.strictEqual(table.size, 2);
  assert.strictEqual(table.has({ host: '1.1.1.1', port: 1 }), true);
});

test('NodeTable replace/cleanup/clear', () => {
  const table = new NodeTable(10, -1);
  table.replace([
    { host: '1.1.1.1', port: 1 },
    { host: '2.2.2.2', port: 2 }
  ]);
  assert.strictEqual(table.size, 2);

  // maxNodeAge = -1 时所有节点都应过期
  assert.strictEqual(table.cleanup(), 2);
  assert.strictEqual(table.size, 0);

  table.add({ host: '3.3.3.3', port: 3 });
  table.clear();
  assert.strictEqual(table.size, 0);
  assert.deepStrictEqual(table.getNodes(), []);
});
