const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const crypto = require('node:crypto');

const bencodeModule = require('../lib/bencode');
const bencode = bencodeModule.default || bencodeModule;
const metadataHelper = require('../lib/metadata/metadata-helper');
const ProtocolModule = require('../lib/bittorrent-protocol');
const Protocol = ProtocolModule.default || ProtocolModule;
const utMetadataModule = require('../lib/metadata/ut_metadata');
const utMetadata = utMetadataModule.default || utMetadataModule;

function startMetadataPeer(info, onSocket) {
  const torrent = bencode.encode({ info });
  const infoHash = crypto.createHash('sha1').update(bencode.encode(info)).digest();
  const peerId = crypto.randomBytes(20);

  const server = net.createServer(socket => {
    if (onSocket) {
      onSocket(socket);
      return;
    }
    const wire = new Protocol();
    socket.pipe(wire).pipe(socket);
    wire.use(utMetadata);
    wire.ut_metadata.setMetadata(torrent);
    wire.handshake(infoHash, peerId);
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        server,
        infoHash,
        port: server.address().port,
        close: () => new Promise(done => server.close(done))
      });
    });
  });
}

test('fetch metadata from a peer and parse it', async () => {
  const info = { name: 'unit.bin', length: 2048, 'piece length': 16384, pieces: Buffer.alloc(20, 1) };
  const peer = await startMetadataPeer(info);

  try {
    const raw = await metadataHelper.fetch(
      { infoHash: peer.infoHash, peer: { host: '127.0.0.1', port: peer.port } },
      { downloadMaxTime: 5000 }
    );
    assert.ok(Buffer.isBuffer(raw));

    const parsed = metadataHelper.parseMetaData(raw);
    assert.strictEqual(parsed.name, 'unit.bin');
    assert.strictEqual(parsed.size, 2048);
    assert.strictEqual(parsed.infoHash.toString('hex'), peer.infoHash.toString('hex'));
  } finally {
    await peer.close();
  }
});

test('fetch rejects promptly when the peer closes without metadata', async () => {
  const peer = await startMetadataPeer(
    { name: 'x', length: 1, pieces: Buffer.alloc(20) },
    socket => socket.once('data', () => socket.end())
  );

  const started = Date.now();
  try {
    await assert.rejects(
      metadataHelper.fetch(
        { infoHash: Buffer.alloc(20), peer: { host: '127.0.0.1', port: peer.port } },
        { downloadMaxTime: 3000 }
      )
    );
    assert.ok(Date.now() - started < 2000, 'should reject on close instead of waiting for timeout');
  } finally {
    await peer.close();
  }
});

test('fetch rejects private addresses when blockPrivateAddresses is enabled', async () => {
  await assert.rejects(
    metadataHelper.fetch(
      { infoHash: Buffer.alloc(20), peer: { host: '127.0.0.1', port: 1 } },
      { downloadMaxTime: 1000, blockPrivateAddresses: true }
    ),
    /private address/
  );
});

test('parseMetaData truncates oversized text fields', () => {
  const longName = 'a'.repeat(5000);
  const raw = bencode.encode({ info: { name: longName, length: 1, pieces: Buffer.alloc(20) } });
  const parsed = metadataHelper.parseMetaData(raw);
  assert.ok(parsed.name.length <= 1024, 'name should be truncated: ' + parsed.name.length);
});

test('parseMetaData caps the number of files', () => {
  const files = [];
  for (let i = 0; i < 10050; i++) {
    files.push({ length: 1, path: [Buffer.from(`f${i}`)] });
  }
  const raw = bencode.encode({ info: { name: 'many', files, 'piece length': 16384, pieces: Buffer.alloc(20) } });
  const parsed = metadataHelper.parseMetaData(raw);
  assert.ok(parsed.filePaths.length <= 10000, 'filePaths should be capped: ' + parsed.filePaths.length);
});
