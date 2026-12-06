import { EventEmitter } from 'events';
import * as crypto from 'crypto';
import { DHT } from './dht';

/**
 * DHT 传输层门面
 *
 * 业务层（DHTManager/PeerManager）此前直接访问 k-rpc 的 `_rpc.pending`、
 * `_rpc.nodes`、`_bootstrap` 等内部字段。这里把内部结构收敛到一个稳定的
 * 接口中，便于升级依赖、替换实现以及单元测试 mock。
 */
export interface DHTClientOptions {
  port?: number;
  bootstrap?: boolean | string[];
  bootstrapNodes?: Array<{ host: string; port: number }>;
  maxTables?: number;
  maxValues?: number;
  maxPeers?: number;
  maxAge?: number;
  timeBucketOutdated?: number;
  [key: string]: any;
}

export interface DHTClientNode {
  id?: Buffer;
  host: string;
  port: number;
  [key: string]: any;
}

const FORWARDED_EVENTS = [
  'node',
  'peer',
  'get_peers',
  'error',
  'warning',
  'listening',
  'ready',
  'announce_peer',
  'find_node',
  'announce',
  'lookup',
  'put',
  'get'
];

export class DHTClient extends EventEmitter {
  private dht: any;
  readonly nodeId: Buffer;

  constructor(options: DHTClientOptions = {}) {
    super();

    this.dht = new DHT(options);
    this.nodeId = this.dht.nodeId;

    for (const event of FORWARDED_EVENTS) {
      this.dht.on(event, (...args: any[]) => this.emit(event, ...args));
    }
  }

  /**
   * 原始 DHT 实例（仅用于兼容旧的公开 API，业务代码不应使用）
   */
  raw(): any {
    return this.dht;
  }

  listen(...args: any[]): void {
    this.dht.listen(...args);
  }

  destroy(callback?: () => void): void {
    this.dht.destroy(callback);
  }

  isListening(): boolean {
    return !!(this.dht && this.dht.listening);
  }

  isReady(): boolean {
    return !!(this.dht && this.dht.ready);
  }

  isDestroyed(): boolean {
    return !!(this.dht && this.dht.destroyed);
  }

  getAddress(): any {
    return this.dht.address();
  }

  getNodes(): DHTClientNode[] {
    const nodes = this.dht && this.dht._rpc && this.dht._rpc.nodes;
    return nodes && typeof nodes.toArray === 'function' ? nodes.toArray() : [];
  }

  getPendingCount(): number {
    const pending = this.dht && this.dht._rpc && this.dht._rpc.pending;
    return Array.isArray(pending) ? pending.length : 0;
  }

  addNode(node: { host: string; port: number; id?: Buffer }): void {
    this.dht.addNode(node);
  }

  removeNode(nodeId: Buffer): void {
    this.dht.removeNode(nodeId);
  }

  hasNode(nodeId: Buffer): boolean {
    const nodes = this.dht && this.dht._rpc && this.dht._rpc.nodes;
    return !!(nodes && typeof nodes.get === 'function' && nodes.get(nodeId));
  }

  /**
   * 发送 find_node 查询
   */
  sendFindNode(node: DHTClientNode, target: Buffer, callback: (err: any, reply: any) => void): void {
    const message = {
      t: crypto.randomBytes(4),
      y: 'q',
      q: 'find_node',
      a: {
        id: this.nodeId,
        target
      }
    };
    this.dht._rpc.query(node, message, callback);
  }

  /**
   * 以 target 为目标迭代查找最近节点
   */
  queryClosest(target: Buffer, callback?: (err: any, totalNodes?: number) => void): void {
    this.dht._rpc.closest(target, {
      q: 'find_node',
      a: { id: this.nodeId, target }
    }, null, callback || (() => { }));
  }

  bootstrap(populate: boolean = true): void {
    this.dht._bootstrap(populate);
  }

  announce(infoHash: string | Buffer, port: number, callback?: (err: Error | null) => void): void {
    this.dht.announce(infoHash, port, callback);
  }

  lookup(infoHash: Buffer, callback?: (err: Error | null, totalNodes?: number) => void): any {
    return this.dht.lookup(infoHash, callback);
  }
}
