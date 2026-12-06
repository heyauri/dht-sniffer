import { getRandomId } from "../utils/dht-utils";
import * as net from 'net';
import ut_metadata from './ut_metadata';
import Protocol from '../bittorrent-protocol';
import * as bencode from '../bencode';
import * as crypto from 'crypto';
import { NetworkError, TimeoutError, MetadataError } from '../errors/error-types';
import { Peer, ParsedMetadata } from '../types';

export interface MetadataFetchTarget {
    infoHash: Buffer;
    peer: Peer;
}

export interface MetadataFetchConfig {
    downloadMaxTime?: number;
    /** 是否拒绝连接私网/回环地址（默认 false） */
    blockPrivateAddresses?: boolean;
}

/**
 * 判断是否为私网/回环/链路本地地址（仅处理 IP 字面量，不做 DNS 解析）
 */
function isPrivateAddress(host: string): boolean {
    if (!host) return false;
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

export function fetch(target: MetadataFetchTarget, config: MetadataFetchConfig): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const peer = target.peer;
        const infoHash = target.infoHash;
        const timeoutMs = config.downloadMaxTime || 30000;

        if (config.blockPrivateAddresses && isPrivateAddress(peer.host || peer.address || '')) {
            reject(new MetadataError(
                `Refusing to connect to private address ${peer.host}`,
                {
                    operation: 'metadata_fetch',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex')
                },
                false
            ));
            return;
        }

        let wire: any = null;
        let settled = false;

        const finish = (error: Error | null, metadata?: Buffer) => {
            if (settled) return;
            settled = true;
            if (error) {
                reject(error);
            } else {
                resolve(metadata!);
            }
        };

        const cleanup = () => {
            if (wire) {
                try {
                    wire.destroy();
                } catch {
                    // ignore
                }
                wire = null;
            }
            socket.destroy();
        };

        const socket = net.createConnection(peer.port, peer.host || peer.address);
        socket.setTimeout(timeoutMs);

        socket.on('connect', () => {
            wire = new Protocol() as any;
            socket.pipe(wire).pipe(socket)
            // initialize the extension
            wire.use(ut_metadata)
            // all `ut_metadata` functionality can now be accessed at wire.ut_metadata
            // handshake
            wire.handshake(infoHash, getRandomId());
            // 'metadata' event will fire when the metadata arrives and is verified to be correct!
            wire.ut_metadata.on('metadata', (metadata: Buffer) => {
                finish(null, Buffer.from(metadata));
                cleanup();
            });

            // optionally, listen to the 'warning' event if you want to know that metadata is
            // probably not going to arrive for one of the above reasons.
            wire.ut_metadata.on('warning', (err: any) => {
                finish(new MetadataError(
                    `Metadata warning: ${err.message || err}`,
                    {
                        operation: 'metadata_fetch',
                        peer: { host: peer.host, port: peer.port },
                        infoHash: infoHash.toString('hex')
                    },
                    true
                ));
                cleanup();
            });

            wire.on('error', (err: Error) => {
                finish(new NetworkError(
                    `Protocol error: ${err.message || err}`,
                    {
                        operation: 'metadata_protocol',
                        peer: { host: peer.host, port: peer.port },
                        infoHash: infoHash.toString('hex')
                    },
                    true
                ));
                cleanup();
            });

            // handle handshake
            wire.on('handshake', (_infoHash: Buffer, _peerId: Buffer) => {
                // ask the peer to send us metadata
                (wire as any).ut_metadata.fetch()
            });
        });

        socket.on('error', function (err: Error) {
            finish(new NetworkError(
                `Socket error: ${err.message || err}`,
                {
                    operation: 'socket_connect',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex')
                },
                true
            ));
            cleanup();
        });

        socket.on('timeout', function () {
            finish(new TimeoutError(
                `Connection timeout to ${peer.host}:${peer.port}`,
                {
                    operation: 'socket_connect',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex'),
                    timeoutMs
                }
            ));
            cleanup();
        });

        socket.once('close', function (hadError: boolean) {
            // 连接正常关闭但始终没有收到元数据时必须结束 Promise，
            // 否则会永久占用一个元数据并发槽位
            finish(new NetworkError(
                hadError ? 'Socket closed with error' : 'Socket closed before metadata was received',
                {
                    operation: 'socket_close',
                    peer: { host: peer.host, port: peer.port },
                    infoHash: infoHash.toString('hex'),
                    hadError
                },
                true
            ));
        });
    });
}


// 元数据来自不可信 peer，解析时需要限制规模，防止恶意 torrent 造成内存问题
const MAX_FILES = 10000;
const MAX_TEXT_BYTES = 1024;
const MAX_PATH_COMPONENTS = 64;

/**
 * 将 bencode 解码出的字节序列转为文本
 * 本地 bencode 解码返回 Uint8Array，直接 toString() 会得到逗号分隔的数字串
 */
function toText(value: any): string {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value;
    if (ArrayBuffer.isView(value)) {
        const buffer = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        const limited = buffer.length > MAX_TEXT_BYTES ? buffer.subarray(0, MAX_TEXT_BYTES) : buffer;
        return limited.toString('utf8');
    }
    return String(value);
}

/**
 * 解析 torrent 路径，path 字段通常是字节序列数组
 */
function toPath(value: any): string {
    if (Array.isArray(value)) {
        return value.slice(0, MAX_PATH_COMPONENTS).map(toText).join('/');
    }
    return toText(value);
}

export function parseMetaData(rawMetadata: Buffer): ParsedMetadata {
    const metadata = (bencode as any).decode(rawMetadata) as any;
    if (!metadata || !metadata.info) {
        throw new MetadataError('Invalid metadata: missing info dictionary', {
            operation: 'metadata_parse'
        });
    }

    // metadata from bittorrent-protocol pkg is slightly different from the original
    const infoHash = crypto.createHash('sha1').update((bencode as any).encode(metadata["info"])).digest();
    let torrentType = "single";
    let filePaths: string[] = [];
    let size = 0;
    const info = metadata.info;

    if (Array.isArray(info.files)) {
        torrentType = "multiple";
        const arr: string[] = [];
        for (const item of info.files) {
            if (!item || arr.length >= MAX_FILES) break;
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
        torrentType: torrentType as 'single' | 'multiple',
        filePaths,
        info,
        rawMetadata
    };
}
