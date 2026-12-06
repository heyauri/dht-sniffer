import { Peer } from '../types/dht';
import { getPeerKey } from '../utils/dht-utils';

/**
 * DHT 节点表
 *
 * 从 PeerManager 中拆出的单一职责：维护节点数组、索引和创建时间。
 * PeerManager 只负责 peer 缓存与节点事件编排。
 */
export class NodeTable {
  private nodes: Peer[] = [];
  private nodesDict: Record<string, number> = {};
  private nodeCreationTimes: Map<string, number> = new Map();

  constructor(
    private readonly maxNodes: number,
    private readonly maxNodeAge: number
  ) {}

  get size(): number {
    return this.nodes.length;
  }

  getNodes(): Peer[] {
    return [...this.nodes];
  }

  getNodesDict(): Record<string, number> {
    return { ...this.nodesDict };
  }

  has(node: Peer): boolean {
    if (!node || !node.host || !node.port) return false;
    return !!this.nodesDict[getPeerKey(node)];
  }

  /**
   * 添加节点，返回是否实际加入
   */
  add(node: Peer): boolean {
    if (!node || !node.host || !node.port) return false;

    const nodeKey = getPeerKey(node);
    if (this.nodesDict[nodeKey]) return false;

    if (this.nodes.length >= this.maxNodes) {
      this.cleanup();
    }
    if (this.nodes.length >= this.maxNodes) {
      return false;
    }

    this.nodes.push(node);
    this.nodesDict[nodeKey] = 1;
    this.nodeCreationTimes.set(nodeKey, Date.now());
    return true;
  }

  /**
   * 用最新的 DHT 节点列表替换当前表
   */
  replace(nodes: Peer[]): void {
    this.nodes = nodes;
    this.nodesDict = {};

    const now = Date.now();
    const nextCreationTimes = new Map<string, number>();
    for (const node of nodes) {
      if (!node || !node.host || !node.port) continue;
      const nodeKey = getPeerKey(node);
      this.nodesDict[nodeKey] = 1;
      // 保留首次见到的时间，避免每次同步都把节点年龄重置
      nextCreationTimes.set(nodeKey, this.nodeCreationTimes.get(nodeKey) || now);
    }
    this.nodeCreationTimes = nextCreationTimes;
  }

  shuffle(): void {
    for (let i = this.nodes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = this.nodes[i];
      this.nodes[i] = this.nodes[j];
      this.nodes[j] = tmp;
    }
  }

  /**
   * 清理过期节点，返回清理数量
   */
  cleanup(now: number = Date.now()): number {
    const before = this.nodes.length;

    this.nodes = this.nodes.filter(node => {
      const nodeKey = getPeerKey(node);
      const creationTime = this.nodeCreationTimes.get(nodeKey);
      if (creationTime && (now - creationTime) > this.maxNodeAge) {
        this.nodeCreationTimes.delete(nodeKey);
        return false;
      }
      return true;
    });

    // 清理创建时间映射中的无效条目
    for (const [nodeKey, creationTime] of this.nodeCreationTimes) {
      if ((now - creationTime) > this.maxNodeAge) {
        this.nodeCreationTimes.delete(nodeKey);
      }
    }

    // 重建索引
    this.nodesDict = {};
    for (const node of this.nodes) {
      this.nodesDict[getPeerKey(node)] = 1;
    }

    return before - this.nodes.length;
  }

  clear(): void {
    this.nodes = [];
    this.nodesDict = {};
    this.nodeCreationTimes.clear();
  }
}
