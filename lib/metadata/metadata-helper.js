(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports", "../utils/dht-utils", "net", "./ut_metadata", "../bittorrent-protocol", "../bencode", "crypto", "../errors/error-types"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.fetch = fetch;
    exports.parseMetaData = parseMetaData;
    const dht_utils_1 = require("../utils/dht-utils");
    const net = require("net");
    const ut_metadata_1 = require("./ut_metadata");
    const bittorrent_protocol_1 = require("../bittorrent-protocol");
    const bencode = require("../bencode");
    const crypto = require("crypto");
    const error_types_1 = require("../errors/error-types");
    function isPrivateAddress(host) {
        if (!host)
            return false;
        const ipVersion = net.isIP(host);
        if (ipVersion === 4) {
            const parts = host.split('.').map(Number);
            const [a, b] = parts;
            return a === 10 ||
                a === 127 ||
                a === 0 ||
                (a === 169 && b === 254) ||
                (a === 172 && b >= 16 && b <= 31) ||
                (a === 192 && b === 168) ||
                (a === 100 && b >= 64 && b <= 127);
        }
        if (ipVersion === 6) {
            const normalized = host.toLowerCase();
            return normalized === '::1' ||
                normalized.startsWith('fc') ||
                normalized.startsWith('fd') ||
                normalized.startsWith('fe80');
        }
        return false;
    }
    function fetch(target, config) {
        return new Promise((resolve, reject) => {
            const peer = target.peer;
            const infoHash = target.infoHash;
            const timeoutMs = config.downloadMaxTime || 30000;
            if (config.blockPrivateAddresses && isPrivateAddress(peer.host || peer.address || '')) {
                reject(new error_types_1.MetadataError(`Refusing to connect to private address ${peer.host}`, {
                    operation: 'metadata_fetch',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex')
                }, false));
                return;
            }
            let wire = null;
            let settled = false;
            const finish = (error, metadata) => {
                if (settled)
                    return;
                settled = true;
                if (error) {
                    reject(error);
                }
                else {
                    resolve(metadata);
                }
            };
            const cleanup = () => {
                if (wire) {
                    try {
                        wire.destroy();
                    }
                    catch (_a) {
                    }
                    wire = null;
                }
                socket.destroy();
            };
            const socket = net.createConnection(peer.port, peer.host || peer.address);
            socket.setTimeout(timeoutMs);
            socket.on('connect', () => {
                wire = new bittorrent_protocol_1.default();
                socket.pipe(wire).pipe(socket);
                wire.use(ut_metadata_1.default);
                wire.handshake(infoHash, (0, dht_utils_1.getRandomId)());
                wire.ut_metadata.on('metadata', (metadata) => {
                    finish(null, Buffer.from(metadata));
                    cleanup();
                });
                wire.ut_metadata.on('warning', (err) => {
                    finish(new error_types_1.MetadataError(`Metadata warning: ${err.message || err}`, {
                        operation: 'metadata_fetch',
                        peer: { host: peer.host, port: peer.port },
                        infoHash: infoHash.toString('hex')
                    }, true));
                    cleanup();
                });
                wire.on('error', (err) => {
                    finish(new error_types_1.NetworkError(`Protocol error: ${err.message || err}`, {
                        operation: 'metadata_protocol',
                        peer: { host: peer.host, port: peer.port },
                        infoHash: infoHash.toString('hex')
                    }, true));
                    cleanup();
                });
                wire.on('handshake', (_infoHash, _peerId) => {
                    wire.ut_metadata.fetch();
                });
            });
            socket.on('error', function (err) {
                finish(new error_types_1.NetworkError(`Socket error: ${err.message || err}`, {
                    operation: 'socket_connect',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex')
                }, true));
                cleanup();
            });
            socket.on('timeout', function () {
                finish(new error_types_1.TimeoutError(`Connection timeout to ${peer.host}:${peer.port}`, {
                    operation: 'socket_connect',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex'),
                    timeoutMs
                }));
                cleanup();
            });
            socket.once('close', function (hadError) {
                finish(new error_types_1.NetworkError(hadError ? 'Socket closed with error' : 'Socket closed before metadata was received', {
                    operation: 'socket_close',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex'),
                    hadError
                }, true));
            });
        });
    }
    const MAX_FILES = 10000;
    const MAX_TEXT_BYTES = 1024;
    const MAX_PATH_COMPONENTS = 64;
    function toText(value) {
        if (value === undefined || value === null)
            return '';
        if (typeof value === 'string')
            return value;
        if (ArrayBuffer.isView(value)) {
            const buffer = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
            const limited = buffer.length > MAX_TEXT_BYTES ? buffer.subarray(0, MAX_TEXT_BYTES) : buffer;
            return limited.toString('utf8');
        }
        return String(value);
    }
    function toPath(value) {
        if (Array.isArray(value)) {
            return value.slice(0, MAX_PATH_COMPONENTS).map(toText).join('/');
        }
        return toText(value);
    }
    function parseMetaData(rawMetadata) {
        const metadata = bencode.decode(rawMetadata);
        if (!metadata || !metadata.info) {
            throw new error_types_1.MetadataError('Invalid metadata: missing info dictionary', {
                operation: 'metadata_parse'
            });
        }
        const infoHash = crypto.createHash('sha1').update(bencode.encode(metadata["info"])).digest();
        let torrentType = "single";
        let filePaths = [];
        let size = 0;
        const info = metadata.info;
        if (Array.isArray(info.files)) {
            torrentType = "multiple";
            const arr = [];
            for (const item of info.files) {
                if (!item || arr.length >= MAX_FILES)
                    break;
                if (item['path']) {
                    const str = toPath(item['path']);
                    if (str !== '') {
                        arr.push(str);
                    }
                }
                const length = item['length'];
                if (typeof length === 'number' && Number.isSafeInteger(length) && length > 0) {
                    size += length;
                }
            }
            filePaths = arr;
        }
        else if (info.files) {
            if (info.files['path']) {
                filePaths = [toPath(info.files['path'])];
            }
        }
        else if (!info.files && info["length"]) {
            size = info.length;
            filePaths.push(toText(info.name));
        }
        return {
            infoHash,
            name: toText(info.name),
            size,
            torrentType: torrentType,
            filePaths,
            info,
            rawMetadata
        };
    }
});
