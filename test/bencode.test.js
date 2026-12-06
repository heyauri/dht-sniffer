const test = require('node:test');
const assert = require('node:assert');
const bencode = require('../lib/bencode');

test('bencode exposes named and default exports', () => {
  assert.strictEqual(typeof bencode.encode, 'function');
  assert.strictEqual(typeof bencode.decode, 'function');
  assert.strictEqual(typeof bencode.default.encode, 'function');
  assert.strictEqual(typeof bencode.default.decode, 'function');
});

test('bencode roundtrip keeps data intact', () => {
  const source = { a: 1, b: 'hello', c: [1, 2, 3], d: { e: 'x' } };
  const decoded = bencode.decode(bencode.encode(source));

  assert.strictEqual(decoded.a, 1);
  assert.strictEqual(Buffer.from(decoded.b).toString('utf8'), 'hello');
  assert.deepStrictEqual(decoded.c, [1, 2, 3]);
  assert.strictEqual(Buffer.from(decoded.d.e).toString('utf8'), 'x');
});
