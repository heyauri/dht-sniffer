import { ErrorHandlerImpl } from '../errors/error-handler';
import { ValidationError, ErrorType } from '../types/error';
import { Peer, PeerManagerConfig } from '../types/dht';
import { getPeerKey } from '../utils/dht-utils';
import { shuffle } from '../utils/array-utils';
import { BaseManager, BaseManagerConfig, ManagerStats } from './base-manager';
import { NodeTable } from './node-table';

/**
 * 节点管理器配置接口
 */
export interface PeerManagerExtendedConfig extends PeerManagerConfig, BaseManagerConfig { }


/**
 * Peer管理器 - 负责管理DHT节点和peer
 */
export class PeerManager extends BaseManager {
  protected config: PeerManagerExtendedConfig;
  private dht: any;
  private cacheManager: any;
  private nodeTable: NodeTable;

  constructor(config: PeerManagerExtendedConfig, dht: any, cacheManager: any, errorHandler?: ErrorHandlerImpl) {
    super(config, errorHandler);

    this.dht = dht;
    this.cacheManager = cacheManager;

    // 合并节点相关默认配置，缺少这些值会导致 find_node 永远不触发
    // 注意保留 BaseManager 合并进来的默认配置
    this.config = Object.assign(this.config, {
      maxNodes: 10000,
      nodeRefreshTime: 5 * 60 * 1000,
      findNodeProbability: 0.1,
      maxNodeAge: 24 * 60 * 60 * 1000
    }, config);

    this.nodeTable = new NodeTable(
      this.config.maxNodes,
      this.config.maxNodeAge || 24 * 60 * 60 * 1000
    );
  }

  /**
   * 导入peer
   */
  importPeer(peer: Peer): void {
    if (!peer || !peer.host || !peer.port) {
      this.handleError('importPeer', new ValidationError('Invalid peer data', { peer }), { peer, errorType: ErrorType.VALIDATION });
      return;
    }

    const peerKey = getPeerKey(peer);
    if (!this.nodeTable.has(peer)) {
      try {
        if (this.dht && typeof this.dht.addNode === 'function') {
          this.dht.addNode({ host: peer.host, port: peer.port });
        }
        this.addNode(peer);

        // 注意：缓存值为 {peer, infoHash} 结构，不能直接传 peer
        this.cacheManager.addPeerToCache(peerKey, { peer });
      } catch (error) {
        this.handleError('importPeer', error, { peer, errorType: ErrorType.NETWORK });
      }
    }
  }

  /**
   * 导入有用的peers
   */
  importUsefulPeers(): void {
    if (!this.cacheManager || !this.cacheManager.getUsefulPeers) {
      this.handleError('importUsefulPeers', new ValidationError('Cache manager not available', { operation: 'importUsefulPeers' }), { errorType: ErrorType.VALIDATION });
      return;
    }

    try {
      const usefulPeers = this.cacheManager.getUsefulPeers();
      const peers = shuffle([...usefulPeers.values()]);
      const pendingCount = this.getPendingCount();

      for (const entry of peers) {
        // 缓存中保存的是 {peer, infoHash} 结构
        const peer = entry && entry.peer;
        if (!peer) continue;
        if (Math.random() > Math.min(0.99, (pendingCount / 50 + this.nodeTable.size / 500))) {
          this.importPeer(peer);
        }
      }
    } catch (error) {
      this.handleError('importUsefulPeers', error, { errorType: ErrorType.SYSTEM });
    }
  }

  /**
   * 导出有用的peers
   */
  exportUsefulPeers(): Peer[] {
    const usefulPeers = this.cacheManager.getUsefulPeers();
    const peers: Peer[] = [];
    for (const [_key, value] of usefulPeers) {
      // 增加对peer的address和port的检查
      if (value.peer && value.peer.host && value.peer.port) {
        // 返回包含完整信息的peer对象
        peers.push({
          ...value.peer,
        });
      }
    }
    return peers;
  }

  /**
   * 更新节点列表
   */
  updateNodes(): void {
    if (!this.dht) {
      this.handleError('updateNodes', new ValidationError('DHT client not available', { operation: 'updateNodes' }), { errorType: ErrorType.VALIDATION });
      return;
    }

    try {
      this.nodeTable.replace(this.getAllNodes());
      this.nodeTable.shuffle();
    } catch (error) {
      this.handleError('updateNodes', error, { errorType: ErrorType.NETWORK });
    }
  }

  /**
   * 获取节点数量
   */
  getNodeCount(): number {
    return this.nodeTable.size;
  }

  /**
   * 获取节点字典
   */
  getNodesDict(): Record<string, number> {
    return this.nodeTable.getNodesDict();
  }

  /**
   * 获取所有节点
   */
  getNodes(): Peer[] {
    return this.nodeTable.getNodes();
  }

  /**
   * 检查是否需要扩展节点
   */
  shouldExpandNodes(lastReceiveTime: Date): boolean {
    const timeDiff = Date.now() - lastReceiveTime.getTime();
    return this.nodeTable.size < 5 || timeDiff > this.config.nodeRefreshTime;
  }

  /**
   * 检查是否需要调用findNode
   */
  shouldCallFindNode(node: Peer): boolean {
    const nodeKey = `${node.host}:${node.port}`;
    const findNodeCache = this.cacheManager.getFindNodeCache();
    const latestCalledPeers = this.cacheManager.getLatestCalledPeers();

    const pendingCount = this.getPendingCount();

    return !findNodeCache.get(nodeKey) &&
      !latestCalledPeers.get(nodeKey) &&
      Math.random() > this.config.findNodeProbability + pendingCount / 10 &&
      this.nodeTable.size < this.config.maxNodes;
  }

  /**
   * 标记节点为已调用
   */
  markNodeAsCalled(node: Peer): void {
    const nodeKey = `${node.host}:${node.port}`;
    const findNodeCache = this.cacheManager.getFindNodeCache();
    const latestCalledPeers = this.cacheManager.getLatestCalledPeers();

    findNodeCache.set(nodeKey, 1);
    latestCalledPeers.set(nodeKey, 1);
  }

  /**
   * 检查节点数量是否过少
   */
  isNodeCountCritical(): boolean {
    return this.nodeTable.size <= 3;
  }

  /**
   * 设置DHT实例
   */
  setDHT(dht: any): void {
    this.dht = dht;
  }

  /**
   * 获取 DHT 待处理请求数（兼容 DHTClient 与旧 DHT 实例）
   */
  private getPendingCount(): number {
    if (!this.dht) return 0;
    if (typeof this.dht.getPendingCount === 'function') {
      return this.dht.getPendingCount();
    }
    return this.dht._rpc?.pending?.length || 0;
  }

  /**
   * 获取 DHT 节点列表（兼容 DHTClient 与旧 DHT 实例）
   */
  private getAllNodes(): Peer[] {
    if (!this.dht) return [];
    if (typeof this.dht.getNodes === 'function') {
      return this.dht.getNodes();
    }
    return this.dht._rpc?.nodes?.toArray() || [];
  }

  /**
   * 清理过期节点
   */
  cleanup(): void {
    try {
      const cleanedNodes = this.nodeTable.cleanup();

      this.emit('cleanupCompleted', {
        remainingNodes: this.nodeTable.size,
        cleanedNodes
      });
    } catch (error) {
      this.handleError('cleanup', error, { errorType: ErrorType.SYSTEM });
    }
  }

  /**
   * 添加节点
   */
  addNode(node: Peer): void {
    if (!node || !node.host || !node.port) {
      this.handleError('addNode', new ValidationError('Invalid node data', { node }), { node, errorType: ErrorType.VALIDATION });
      return;
    }

    try {
      if (this.nodeTable.add(node)) {
        this.emit('node', node);
      }
    } catch (error) {
      this.handleError('addNode', error, { node, errorType: ErrorType.SYSTEM });
    }
  }

  /**
   * 添加peer
   */
  addPeer(peerInfo: { peer: Peer; infoHash: Buffer }): void {
    if (!peerInfo || !peerInfo.peer || !peerInfo.infoHash) {
      this.handleError('addPeer', new ValidationError('Invalid peer info', { peerInfo }), { peerInfo, errorType: ErrorType.VALIDATION });
      return;
    }

    // 增加对peer的address和port的检查
    if (!peerInfo.peer.host || !peerInfo.peer.port) {
      this.handleError('addPeer', new ValidationError('Peer address or port is undefined', { peer: peerInfo.peer }), { peer: peerInfo.peer, errorType: ErrorType.VALIDATION });
      return;
    }

    try {
      const { peer, infoHash } = peerInfo;
      const peerKey = getPeerKey(peer);

      // 添加到缓存
      this.cacheManager.addPeerToCache(peerKey, { peer, infoHash });
      this.emit('peer', { infoHash, peer });
    } catch (error) {
      this.handleError(
        'addPeer',
        error instanceof Error ? error : new Error(String(error)),
        { peerInfo, errorType: ErrorType.CACHE }
      );
    }
  }

  /**
   * 导出节点
   */
  exportNodes(): Peer[] {
    // 增加对node的address和port的检查
    return this.nodeTable.getNodes().filter(node => node && node.host && node.port);
  }


  /**
   * 导入节点
   */
  importNodes(nodes: Peer[]): void {
    if (!Array.isArray(nodes)) {
      this.handleError('importNodes', new ValidationError('Nodes must be an array', { nodes }), { nodes, errorType: ErrorType.VALIDATION });
      return;
    }

    try {
      for (const node of nodes) {
        // 增加对node的address和port的检查
        if (!node || !node.host || !node.port) {
          this.handleError('importNodes', new ValidationError('Node address or port is undefined', { node }), { node, errorType: ErrorType.VALIDATION });
          continue;
        }
        this.addNode(node);
      }
    } catch (error) {
      this.handleError(
        'importNodes',
        error instanceof Error ? error : new Error(String(error)),
        { nodes, errorType: ErrorType.SYSTEM }
      );
    }
  }

  /**
   * 导出peers
   */
  exportPeers(): Peer[] {
    return this.exportUsefulPeers();
  }

  /**
   * 导入peers
   */
  importPeers(peers: Peer[]): void {
    if (!Array.isArray(peers)) {
      this.handleError('importPeers', new ValidationError('Peers must be an array', { peers }), { peers, errorType: ErrorType.VALIDATION });
      return;
    }

    try {
      for (const peer of peers) {
        this.importPeer(peer);
      }
    } catch (error) {
      this.handleError(
        'importPeers',
        error instanceof Error ? error : new Error(String(error)),
        { peers, errorType: ErrorType.CACHE }
      );
    }
  }

  /**
   * 获取节点统计信息
   */
  getPeerStats() {
    return {
      nodeCount: this.nodeTable.size,
      peerCount: this.cacheManager.getPeerCount(),
      // 轻量统计，避免 stats 链路重复采集内存信息
      cacheStats: this.cacheManager.getCacheStats()
    };
  }

  /**
   * 清理节点数据
   */
  clearPeerData(): void {
    this.nodeTable.clear();
    this.emit('peerDataCleared');
  }

  /**
   * 清理过期节点
   */
  public cleanupOldNodes(): void {
    this.nodeTable.cleanup();
  }

  /**
   * 获取管理器名称
   */
  protected getManagerName(): string {
    return 'PeerManager';
  }

  /**
   * 执行清理操作
   */
  protected performCleanup(): void {
    try {
      // 清理过期节点
      this.cleanupOldNodes();

      // 检查内存使用情况
      if (this.config.enableMemoryMonitoring) {
        // 内存使用检查由基类处理
      }
    } catch (error) {
      this.handleError('performCleanup', error instanceof Error ? error : new Error(String(error)), { errorType: ErrorType.SYSTEM });
    }
  }

  /**
   * 清理数据
   */
  protected clearData(): void {
    this.clearPeerData();
  }

  /**
   * 获取统计信息
   */
  getStats(): ManagerStats & any {
    return {
      ...this.getStatsLite(),
      ...this.getPeerStats()
    };
  }

  /**
   * 节点特定的错误处理
   */
  protected handlePeerError(operation: string, error: any, context?: any): void {
    const peerError = new ValidationError(
      `Peer operation failed: ${operation}`,
      { operation, ...context, cause: error instanceof Error ? error : new Error(String(error)) }
    );

    super.handleError(operation, peerError, context);
  }

  /**
   * 执行深度清理
   */
  protected performDeepCleanup(): void {
    try {
      // 清理所有节点和peer
      this.clearPeerData();

      // 调用父类的深度清理
      super.performDeepCleanup();
    } catch (error) {
      this.handlePeerError('performDeepCleanup', error);
    }
  }
}