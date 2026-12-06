import * as fs from 'fs';
import * as path from 'path';
import * as metadataHelper from '../metadata/metadata-helper';
import { NetworkError, TimeoutError, MetadataError } from '../types/error';
import { ErrorHandlerImpl } from '../errors/error-handler';
import { MetadataWaitingItem, MetadataManagerConfig, MetadataStats } from '../types/metadata';
import { BaseManager, BaseManagerConfig, ManagerStats } from './base-manager';
import { ErrorType } from '../types/error';

/**
 * 元数据管理器配置接口
 */
export interface MetadataManagerExtendedConfig extends MetadataManagerConfig, BaseManagerConfig {}


/**
 * 元数据管理器 - 负责管理元数据获取逻辑
 */
export class MetadataManager extends BaseManager {
  protected config: MetadataManagerExtendedConfig;
  private cacheManager: any;
  private metadataWaitingQueues: MetadataWaitingItem[];
  private metadataFetchingDict: Record<string, number>;
  private aggressiveLimit: number;
  // 队列去重键集合，避免同一 (peer, infoHash) 重复入队
  private queuedKeys: Set<string> = new Set();
  // 每个 infoHash 在队列中的条目数，用于 O(1) 获取唯一 infoHash 数
  private waitingInfoHashCounts: Map<string, number> = new Map();
  // 真实在途抓取数（aggressive 模式下与 infoHash 数不一致）
  private activeFetchCount: number = 0;

  protected startTime: number;
  private totalFetchCount: number;
  private successFetchCount: number;
  private failedFetchCount: number;
  private retryCount: Record<string, number>;
  
  constructor(config: MetadataManagerExtendedConfig, errorHandler: ErrorHandlerImpl, cacheManager: any) {
    super(config, errorHandler);
    
    // 设置默认配置（保留 BaseManager 合并进来的通用配置）
    this.config = Object.assign(this.config, {
      enableRetry: true,
      // 默认不对同一个 peer 反复重试，失败后换 peer 更高效
      maxRetries: 0,
      retryDelay: 1000,
      retryBackoffFactor: 2,
      enablePerformanceMonitoring: true,
      performanceMonitoringInterval: 30000,
      maxConcurrentRequests: 50,
      requestTimeout: 30000,
      enableMemoryOptimization: true,
      memoryCleanupThreshold: 1000
    }, config);
    
    this.cacheManager = cacheManager;
    
    this.metadataWaitingQueues = [];
    this.metadataFetchingDict = {};
    this.retryCount = {};
    
    const aggressiveLevel = this.config.aggressiveLevel;
    this.aggressiveLimit = aggressiveLevel && aggressiveLevel > 0 
      ? aggressiveLevel * this.config.maximumParallelFetchingTorrent 
      : 0;
    
    // 让元数据配置真正作用于重试器（此前 maxRetries/retryDelay 只校验未生效）
    if (this.retryManager) {
      this.retryManager.updateConfig({
        enableRetry: this.config.enableRetry !== false,
        maxRetries: this.config.maxRetries ?? 0,
        retryDelay: this.config.retryDelay ?? 1000,
        retryBackoffFactor: this.config.retryBackoffFactor ?? 2,
        requestTimeout: (this.config.downloadMaxTime || 30000) + 1000
      });
    }

    this.startTime = Date.now();
    this.totalFetchCount = 0;
    this.successFetchCount = 0;
    this.failedFetchCount = 0;

    this.loadFetchedInfoHashStore();
    
    // 启动性能监控
    if (this.config.enablePerformanceMonitoring) {
      this.startPerformanceMonitoring();
    }
  }
  
  /**
   * 添加元数据到等待队列
   */
  addQueuingMetadata(infoHash: Buffer, peer: any, reverse = false): void {
    if (this.isDestroyed) return;
    if (!infoHash || !peer || !peer.host || !peer.port) return;

    const arr = this.metadataWaitingQueues;
    const infoHashStr = infoHash.toString('hex');
    const obj: MetadataWaitingItem = { infoHash, peer, infoHashStr, enqueuedAt: Date.now() };
    const queueKey = this.getNextFetchingKey(obj);

    // 同一 (peer, infoHash) 的任务不重复入队
    if (this.queuedKeys.has(queueKey)) return;

    reverse ? arr.unshift(obj) : arr.push(obj);
    this.queuedKeys.add(queueKey);
    this.trackWaitingItem(obj);

    // 超出队列上限时淘汰最旧的项
    if (this.config.maximumWaitingQueueSize > 0) {
      while (arr.length > this.config.maximumWaitingQueueSize) {
        const dropped = arr.shift();
        if (!dropped) break;
        this.queuedKeys.delete(this.getNextFetchingKey(dropped));
        this.untrackWaitingItem(dropped);
      }
    }

    this.dispatchMetadata();
    this.boostMetadataFetching();
  }
  
  /**
   * 从磁盘加载已抓取的 infoHash（可选）
   */
  private loadFetchedInfoHashStore(): void {
    const storePath = this.config.fetchedInfoHashStorePath;
    if (!storePath) return;

    try {
      const dir = path.dirname(storePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (!fs.existsSync(storePath)) return;

      const content = fs.readFileSync(storePath, 'utf8');
      const cache = this.cacheManager.getFetchedInfoHash();
      for (const line of content.split(/\r?\n/)) {
        const key = line.trim();
        if (/^[0-9a-f]{40}$/i.test(key)) {
          cache.set(key, 1);
        }
      }
    } catch (error) {
      this.handleError('loadFetchedInfoHashStore', error);
    }
  }

  /**
   * 将成功抓取的 infoHash 追加到磁盘（可选）
   */
  private persistFetchedInfoHash(infoHashStr: string): void {
    const storePath = this.config.fetchedInfoHashStorePath;
    if (!storePath) return;

    try {
      fs.appendFile(storePath, `${infoHashStr}\n`, () => {
        // 持久化失败不影响抓取主流程
      });
    } catch {
      // ignore
    }
  }

  /**
   * 分发元数据获取任务
   */
  private dispatchMetadata(): void {
    // 使用循环跳过重复/已获取的队列项，避免大队列导致递归过深
    while (true) {
      const fetchings = Object.keys(this.metadataFetchingDict);

      // 按真实在途连接数限流
      if (this.activeFetchCount >= this.config.maximumParallelFetchingTorrent) {
        return;
      }

      const nextFetching = this.metadataWaitingQueues.pop();
      if (!nextFetching) return;

      const { infoHash, infoHashStr, peer } = nextFetching;
      const nextFetchingKey = this.getNextFetchingKey(nextFetching);
      this.queuedKeys.delete(nextFetchingKey);
      this.untrackWaitingItem(nextFetching);

      // 检查是否正在获取相同的infohash
      if (Reflect.has(this.metadataFetchingDict, infoHashStr)) {
        if (this.aggressiveLimit > 0 && this.aggressiveLimit > fetchings.length) {
          // AGGRESSIVE CHOICE: 继续获取这个元数据
        } else {
          // 追加回队列尾部（O(1)），避免大队列下 unshift 的 O(n) 搬移
          this.metadataWaitingQueues.push(nextFetching);
          this.queuedKeys.add(nextFetchingKey);
          this.trackWaitingItem(nextFetching);

          // 防止重复infohash的无限分发
          const metadataFetchingCache = this.cacheManager.getMetadataFetchingCache();
          if (!metadataFetchingCache.get(infoHashStr)) {
            metadataFetchingCache.set(infoHashStr, 1);
            continue;
          }
          return;
        }
      }

      // 检查是否已经获取过
      const fetchedTuple = this.cacheManager.getFetchedTuple();
      const fetchedInfohash = this.cacheManager.getFetchedInfoHash();

      if (this.config.ignoreFetched) {
        if (fetchedTuple.get(nextFetchingKey)) {
          this.cacheManager.incrementFetchedTupleHit();
          continue;
        }
        this.cacheManager.incrementFetchedTupleMiss();

        if (fetchedInfohash.get(infoHashStr)) {
          this.cacheManager.incrementFetchedInfoHashHit();
          continue;
        }
        this.cacheManager.incrementFetchedInfoHashMiss();
      }

      // 最近失败过的同一 (peer, infoHash) 暂时跳过
      if (this.cacheManager.getMetadataFailureCache().get(nextFetchingKey)) {
        continue;
      }

      // 记录获取状态
      if (!this.metadataFetchingDict[infoHashStr]) {
        this.metadataFetchingDict[infoHashStr] = 1;
      } else if (this.aggressiveLimit > 0) {
        this.metadataFetchingDict[infoHashStr] += 1;
      }

      // 注意：fetchedTuple 只在抓取成功后写入，避免失败后长期无法重试

      // 执行获取
      this.fetchMetadata(infoHash, peer, infoHashStr, nextFetchingKey);
      return;
    }
  }
  
  /**
   * 执行元数据获取
   */
  private async fetchMetadata(infoHash: Buffer, peer: any, infoHashStr: string, fetchingKey: string): Promise<void> {
    if (this.isDestroyed) return;

    this.activeFetchCount++;
    this.totalFetchCount++;
    const fetchStartTime = Date.now();
    
    try {
      // 使用通用重试机制执行获取
      const metadata = await this.executeWithRetry(
        () => metadataHelper.fetch({ infoHash, peer }, this.config),
        'fetchMetadata',
        { infoHash: infoHashStr, peer: `${peer.host}:${peer.port}` }
      );
      
      if (metadata === undefined) return;
      
      this.successFetchCount++;
      this.emit('metadata', { infoHash, metadata });
      
      const fetchedInfohash = this.cacheManager.getFetchedInfoHash();
      const fetchedTuple = this.cacheManager.getFetchedTuple();
      
      // 只有成功才标记该 tuple 已抓取
      fetchedTuple.set(fetchingKey, 1);
      fetchedInfohash.set(infoHashStr, 1);
      this.persistFetchedInfoHash(infoHashStr);
      // 统一通过 addPeerToCache 写入，保证缓存值为 {peer, infoHash} 结构
      this.cacheManager.addPeerToCache(`${peer.host}:${peer.port}`, { peer, infoHash });
      
      // 已抓取的重复队列项由 dispatch 的 fetchedInfoHash 检查惰性跳过，
      // 避免每次成功都做 O(n) 的全队列过滤
      
      // 记录成功获取时间
      const fetchTime = Date.now() - fetchStartTime;
      this.emit('fetchSuccess', {
        infoHash: infoHashStr,
        peer: { host: peer.host, port: peer.port },
        fetchTime
      });
      
    } catch (error) {
      this.failedFetchCount++;
      // 记录短时失败，避免立即重复尝试同一 peer
      this.cacheManager.getMetadataFailureCache().set(fetchingKey, 1);

      // 使用错误处理器处理metadata获取错误
      let processedError: Error;
      if (error instanceof NetworkError || error instanceof TimeoutError || error instanceof MetadataError) {
        processedError = error;
      } else {
        processedError = new MetadataError(
          `Metadata fetch failed for ${infoHashStr}: ${error.message || error}`,
          { 
            operation: 'metadata_fetch', 
            infoHash: infoHashStr, 
            peer: { host: peer.host, port: peer.port },
            cause: error instanceof Error ? error : new Error(String(error))
          },
          false
        );
      }
      
      this.handleError('fetchMetadata', processedError);
      this.emit('metadataError', { infoHash, error: processedError });
      
      // 记录失败获取时间
      const fetchTime = Date.now() - fetchStartTime;
      this.emit('fetchFailed', {
        infoHash: infoHashStr,
        peer: { host: peer.host, port: peer.port },
        fetchTime,
        error: processedError.message,
        retryCount: this.retryCount[infoHashStr] || 0
      });
    } finally {
      this.activeFetchCount = Math.max(0, this.activeFetchCount - 1);

      if (this.metadataFetchingDict[infoHashStr] && this.metadataFetchingDict[infoHashStr] > 1) {
        this.metadataFetchingDict[infoHashStr] -= 1;
      } else {
        Reflect.deleteProperty(this.metadataFetchingDict, infoHashStr);
      }
      
      const metadataFetchingCache = this.cacheManager.getMetadataFetchingCache();
      metadataFetchingCache.delete(infoHashStr);
      
      // 检查是否需要内存清理
      if (this.config.enableMemoryOptimization && this.totalFetchCount % this.config.memoryCleanupThreshold! === 0) {
        this.performMemoryCleanup();
      }
    }
    
    // 槽位释放后再分发下一个任务
    this.dispatchMetadata();
  }
  
  /**
   * 提升元数据获取效率
   */
  private boostMetadataFetching(): void {
    // 只按空闲槽位填充，避免每轮全量扫描队列（原实现为 O(n²)）
    let guard = this.metadataWaitingQueues.length;

    while (guard-- > 0 && this.metadataWaitingQueues.length > 0) {
      if (this.activeFetchCount >= this.config.maximumParallelFetchingTorrent) {
        break;
      }
      this.dispatchMetadata();
    }
  }
  
  /**
   * 重建队列索引（去重集合 + infoHash 计数）
   */
  private rebuildQueuedKeys(): void {
    this.queuedKeys.clear();
    this.waitingInfoHashCounts.clear();
    for (const item of this.metadataWaitingQueues) {
      this.queuedKeys.add(this.getNextFetchingKey(item));
      this.trackWaitingItem(item);
    }
  }

  private trackWaitingItem(item: MetadataWaitingItem): void {
    const count = this.waitingInfoHashCounts.get(item.infoHashStr) || 0;
    this.waitingInfoHashCounts.set(item.infoHashStr, count + 1);
  }

  private untrackWaitingItem(item: MetadataWaitingItem): void {
    const count = this.waitingInfoHashCounts.get(item.infoHashStr) || 0;
    if (count <= 1) {
      this.waitingInfoHashCounts.delete(item.infoHashStr);
    } else {
      this.waitingInfoHashCounts.set(item.infoHashStr, count - 1);
    }
  }
  
  /**
   * 获取下一个获取键
   */
  private getNextFetchingKey(nextFetching: MetadataWaitingItem): string {
    const { infoHash, peer } = nextFetching;
    return `${peer.host}:${peer.port}-${infoHash.toString('hex')}`;
  }
  
  /**
   * 获取唯一的等待键（基于增量计数，O(unique) 而非全量扫描）
   */
  private getUniqueWaitingKeys(): string[] {
    return Array.from(this.waitingInfoHashCounts.keys());
  }
  
  /**
   * 导出等待队列
   */
  exportWaitingQueue(): MetadataWaitingItem[] {
    return [...this.metadataWaitingQueues];
  }
  
  /**
   * 导入等待队列
   */
  importWaitingQueue(arr: any[]): void {
    if (!arr || Object.prototype.toString.call(arr) !== '[object Array]') {
      this.handleError('importWaitingQueue', new Error('Invalid input: not an array'), { errorType: ErrorType.VALIDATION });
      return;
    }
    
    for (const tuple of arr) {
      if (!tuple || !tuple.peer || !tuple.peer.host || !tuple.peer.port) {
        continue;
      }
      if (!tuple.infoHashStr && !tuple.infoHash) {
        continue;
      }

      const infoHash = tuple.infoHash || Buffer.from(tuple.infoHashStr, 'hex');
      tuple.infoHash = infoHash;
      tuple.infoHashStr = tuple.infoHashStr || infoHash.toString('hex');
      tuple.enqueuedAt = tuple.enqueuedAt || Date.now();

      const queueKey = this.getNextFetchingKey(tuple);
      if (this.queuedKeys.has(queueKey)) continue;

      this.metadataWaitingQueues.push(tuple);
      this.queuedKeys.add(queueKey);
      this.trackWaitingItem(tuple);
    }

    if (this.config.maximumWaitingQueueSize > 0) {
      while (this.metadataWaitingQueues.length > this.config.maximumWaitingQueueSize) {
        const dropped = this.metadataWaitingQueues.shift();
        if (!dropped) break;
        this.queuedKeys.delete(this.getNextFetchingKey(dropped));
        this.untrackWaitingItem(dropped);
      }
    }
  }
  
  /**
   * 获取元数据统计信息
   */
  getMetadataStats() {
    const fetchings = Object.keys(this.metadataFetchingDict);
    // 使用轻量缓存统计，避免重复采集进程内存信息
    const cacheStats = this.cacheManager.getCacheStats();
    const uptime = Date.now() - this.startTime;
    
    return {
      fetchingNum: fetchings.length,
      metadataWaitingQueueSize: this.metadataWaitingQueues.length,
      uniqueWaitingKeys: this.getUniqueWaitingKeys().length,
      activeFetchingCount: this.activeFetchCount,
      totalFetchCount: this.totalFetchCount,
      successFetchCount: this.successFetchCount,
      failedFetchCount: this.failedFetchCount,
      successRate: this.totalFetchCount > 0 ? (this.successFetchCount / this.totalFetchCount) * 100 : 0,
      uptime,
      aggressiveLimit: this.aggressiveLimit,
      ...cacheStats
    };
  }
  
  /**
   * 解析元数据
   */
  parseMetaData(rawMetadata: Buffer) {
    return metadataHelper.parseMetaData(rawMetadata);
  }
  
  /**
   * 清理数据
   */
  clearMetadataData(): void {
    this.metadataWaitingQueues = [];
    this.metadataFetchingDict = {};
    this.retryCount = {};
    this.queuedKeys.clear();
    this.waitingInfoHashCounts.clear();
    this.activeFetchCount = 0;
    if (this.cacheManager && this.cacheManager.getMetadataFailureCache) {
      this.cacheManager.getMetadataFailureCache().clear();
    }
  }

  /**
   * 获取管理器名称
   */
  protected getManagerName(): string {
    return 'MetadataManager';
  }

  /**
   * 执行清理操作
   */
  protected performCleanup(): void {
    this.clearMetadataData();
  }

  /**
   * 清理数据
   */
  protected clearData(): void {
    this.clearMetadataData();
  }

  /**
   * 获取统计信息
   */
  getStats(): ManagerStats & MetadataStats {
    return {
      ...this.getStatsLite(),
      ...this.getMetadataStats()
    };
  }

  /**
   * 元数据特定的错误处理
   */
  protected handleMetadataError(operation: string, error: any, context?: any): void {
    const metadataError = new MetadataError(
      `Metadata operation failed: ${operation}`,
      { operation, ...context, cause: error instanceof Error ? error : new Error(String(error)) }
    );
    
    super.handleError(operation, metadataError, context);
  }
  
  /**
   * 验证配置
   */
  public validateConfig(config: MetadataManagerConfig): void {
    super.validateConfig(config);
    const metadataConfig = config as MetadataManagerConfig;
    if (metadataConfig.maximumParallelFetchingTorrent < 1) {
      throw new Error('maximumParallelFetchingTorrent must be greater than 0');
    }
    
    if (metadataConfig.maximumWaitingQueueSize < -1) {
      throw new Error('maximumWaitingQueueSize must be -1 (unlimited) or greater');
    }
    
    if (metadataConfig.downloadMaxTime < 1000) {
      throw new Error('downloadMaxTime must be at least 1000ms');
    }
    
    if (metadataConfig.aggressiveLevel < 0 || metadataConfig.aggressiveLevel > 2) {
      throw new Error('aggressiveLevel must be between 0 and 2');
    }
    
    if (metadataConfig.maxRetries && metadataConfig.maxRetries < 0) {
      throw new Error('maxRetries must be greater than or equal to 0');
    }
    
    if (metadataConfig.retryDelay && metadataConfig.retryDelay < 0) {
      throw new Error('retryDelay must be greater than or equal to 0');
    }
  }
  

  
  /**
   * 启动性能监控
   */
  private startPerformanceMonitoring(): void {
    // 使用通用性能监控功能
    this.addPerformanceMetric('metadata_manager_start', Date.now());
  }
  
  /**
   * 停止性能监控
   */
  private stopPerformanceMonitoring(): void {
    // 使用通用性能监控功能
    this.addPerformanceMetric('metadata_manager_stop', Date.now());
  }
  
  /**
   * 清理过期任务
   */
  private cleanupExpiredTasks(): void {
    const now = Date.now();
    const maxAge = 3600000; // 1小时
    
    // 清理等待队列中的过期项（按各自的入队时间判断）
    const originalLength = this.metadataWaitingQueues.length;
    this.metadataWaitingQueues = this.metadataWaitingQueues.filter(item => {
      const enqueuedAt = item.enqueuedAt || now;
      return now - enqueuedAt < maxAge;
    });
    this.rebuildQueuedKeys();
    
    const cleanedCount = originalLength - this.metadataWaitingQueues.length;
    if (cleanedCount > 0) {
      this.emit('memoryCleanup', {
        cleanedItems: cleanedCount,
        remainingItems: this.metadataWaitingQueues.length
      });
    }
  }

  /**
   * 执行内存清理
   */
  protected performMemoryCleanup(): void {
    try {
      // 清理过期的等待队列
      this.cleanupExpiredTasks();
      
      // 调用父类的内存清理功能
      super.performMemoryCleanup();
      
      // 触发垃圾回收（如果可用）
      if (global.gc) {
        global.gc();
      }
    } catch (error) {
      this.handleMetadataError('performMemoryCleanup', error);
    }
  }
  
  /**
   * 执行深度清理
   */
  protected performDeepCleanup(): void {
    try {
      // 停止性能监控
      this.stopPerformanceMonitoring();
      
      // 清理所有数据
      this.clearMetadataData();
      
      // 调用父类的深度清理
      super.performDeepCleanup();
    } catch (error) {
      this.handleMetadataError('performDeepCleanup', error);
    }
  }

  /**
   * 销毁管理器
   */
  async destroy(): Promise<void> {
    if (this.isDestroyed) {
      return;
    }
    
    this.isDestroyed = true;
    
    try {
      // 停止性能监控
      this.stopPerformanceMonitoring();
      
      // 清理所有数据
      this.clearMetadataData();
      
      // 移除所有事件监听器
      this.removeAllListeners();
      
      this.emit('destroyed');
    } catch (error) {
      this.handleMetadataError('destroy', error);
      throw error;
    }
  }
}

// 导出MetadataManagerConfig类型
export type { MetadataManagerConfig } from '../types/metadata';