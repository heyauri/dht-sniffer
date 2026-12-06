import * as crypto from 'crypto';
import { DHTClient, DHTClientOptions } from '../dht/client';
import { getNeighborId, isNodeId, parseNodes, shuffle } from '../utils';
import { NetworkError } from '../types/error';
import { ErrorHandlerImpl } from '../errors/error-handler';
import { PeerManager } from './peer-manager';
import { CacheManager } from './cache-manager';
import { Node, DHTManagerConfig, DHTManagerExtendedConfig } from '../types/dht';
import { BaseManager, ManagerStats } from './base-manager';

// 引导节点
const bootstrapNodes: Node[] = [
  // BitTorrent官方节点
  // { host: 'router.bittorrent.com', port: 6881, id: Buffer.alloc(20) },
  // { host: 'router.utorrent.com', port: 6881, id: Buffer.alloc(20) },
  // { host: 'dht.transmissionbt.com', port: 6881, id: Buffer.alloc(20) },
  // 其他稳定节点
  { host: 'dht.libtorrent.org', port: 25401, id: Buffer.alloc(20) },
  { host: 'dht.aelitis.com', port: 6881, id: Buffer.alloc(20) },
  { host: 'dht.bittorrent.com', port: 6881, id: Buffer.alloc(20) },
  { host: 'dht.addict.ninja', port: 6881, id: Buffer.alloc(20) },
  { host: 'dht.ccc.de', port: 6881, id: Buffer.alloc(20) },
  { host: 'dht.tbtt.org', port: 6881, id: Buffer.alloc(20) },

  // 备用节点
  { host: 'router.bitcomet.com', port: 6881, id: Buffer.alloc(20) },
  { host: 'dht.vuze.com', port: 6881, id: Buffer.alloc(20) },
  { host: 'dht.trackon.org', port: 6881, id: Buffer.alloc(20) },
];

/**
 * DHT管理器 - 负责管理DHT网络逻辑
 */
export class DHTManager extends BaseManager {
  protected config: DHTManagerExtendedConfig;
  private peerManager: PeerManager;
  private cacheManager: CacheManager;
  private client: DHTClient | null;
  // 原始 DHT 实例，仅用于兼容 getDHT() 公开 API
  private dht: any;
  private refreshInterval: NodeJS.Timeout | null;
  private announceInterval: NodeJS.Timeout | null;
  private memoryCleanupInterval: NodeJS.Timeout | null;

  // 新增属性用于refresh机制
  private lastRefreshTime: number = 0;
  private metadataWaitingQueues: any[] = [];
  private metadataManager: any; // 需要注入MetadataManager实例

  // 最近一次收到 DHT 消息的时间，用于健康检查
  private latestReceive: Date | null = null;
  // 进程内固定的 announce infoHash，避免每次 announce 都触发完整 lookup
  private readonly announceInfoHash: string = crypto.randomBytes(20).toString('hex');
  // 记录用户是否显式传入 bootstrapNodes（默认值不应覆盖 k-rpc 的默认引导节点）
  private readonly hasCustomBootstrapNodes: boolean;

  // findNode队列调度相关属性
  private findNodeQueue: Array<{ node: any, nodeId?: Buffer, timestamp: number }> = [];
  // 队列中节点的去重集合，避免同一节点重复排队
  private findNodeQueuedKeys: Set<string> = new Set();
  private isProcessingFindNodeQueue: boolean = false;
  private lastFindNodeTime: number = 0;
  private readonly findNodeInterval: number = 50; // 50ms间隔
  private readonly maxFindNodeQueueSize: number = 10000; // 队列上限，防止节点事件洪峰导致内存膨胀

  constructor(config: DHTManagerConfig, errorHandler: ErrorHandlerImpl, peerManager: PeerManager, cacheManager: CacheManager) {
    super(config, errorHandler);

    this.peerManager = peerManager;
    this.cacheManager = cacheManager;
    this.hasCustomBootstrapNodes = Array.isArray((config as any)?.bootstrapNodes)
      && (config as any).bootstrapNodes.length > 0;

    // 设置默认配置（保留 BaseManager 合并进来的通用配置）
    this.config = Object.assign(this.config, {
      port: 6881,
      bootstrapNodes: bootstrapNodes,
      enableMemoryMonitoring: true,
      memoryThreshold: 100 * 1024 * 1024, // 100MB
      cleanupInterval: 5 * 60 * 1000, // 5分钟
      enableRetry: true,
      maxRetries: 3,
      retryDelay: 1000
    }, config);

    this.client = null;
    this.dht = null;
    this.refreshInterval = null;
    this.announceInterval = null;
    this.memoryCleanupInterval = null;
  }

  /**
   * 启动DHT网络
   */
  start(): void {
    if (this.isDHTRunning()) {
      return;
    }

    try {
      // 自定义 bootstrapNodes 需要转换为 k-rpc 接受的 "host:port" 形式
      const bootstrap = this.config.bootstrap !== undefined
        ? this.config.bootstrap
        : (this.hasCustomBootstrapNodes
          ? this.config.bootstrapNodes.map(node => `${node.host}:${node.port}`)
          : undefined);

      // 创建DHT实例 - 只传递DHT类支持的参数
      const dhtConfig: DHTClientOptions = {
        port: this.config.port,
        bootstrap,
        bootstrapNodes: this.config.bootstrapNodes,
        maxTables: this.config.maxTables,
        maxValues: this.config.maxValues,
        maxPeers: this.config.maxPeers,
        maxAge: this.config.maxAge,
        timeBucketOutdated: this.config.timeBucketOutdated
      };

      this.client = new DHTClient(dhtConfig);
      this.dht = this.client.raw();

      // 设置事件监听
      this.setupEventListeners();

      // 启动定时任务
      this.startPeriodicTasks();

      // 开始监听端口
      this.listen(this.config.port, this.config.address);

      this.emit('started');
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to start DHT: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_start', config: this.config, cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('start', networkError);
      throw networkError;
    }
  }

  /**
   * 停止DHT网络
   */
  stop(): void {
    if (!this.isDHTRunning()) {
      return;
    }

    try {
      // 清除定时任务
      this.clearPeriodicTasks();

      // 停止DHT
      if (this.client) {
        this.client.destroy();
        this.client = null;
        this.dht = null;
      }

      this.findNodeQueue = [];
      this.findNodeQueuedKeys.clear();
      this.isProcessingFindNodeQueue = false;

      this.emit('stopped');
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to stop DHT: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_stop', cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('stop', networkError);
    }
  }

  /**
   * 设置事件监听器
   */
  public setupEventListeners(): void {
    if (!this.client) return;

    // 监听节点事件 - 参考用户提供的代码
    this.client.on('node', (node: any) => {
      // 增加对node的address和port的检查
      if (node && node.host && node.port) {
        this.latestReceive = new Date();
        this.emit('node', node);

        let nodeKey = `${node.host}:${node.port}`;
        if (!this.cacheManager.getFindNodeCache().get(nodeKey) &&
          Math.random() > (this.client?.getPendingCount() || 0) / 10 &&
          this.peerManager.getNodeCount() < 400) {
          this.findNode(node, node.id);
        }
      }
    });

    // 监听peer事件
    this.client.on('peer', (peer: any, infoHash: Buffer) => {
      // 增加对peer的address和port的检查
      if (peer && peer.host && peer.port) {
        this.latestReceive = new Date();
        this.peerManager.addPeer({ infoHash, peer });
        this.emit('peer', { infoHash, peer });
      }
    });

    // 监听get_peers事件 - 参考用户提供的代码
    this.client.on('get_peers', (data: any) => {
      // 增加对peer的address和port的检查
      if (data && data.peer && data.peer.host && data.peer.port) {
        this.latestReceive = new Date();
        this.peerManager.importPeer(data.peer);
        this.emit('infoHash', { infoHash: data.infoHash, peer: data.peer });
      }
    });

    // 监听错误事件
    this.client.on('error', (error: Error) => {
      const networkError = new NetworkError(
        `DHT error: ${error.message}`,
        { operation: 'dht_event', cause: error }
      );
      this.handleError('setupEventListeners', networkError);
      this.emit('error', networkError);
    });

    // 监听警告事件
    this.client.on('warning', (warning: string | Error) => {
      const warningMessage = warning instanceof Error ? warning.message : warning;

      // 特殊处理已知的警告类型
      if (warningMessage.includes('Unknown type: undefined')) {
        // 记录但不传播这种常见的网络噪声
        this.emit('debug', {
          type: 'malformed_message',
          message: warningMessage,
          timestamp: Date.now()
        });
        return;
      }

      if (warningMessage.includes('Unexpected transaction id:')) {
        // 事务ID不匹配，可能是网络延迟或重复响应
        this.emit('debug', {
          type: 'transaction_id_mismatch',
          message: warningMessage,
          timestamp: Date.now()
        });
        return;
      }

      if (warningMessage.includes('Out of order response')) {
        // 响应顺序错误，UDP网络特性
        this.emit('debug', {
          type: 'out_of_order_response',
          message: warningMessage,
          timestamp: Date.now()
        });
        return;
      }

      // 其他警告正常传播
      this.emit('warning', warning);
    });
  }

  /**
   * 启动定时任务
   */
  private startPeriodicTasks(): void {
    // 定期刷新节点
    this.refreshInterval = setInterval(() => {
      this.refreshNodes();
    }, this.config.refreshPeriod);
    this.refreshInterval.unref?.();

    // 定期announce
    this.announceInterval = setInterval(() => {
      // 使用固定的 infoHash 进行 announce：随机 infoHash 每次都找不到历史表，
      // 会触发一次完整 lookup，造成大量无效查询
      const defaultInfoHash = this.config.defaultInfoHash || this.announceInfoHash;
      let announcePort = this.config.defaultPort;
      if (!announcePort) {
        try {
          announcePort = this.client && this.client.isListening() ? this.client.getAddress().port : 6881;
        } catch {
          announcePort = 6881;
        }
      }
      this.announce(defaultInfoHash, announcePort);
    }, this.config.announcePeriod);
    this.announceInterval.unref?.();

    // 定期内存清理
    if (this.config.enableMemoryMonitoring) {
      this.memoryCleanupInterval = setInterval(() => {
        this.performMemoryCleanup();
      }, this.config.cleanupInterval);
      this.memoryCleanupInterval.unref?.();
    }
  }

  /**
   * 清除定时任务
   */
  private clearPeriodicTasks(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
      this.refreshInterval = null;
    }

    if (this.announceInterval) {
      clearInterval(this.announceInterval);
      this.announceInterval = null;
    }

    if (this.memoryCleanupInterval) {
      clearInterval(this.memoryCleanupInterval);
      this.memoryCleanupInterval = null;
    }
  }

  /**
   * 刷新节点
   */
  private refreshNodes(): void {
    if (!this.client || !this.isDHTRunning()) return;

    const operationKey = 'refreshNodes';
    this.executeWithRetry(async () => {
      // 更新节点列表
      let nodes = this.client!.getNodes();
      this.peerManager.updateNodes();

      // 随机打乱节点顺序
      const shuffledNodes = [...nodes];
      shuffle(shuffledNodes);

      // 获取配置参数
      const refreshTime = this.config.refreshTime || 30000; // 默认30秒
      const now = Date.now();

      // 条件性执行findNode（仅在达到刷新间隔时执行，并记录本次执行时间）
      if (now - (this.lastRefreshTime || 0) >= refreshTime) {
        shuffledNodes.forEach(node => {
          const shouldCallFindNode = nodes.length < 5 ||
            (this.peerManager.shouldCallFindNode(node) &&
              nodes.length < 400 &&
              Math.random() > (this.client!.getPendingCount()) / 12);

          if (shouldCallFindNode) {
            this.findNode(node, this.client!.nodeId);
          }
        });

        this.lastRefreshTime = now;
      }

      // 节点数量过少时重新引导
      if (nodes.length <= 3) {
        this.client!.bootstrap(true);
      }

      // 处理元数据等待队列
      if (this.metadataWaitingQueues?.length > 100) {
        shuffle(this.metadataWaitingQueues);
      }

      // 提升元数据获取效率
      this.boostMetadataFetching();

      // 导入有用的peers
      this.importUsefulPeers();

      this.emit('refresh');
    }, operationKey);
  }

  /**
   * 提升元数据获取效率
   */
  private boostMetadataFetching(): void {
    if (!this.metadataManager) return;

    try {
      this.metadataManager.boostMetadataFetching();
    } catch (error) {
      this.handleError('boostMetadataFetching', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * 导入有用的peers
   */
  private importUsefulPeers(): void {
    if (!this.peerManager) return;

    try {
      this.peerManager.importUsefulPeers();
    } catch (error) {
      this.handleError('importUsefulPeers', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * 向DHT网络声明资源
   */
  public announce(infoHash: string, port: number, callback?: (err: Error | null) => void): void {
    if (!this.isDHTRunning()) {
      const error = new NetworkError('DHT is not running', { operation: 'announce', infoHash });
      this.handleError('announce', error);
      if (callback) callback(error);
      return;
    }

    this.executeWithRetry(
      async () => {
        this.client!.announce(infoHash, port, (err: Error | null) => {
          if (err) {
            this.handleError('announce', err, { infoHash, port });
            if (callback) callback(err);
          } else {
            this.emit('announce', { infoHash, port });
            if (callback) callback(null);
          }
        });
      },
      'announce',
      { infoHash, port }
    );
  }

  /**
   * 查找节点 - 参考原始dht-sniffer实现，添加队列调度机制
   */
  findNode(node: any, nodeId?: Buffer): void {
    if (!this.client || !this.isDHTRunning()) return;
    if (!node || !node.host || !node.port) return;

    const nodeKey = `${node.host}:${node.port}`;
    if (this.findNodeQueuedKeys.has(nodeKey)) return;

    // 队列满时丢弃最旧的请求，避免节点事件洪峰导致队列无界增长
    while (this.findNodeQueue.length >= this.maxFindNodeQueueSize) {
      const dropped = this.findNodeQueue.shift();
      if (dropped && dropped.node) {
        this.findNodeQueuedKeys.delete(`${dropped.node.host}:${dropped.node.port}`);
      }
    }

    // 将请求加入队列
    this.findNodeQueue.push({
      node,
      nodeId,
      timestamp: Date.now()
    });
    this.findNodeQueuedKeys.add(nodeKey);

    // 如果队列处理器未运行，启动它
    if (!this.isProcessingFindNodeQueue) {
      this.processFindNodeQueue();
    }
  }

  /**
   * 处理findNode队列
   */
  private processFindNodeQueue(): void {
    if (this.isProcessingFindNodeQueue) return;

    this.isProcessingFindNodeQueue = true;

    const processNext = () => {
      if (this.findNodeQueue.length === 0) {
        this.isProcessingFindNodeQueue = false;
        return;
      }

      const now = Date.now();
      const timeSinceLastFindNode = now - this.lastFindNodeTime;

      // 检查是否达到间隔时间
      if (timeSinceLastFindNode >= this.findNodeInterval) {
        let request = this.findNodeQueue.shift(); // 先进先出
        if (request && request.node) {
          this.findNodeQueuedKeys.delete(`${request.node.host}:${request.node.port}`);
        }
        // 丢弃积压过久的请求，避免处理早已失效的节点
        while (request && now - request.timestamp > 60000) {
          request = this.findNodeQueue.shift();
          if (request && request.node) {
            this.findNodeQueuedKeys.delete(`${request.node.host}:${request.node.port}`);
          }
        }
        if (request) {
          this.executeFindNodeRequest(request.node, request.nodeId);
          this.lastFindNodeTime = now;
        }
      }

      // 继续处理下一个请求
      setTimeout(processNext, Math.max(0, this.findNodeInterval - timeSinceLastFindNode)).unref?.();
    };

    // 开始处理
    setTimeout(processNext, 0).unref?.();
  }

  /**
   * 执行单个findNode请求
   */
  private executeFindNodeRequest(node: any, nodeId?: Buffer): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      if (!this.peerManager.shouldCallFindNode(node)) return;
      this.peerManager.markNodeAsCalled(node);
      // 获取或生成目标ID：优先使用传入节点的邻居ID，否则使用随机目标以扩大节点覆盖
      const target = nodeId !== undefined && nodeId.length === 20
        ? getNeighborId(nodeId, this.client.nodeId)
        : crypto.randomBytes(20);

      // 通过门面发送查询，业务层不再感知 k-rpc 消息结构
      this.client.sendFindNode(node, target, (err: any, reply: any) => {
        try {
          if (node && node.id && this.client && this.client.hasNode(node.id) && isNodeId(node.id, 20)) {
            if (err && (err.code === 'EUNEXPECTEDNODE' || err.code === 'ETIMEDOUT')) {
              this.client.removeNode(node.id);
            }
          }
        } catch (e) {
          // do nothing
        }

        if (reply && reply.r && reply.r.nodes) {
          const nodes = parseNodes(reply.r.nodes, 20);
          for (const node of nodes) {
            if (isNodeId(node.id, 20)) {
              this.peerManager.importPeer(node);
            }
          }
        }
      });

      this.emit('findNode', node, target);
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to find node: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_find_node', node, cause: error instanceof Error ? error : new Error(String(error)) },
        true
      );
      this.handleError('findNode', networkError);
    }
  }

  /**
   * 查找peers - 对应原始dht的lookup方法
   */
  lookup(infoHash: Buffer, callback?: (err: Error | null, totalNodes?: number) => void): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      this.client.lookup(infoHash, (err: Error | null, totalNodes?: number) => {
        if (err) {
          const networkError = new NetworkError(
            `DHT lookup failed for ${infoHash.toString('hex')}: ${err.message}`,
            { operation: 'dht_lookup', infoHash: infoHash.toString('hex'), cause: err }
          );
          this.handleError('lookup', networkError);
          this.emit('error', networkError);
        }

        if (callback) {
          callback(err, totalNodes);
        }
      });

      this.emit('lookup', infoHash);
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to lookup: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_lookup', infoHash: infoHash.toString('hex'), cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('lookup', networkError);
    }
  }

  /**
   * 获取peer
   */
  getPeers(infoHash: Buffer): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      // DHT 类没有 getPeers 方法，get_peers 查询通过 lookup 完成
      this.client.lookup(infoHash);
      this.emit('getPeers', infoHash);
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to get peers: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_get_peers', infoHash: infoHash.toString('hex'), cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('getPeers', networkError);
    }
  }

  /**
   * 以 target 为目标发起 find_node 查询，收集距离 target 最近的节点
   */
  findNodesByTarget(target: Buffer): void {
    if (!this.client || !this.isDHTRunning() || !Buffer.isBuffer(target) || target.length !== 20) return;

    try {
      this.client.queryClosest(target, () => {
        // 结果会通过 k-rpc 的 node 事件进入节点表
      });
      this.emit('findNodeTarget', target);
    } catch (error) {
      this.handleError('findNodesByTarget', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * 导出节点
   */
  exportNodes(): any[] {
    return this.peerManager.exportNodes();
  }

  /**
   * 导入节点
   */
  importNodes(nodes: any[]): void {
    this.peerManager.importNodes(nodes);
  }

  /**
   * 导出peers
   */
  exportPeers(): any[] {
    return this.peerManager.exportPeers();
  }

  /**
   * 导入peers
   */
  importPeers(peers: any[]): void {
    this.peerManager.importPeers(peers);
  }
  /**
   * 导入peer
   */
  importPeer(peer: any): void {
    this.peerManager.importPeer(peer);
  }

  /**
   * Bootstrap DHT网络
   */
  bootstrap(populate: boolean = true): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      this.client.bootstrap(populate);
      if (this.config.enhanceBootstrap) {
        this.config.bootstrapNodes?.forEach(node => {
          this.findNode(node);
        });
      }

      this.emit('bootstrap', populate);
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to bootstrap: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_bootstrap', populate, cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('bootstrap', networkError);
    }
  }

  /**
   * 刷新DHT网络
   */
  refresh(): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      // DHT类没有refresh方法，使用bootstrap来刷新网络连接
      this.client.bootstrap(true);
      this.emit('refresh');
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to refresh: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_refresh', cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('refresh', networkError);
    }
  }

  /**
   * 添加节点
   */
  addNode(node: any): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      this.client.addNode(node);
      this.emit('addNode', node);
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to add node: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_add_node', peer: node, cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('addNode', networkError);
    }
  }

  /**
   * 移除节点
   */
  removeNode(nodeId: Buffer): void {
    if (!this.client || !this.isDHTRunning()) return;

    try {
      this.client.removeNode(nodeId);
      this.emit('removeNode', nodeId);
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to remove node: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_remove_node', nodeId: nodeId.toString('hex'), cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('removeNode', networkError);
    }
  }

  /**
   * 获取DHT统计信息
   */
  getDHTStats(): any {
    const peerStats = {
      ...this.peerManager.getStatsLite(),
      ...this.peerManager.getPeerStats()
    };

    return {
      isRunning: this.isDHTRunning(),
      dht: this.client ? {
        nodes: this.client.getNodes().length,
        pendingCalls: this.client.getPendingCount(),
        listening: this.client.isListening(),
        destroyed: this.client.isDestroyed()
      } : null,
      ...peerStats
    };
  }

  /**
   * 获取DHT传输层门面
   */
  getClient(): DHTClient | null {
    return this.client;
  }

  /**
   * 获取原始DHT实例（兼容旧 API）
   */
  getDHT(): any {
    return this.dht;
  }

  /**
   * 检查是否正在运行
   */
  isDHTRunning(): boolean {
    return this.client !== null;
  }

  /**
   * 公共方法：检查是否正在运行
   */
  getIsRunning(): boolean {
    return this.isDHTRunning();
  }

  /**
   * 获取DHT地址信息
   */
  address(): any {
    if (!this.client || !this.isDHTRunning()) return null;

    try {
      return this.client.getAddress();
    } catch (error) {
      const networkError = new NetworkError(
        `Failed to get address: ${error instanceof Error ? error.message : String(error)}`,
        { operation: 'dht_address', cause: error instanceof Error ? error : new Error(String(error)) }
      );
      this.handleError('address', networkError);
      return null;
    }
  }

  /**
   * 检查DHT是否准备好
   */
  isReady(): boolean {
    return this.client ? this.client.isReady() : false;
  }

  /**
   * 最近一次收到 DHT 消息的时间戳（毫秒），从未收到时为 0
   */
  getLastReceiveTime(): number {
    return this.latestReceive ? this.latestReceive.getTime() : 0;
  }

  /**
   * 检查 DHT 是否正在监听
   */
  isListening(): boolean {
    return this.client ? this.client.isListening() : false;
  }

  /**
   * 监听端口
   */
  listen(port?: number, address?: string, callback?: () => void): void {
    if (!this.client) return;

    this.executeWithRetry(async () => {
      // 验证和转换参数类型
      const validatedPort = typeof port === 'number' && port > 0 && port <= 65535 ? port : undefined;
      const validatedAddress = typeof address === 'string' && address.trim() !== '' ? address.trim() : undefined;

      if (validatedPort && validatedAddress && callback) {
        this.client!.listen(validatedPort, validatedAddress, callback);
      } else if (validatedPort && callback) {
        this.client!.listen(validatedPort, callback);
      } else if (validatedPort) {
        this.client!.listen(validatedPort);
      } else {
        this.client!.listen();
      }
      this.emit('listening');
    }, 'listen', { port, address });
  }



  /**
   * 执行内存清理
   */
  public performMemoryCleanup(): void {
    if (!this.config.enableMemoryMonitoring) return;

    const memoryUsage = process.memoryUsage();
    const threshold = this.config.memoryThreshold || 100 * 1024 * 1024;

    // 检查内存使用情况
    if (memoryUsage.heapUsed > threshold) {
      this.emit('memoryWarning', {
        heapUsed: memoryUsage.heapUsed,
        heapTotal: memoryUsage.heapTotal,
        external: memoryUsage.external,
        rss: memoryUsage.rss,
        threshold
      });

      // 执行清理操作
      this.cleanupMemory();
      // 使用BaseManager的通用内存清理功能
      super.performMemoryCleanup();
    }
  }

  /**
   * 清理内存
   */
  private cleanupMemory(): void {
    // 清理PeerManager中的过期节点
    if (this.peerManager && typeof this.peerManager.cleanupOldNodes === 'function') {
      this.peerManager.cleanupOldNodes();
    }

    // 清理DHT中的过期节点
    if (this.client) {
      const now = Date.now();
      const maxAge = 30 * 60 * 1000; // 30分钟

      for (const node of this.client.getNodes()) {
        if (node.seen && (now - node.seen) > maxAge) {
          this.client.removeNode(node.id);
        }
      }
    }

    // pending 队列由 k-rpc 自身管理，内部结构没有时间戳，不能安全裁剪

    // 强制垃圾回收（如果可用）
    if (global.gc) {
      global.gc();
    }

    this.emit('memoryCleaned');
  }

  /**
   * 获取内存使用统计
   */
  getMemoryStats(): any {
    const memoryUsage = process.memoryUsage();
    const threshold = this.config.memoryThreshold || 100 * 1024 * 1024;

    return {
      heapUsed: memoryUsage.heapUsed,
      heapTotal: memoryUsage.heapTotal,
      external: memoryUsage.external,
      rss: memoryUsage.rss,
      threshold,
      usagePercentage: Math.round((memoryUsage.heapUsed / threshold) * 100),
      isMemoryWarning: memoryUsage.heapUsed > threshold
    };
  }

  /**
   * 获取管理器名称
   */
  protected getManagerName(): string {
    return 'DHTManager';
  }

  /**
   * 执行清理操作
   */
  protected performCleanup(): void {
    // DHT特定的清理逻辑（如果需要）
  }

  /**
   * 清理数据
   */
  protected clearData(): void {
    // DHT特定的数据清理（如果需要）
  }

  /**
   * 获取统计信息
   */
  getStats(): ManagerStats & any {
    return {
      ...this.getStatsLite(),
      ...this.getDHTStats()
    };
  }

  /**
   * DHT特定的错误处理
   */
  protected handleDHTError(operation: string, error: any, context?: any): void {
    const networkError = new NetworkError(
      `DHT operation failed: ${operation}`,
      { operation, ...context, cause: error instanceof Error ? error : new Error(String(error)) }
    );

    super.handleError(operation, networkError, context);
  }

  /**
   * 执行深度清理
   */
  protected performDeepCleanup(): void {
    try {
      // 深度清理只清理内存，不能停止 DHT，否则嗅探会永久中断
      this.cleanupMemory();
      super.performDeepCleanup();
    } catch (error) {
      this.handleDHTError('performDeepCleanup', error);
    }
  }

  /**
   * 销毁管理器
   */
  destroy(): void {
    this.stop();
    // 复用基类销毁逻辑，确保定期清理定时器被释放
    super.destroy();
  }
}

// 导出DHTManagerConfig类型
export type { DHTManagerConfig } from '../types/dht';