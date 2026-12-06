import { EventEmitter } from 'events';
import { ErrorHandler, ErrorHandlerImpl } from './errors/error-handler';
import { ErrorMonitor, ErrorMonitorConfig } from './errors/error-monitor';
import { CacheManager, CacheConfig } from './core/cache-manager';
import { PeerManager } from './core/peer-manager';
import { MetadataManager } from './core/metadata-manager';
import { DHTManager } from './core/dht-manager';
import { createDefaultContainer, DIContainer } from './core/container';
import { ConfigValidatorManager } from './config/validator';
import { normalizeSnifferConfig, NormalizedSnifferConfig } from './config/normalize';
import { createDefaultEventBus, EventBus, EventTypes } from './core/event-bus';

/**
 * DHT嗅探器配置
 */
export interface DHTSnifferConfig {
  address?: string;
  port?: number;
  bootstrap?: string[];
  bootstrapNodes?: Array<{ host: string; port: number; id?: Buffer }>;
  nodesMaxSize?: number;
  refreshPeriod?: number;
  announcePeriod?: number;
  maximumParallelFetchingTorrent?: number;
  maximumWaitingQueueSize?: number;
  downloadMaxTime?: number;
  ignoreFetched?: boolean;
  aggressiveLevel?: number;
  blockPrivateAddresses?: boolean;
  fetchedInfoHashStorePath?: string;
  errorHandler?: ErrorHandlerImpl;
  errorMonitor?: ErrorMonitor;
  errorMonitorConfig?: ErrorMonitorConfig;
  cacheConfig?: CacheConfig;
  cacheManager?: CacheManager;
  enablePerformanceMonitoring?: boolean;
  performanceMonitoringInterval?: number;
  enableHealthCheck?: boolean;
  healthCheckInterval?: number;
  gracefulShutdownTimeout?: number;
  maxMemoryUsage?: number;
  enableAutoRestart?: boolean;
  restartDelay?: number;
}

/**
 * DHT嗅探器 - 使用模块化架构
 */
export class DHTSniffer extends EventEmitter {
  private config: DHTSnifferConfig;
  private normalizedConfig: NormalizedSnifferConfig;
  private container: DIContainer;
  private configValidator: ConfigValidatorManager;
  private eventBus: EventBus;
  private errorHandler: ErrorHandlerImpl;
  private errorMonitor: ErrorMonitor;
  private cacheManager: CacheManager;
  private peerManager: PeerManager;
  private metadataManager: MetadataManager;
  private dhtManager: DHTManager;
  private isRunning: boolean;
  private performanceMonitoringInterval?: NodeJS.Timeout;
  private healthCheckInterval?: NodeJS.Timeout;
  private startTime: number;
  private restartCount: number;
  private lastRestartTime: number;
  private isShuttingDown: boolean;

  constructor(config: DHTSnifferConfig = {}) {
    super();

    // 设置默认配置
    this.config = Object.assign({
      port: 6881,
      nodesMaxSize: 10000,
      refreshPeriod: 30000,
      announcePeriod: 30000,
      maximumParallelFetchingTorrent: 40,
      // 默认给队列一个上限，避免长时间运行时无限增长；设为 -1 可显式关闭限制
      maximumWaitingQueueSize: 100000,
      downloadMaxTime: 20000,
      ignoreFetched: true,
      aggressiveLevel: 0,
      enablePerformanceMonitoring: true,
      performanceMonitoringInterval: 30000,
      enableHealthCheck: true,
      healthCheckInterval: 60000,
      gracefulShutdownTimeout: 10000,
      maxMemoryUsage: 512 * 1024 * 1024, // 512MB
      enableAutoRestart: false,
      restartDelay: 5000
    }, config);

    this.isRunning = false;
    this.startTime = Date.now();
    this.restartCount = 0;
    this.lastRestartTime = 0;
    this.isShuttingDown = false;

    // 配置归一化（唯一的扁平→分组映射入口）
    this.normalizedConfig = normalizeSnifferConfig(this.config);

    // 初始化架构组件
    this.initializeArchitectureComponents();

    // 使用分组配置初始化业务组件
    this.initializeBusinessComponentsWithConfig(this.normalizedConfig);

    // 设置事件监听
    this.setupEventListeners();
  }

  /**
   * 初始化架构组件
   */
  private initializeArchitectureComponents(): void {
    // 初始化配置验证器
    this.configValidator = new ConfigValidatorManager();

    // 验证配置（errorMonitorConfig/services 没有对应的验证器，不参与分组校验）
    const { errorMonitorConfig: _errorMonitorConfig, services: _services, ...validatableConfig } = this.normalizedConfig;
    const validationResult = this.configValidator.validateAll(validatableConfig);
    const hasErrors = Object.values(validationResult).some(result => !result.isValid);
    if (hasErrors) {
      const errorMessages = Object.entries(validationResult)
        .filter(([, result]) => !result.isValid)
        .map(([type, result]) => `${type}: ${result.errors.join(', ')}`)
        .join('; ');
      throw new Error(`Configuration validation failed: ${errorMessages}`);
    }

    // 初始化事件总线（容器在业务组件初始化时统一创建）
    this.eventBus = createDefaultEventBus();
  }

  /**
   * 使用分组配置初始化业务组件
   * @param groupedConfig 分组配置对象
   */
  private initializeBusinessComponentsWithConfig(groupedConfig: NormalizedSnifferConfig): void {
    // 使用分组配置与外部注入的服务创建容器
    this.container = createDefaultContainer(groupedConfig, groupedConfig.services);

    // 从容器获取组件实例
    this.errorHandler = this.container.get<ErrorHandlerImpl>('errorHandler');
    this.errorMonitor = this.container.get<ErrorMonitor>('errorMonitor');
    this.cacheManager = this.container.get<CacheManager>('cacheManager');
    this.peerManager = this.container.get<PeerManager>('peerManager');
    this.metadataManager = this.container.get<MetadataManager>('metadataManager');
    this.dhtManager = this.container.get<DHTManager>('dhtManager');
    this.peerManager.setDHT(this.dhtManager);
  }

  /**
   * 设置事件监听
   */
  private setupEventListeners(): void {
    // 设置事件总线监听器
    this.setupEventBusListeners();

    // 设置管理器事件转发
    this.setupManagerEventForwarding();
  }

  /**
   * 设置事件总线监听器
   */
  private setupEventBusListeners(): void {
    // 监听DHT管理器事件（高频的 peer/node/infoHash 走直连，见 setupManagerEventForwarding）
    this.eventBus.subscribe(EventTypes.DHT.error, (error: Error) => {
      this.emit('error', error);
    });

    this.eventBus.subscribe(EventTypes.DHT.warning, (warning: any) => {
      this.emit('warning', warning);
    });

    // 监听元数据管理器事件
    this.eventBus.subscribe(EventTypes.METADATA.fetched, (metadataInfo: { infoHash: Buffer; metadata: any }) => {
      this.emit('metadata', metadataInfo);
    });

    this.eventBus.subscribe(EventTypes.METADATA.error, (errorInfo: any) => {
      this.emit('metadataError', errorInfo);
    });

    // 监听系统事件
    this.eventBus.subscribe(EventTypes.SYSTEM.memoryWarning, (warning: any) => {
      this.emit('memoryWarning', warning);
    });

    this.eventBus.subscribe(EventTypes.SYSTEM.performanceStats, (stats: any) => {
      this.emit('performanceStats', stats);
    });

    this.eventBus.subscribe(EventTypes.SYSTEM.healthCheck, (health: any) => {
      this.emit('healthCheck', health);
    });
  }

  /**
   * 设置管理器事件转发
   */
  private setupManagerEventForwarding(): void {
    // 高频事件直接转发到外部，只有存在事件总线订阅者时才额外发布
    this.dhtManager.on('peer', (peerInfo: { peer: any; infoHash: Buffer }) => {
      this.emit('peer', peerInfo);
      this.publishIfObserved(EventTypes.DHT.peerFound, peerInfo);
    });

    this.dhtManager.on('node', (node: any) => {
      this.emit('node', node);
      this.publishIfObserved(EventTypes.DHT.nodeFound, node);
    });

    this.dhtManager.on('error', (error: Error) => {
      this.eventBus.publish(EventTypes.DHT.error, error);
    });

    this.dhtManager.on('warning', (warning: string) => {
      this.eventBus.publish(EventTypes.DHT.warning, { message: warning });
    });

    this.dhtManager.on('infoHash', (peerInfo: { infoHash: Buffer; peer: any }) => {
      this.emit('infoHash', peerInfo);
      this.publishIfObserved(EventTypes.DHT.infoHashFound, peerInfo);
    });

    // 元数据管理器事件转发到事件总线
    this.metadataManager.on('metadata', (metadataInfo: { infoHash: Buffer; metadata: any }) => {
      this.eventBus.publish(EventTypes.METADATA.fetched, metadataInfo);
    });

    this.metadataManager.on('metadataError', (errorInfo: any) => {
      this.eventBus.publish(EventTypes.METADATA.error, errorInfo);
    });
  }

  /**
   * 仅在有外部订阅者时发布事件，避免高频事件的无谓开销
   */
  private publishIfObserved(event: string, data: any): void {
    if (this.eventBus.hasSubscribers(event) || this.eventBus.listenerCount(event) > 0) {
      this.eventBus.publish(event, data, { recordHistory: false });
    }
  }

  /**
   * 启动嗅探器
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    try {
      // 启动DHT管理器
      await this.dhtManager.start();

      // 在DHT管理器启动后，把传输层门面注入 PeerManager
      const dhtClient = this.dhtManager.getClient();
      this.peerManager.setDHT(dhtClient);

      this.isRunning = true;
      this.startTime = Date.now();

      // 启动管理器定时任务（构造阶段不再占用定时器）
      this.startManagerTimers();

      // 启动性能监控
      if (this.config.enablePerformanceMonitoring) {
        this.startPerformanceMonitoring();
      }

      // 启动健康检查
      if (this.config.enableHealthCheck) {
        this.startHealthCheck();
      }

      // 通过事件总线发布启动完成事件
      this.eventBus.publish(EventTypes.SYSTEM.started, {
        startTime: this.startTime,
        config: this.config
      });

      this.emit('started');
    } catch (error) {
      this.isRunning = false;
      this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.start' });
      throw error;
    }
  }

  /**
   * 停止嗅探器
   */
  async stop(): Promise<void> {
    if (!this.isRunning || this.isShuttingDown) {
      return;
    }

    this.isShuttingDown = true;

    try {
      // 停止监控和健康检查
      this.stopPerformanceMonitoring();
      this.stopHealthCheck();

      // 暂停管理器定时任务
      this.stopManagerTimers();

      // 停止DHT管理器
      await this.dhtManager.stop();

      // 清理运行期数据，但保留管理器实例，保证 stop() 之后仍可重新 start()
      this.metadataManager.clear();
      this.cacheManager.clearAllCaches();
      this.peerManager.clear();

      this.isRunning = false;
      this.isShuttingDown = false;
      this.emit('stopped');
    } catch (error) {
      this.isShuttingDown = false;
      this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.stop' });
      throw error;
    }
  }

  /**
   * 启动所有管理器的定时任务
   */
  private startManagerTimers(): void {
    this.dhtManager.startTimers();
    this.peerManager.startTimers();
    this.metadataManager.startTimers();
    this.cacheManager.startTimers();
  }

  /**
   * 停止所有管理器的定时任务
   */
  private stopManagerTimers(): void {
    this.dhtManager.stopTimers();
    this.peerManager.stopTimers();
    this.metadataManager.stopTimers();
    this.cacheManager.stopTimers();
  }

  /**
   * 清理架构组件
   */
  private async cleanupArchitectureComponents(): Promise<void> {
    try {
      // 清理事件总线
      this.eventBus.clearAllSubscriptions();

      // 清理依赖注入容器（等待异步管理器销毁）
      await this.container.clear();

      // 清理配置验证器
      // ConfigValidatorManager没有clear方法，跳过清理
    } catch (error) {
      this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.cleanupArchitectureComponents' });
    }
  }

  /**
   * 查找距离 target 最近的节点
   */
  findNode(target: Buffer): void {
    this.dhtManager.findNodesByTarget(target);
  }

  /**
   * 获取peers
   */
  getPeers(infoHash: Buffer): void {
    this.dhtManager.getPeers(infoHash);
  }

  /**
   * 获取元数据
   */
  fetchMetaData(peerInfo: { infoHash: Buffer; peer: any }): void {
    const { infoHash, peer } = peerInfo;
    this.metadataManager.addQueuingMetadata(infoHash, peer);
  }

  /**
   * 解析元数据
   */
  parseMetaData(rawMetadata: Buffer) {
    return this.metadataManager.parseMetaData(rawMetadata);
  }

  /**
   * 导出节点
   */
  exportNodes(): any[] {
    return this.dhtManager.exportNodes();
  }

  /**
   * 导入节点
   */
  importNodes(nodes: any[]): void {
    this.dhtManager.importNodes(nodes);
  }

  /**
   * 导出peers
   */
  exportPeers(): any[] {
    return this.dhtManager.exportPeers();
  }

  /**
   * 导出曾成功提供元数据的 useful peers
   */
  exportUsefulPeers(): any[] {
    return this.peerManager.exportUsefulPeers();
  }

  /**
   * 导入peers
   */
  importPeers(peers: any[]): void {
    this.dhtManager.importPeers(peers);
  }
  /**
   * 导入peer
   */
  importPeer(peer: any[]): void {
    this.dhtManager.importPeer(peer);
  }

  /**
   * 导出等待队列
   */
  exportWaitingQueue(): any[] {
    return this.metadataManager.exportWaitingQueue();
  }

  /**
   * 导入等待队列
   */
  importWaitingQueue(arr: any[]): void {
    this.metadataManager.importWaitingQueue(arr);
  }

  /**
   * 获取统计信息
   */
  getFullStats() {
    const dhtStats = this.dhtManager.getStats();
    const metadataStats = this.metadataManager.getStats();
    const errorStats = this.errorMonitor.getStats();
    const cacheStats = this.cacheManager.getCacheStats();

    const memoryUsage = process.memoryUsage();
    const uptime = Date.now() - this.startTime;

    // dhtStats 中已包含 peerManager 的 nodeCount/peerCount，无需重复采集
    return {
      ...dhtStats,
      ...metadataStats,
      ...cacheStats,
      errors: errorStats,
      system: {
        uptime,
        restartCount: this.restartCount,
        lastRestartTime: this.lastRestartTime,
        memory: {
          rss: memoryUsage.rss,
          heapTotal: memoryUsage.heapTotal,
          heapUsed: memoryUsage.heapUsed,
          external: memoryUsage.external,
          maxMemoryUsage: this.config.maxMemoryUsage
        },
        cpu: process.cpuUsage()
      }
    };
  }
  /**
   * 获取统计信息
   */
  getStats() {
    const stats = this.getFullStats();

    return {
      nodeCount: stats.nodeCount,
      peerCount: stats.peerCount,
      successFetchCount: stats.successFetchCount,
      totalFetchCount: stats.totalFetchCount,
      system: stats.system
    };
  }

  /**
   * 检查是否正在运行
   */
  isRunningStatus(): boolean {
    return this.isRunning;
  }

  /**
   * 获取错误处理器
   */
  getErrorHandler(): ErrorHandler {
    return this.errorHandler;
  }

  /**
   * 获取错误监控器
   */
  getErrorMonitor(): ErrorMonitor {
    return this.errorMonitor;
  }

  /**
   * 获取缓存管理器
   */
  getCacheManager(): CacheManager {
    return this.cacheManager;
  }

  /**
   * 获取节点管理器
   */
  getPeerManager(): PeerManager {
    return this.peerManager;
  }

  /**
   * 获取元数据管理器
   */
  getMetadataManager(): MetadataManager {
    return this.metadataManager;
  }

  /**
   * 获取DHT管理器
   */
  getDHTManager(): DHTManager {
    return this.dhtManager;
  }

  /**
   * 获取依赖注入容器
   */
  getContainer(): DIContainer {
    return this.container;
  }

  /**
   * 获取配置验证器
   */
  getConfigValidator(): ConfigValidatorManager {
    return this.configValidator;
  }

  /**
   * 获取事件总线
   */
  getEventBus(): EventBus {
    return this.eventBus;
  }

  /**
   * 启动性能监控
   */
  private startPerformanceMonitoring(): void {
    if (this.performanceMonitoringInterval) {
      return;
    }

    this.performanceMonitoringInterval = setInterval(() => {
      const stats = this.getFullStats();
      const memoryUsage = stats.system.memory;

      // 检查内存使用
      if (memoryUsage.heapUsed > this.config.maxMemoryUsage!) {
        const memoryWarning = {
          current: memoryUsage.heapUsed,
          max: this.config.maxMemoryUsage,
          message: 'Memory usage exceeds threshold'
        };

        // 通过事件总线发布内存警告
        this.eventBus.publish(EventTypes.SYSTEM.memoryWarning, memoryWarning);

        // 触发内存清理
        this.performMemoryCleanup();
      }

      // 发送性能统计
      const performanceStats = {
        memory: memoryUsage,
        uptime: stats.system.uptime,
        cpu: stats.system.cpu,
        cache: {
          hitRate: stats.cacheHitRate || 0,
          size: stats.cacheSize || 0
        }
      };

      // 通过事件总线发布性能统计
      this.eventBus.publish(EventTypes.SYSTEM.performanceStats, performanceStats);
    }, this.config.performanceMonitoringInterval);
    this.performanceMonitoringInterval.unref?.();
  }

  /**
   * 停止性能监控
   */
  private stopPerformanceMonitoring(): void {
    if (this.performanceMonitoringInterval) {
      clearInterval(this.performanceMonitoringInterval);
      this.performanceMonitoringInterval = undefined;
    }
  }

  /**
   * 启动健康检查
   */
  private startHealthCheck(): void {
    if (this.healthCheckInterval) {
      return;
    }

    this.healthCheckInterval = setInterval(async () => {
      try {
        const health = await this.performHealthCheck();

        // 通过事件总线发布健康检查结果
        this.eventBus.publish(EventTypes.SYSTEM.healthCheck, health);

        // 如果健康检查失败且启用了自动重启
        if (!health.healthy && this.config.enableAutoRestart && !this.isShuttingDown) {
          await this.performRestart();
        }
      } catch (error) {
        this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.healthCheck' });
      }
    }, this.config.healthCheckInterval);
    this.healthCheckInterval.unref?.();
  }

  /**
   * 停止健康检查
   */
  private stopHealthCheck(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = undefined;
    }
  }

  /**
   * 执行健康检查
   */
  private async performHealthCheck(): Promise<{
    healthy: boolean;
    checks: {
      dhtManager: boolean;
      network: boolean;
      peerManager: boolean;
      metadataManager: boolean;
      memory: boolean;
    };
    issues: string[];
  }> {
    const now = Date.now();
    const uptime = now - this.startTime;
    const startupGracePeriod = 5 * 60 * 1000;
    const isStartingUp = uptime < startupGracePeriod;

    const lastReceive = this.dhtManager.getLastReceiveTime();
    const metadataStats = this.metadataManager.getStats();
    const stalledMetadata = metadataStats.metadataWaitingQueueSize > 0
      && metadataStats.activeFetchingCount === 0;

    const checks = {
      // 启动宽限期内不校验监听/节点数，避免刚启动就被判为异常
      dhtManager: this.dhtManager.getIsRunning()
        && (isStartingUp || this.dhtManager.isListening()),
      network: isStartingUp || (lastReceive > 0 && now - lastReceive < startupGracePeriod),
      peerManager: isStartingUp || this.peerManager.getNodeCount() > 0,
      metadataManager: !stalledMetadata,
      memory: process.memoryUsage().heapUsed < this.config.maxMemoryUsage!
    };

    const issues: string[] = [];

    if (!checks.dhtManager) issues.push('DHT Manager is not running or not listening');
    if (!checks.network) issues.push('No DHT message received in the last 5 minutes');
    if (!checks.peerManager) issues.push('Peer Manager has no nodes');
    if (!checks.metadataManager) issues.push('Metadata queue is stalled');
    if (!checks.memory) issues.push('Memory usage too high');

    return {
      healthy: Object.values(checks).every(check => check),
      checks,
      issues
    };
  }

  /**
   * 执行内存清理
   */
  private async performMemoryCleanup(): Promise<void> {
    try {
      // 清理缓存
      await this.cacheManager.cleanupMemory();

      // 清理过期节点
      this.peerManager.cleanup();

      // 清理DHT管理器内存
      this.dhtManager.performMemoryCleanup();

      // 触发垃圾回收（如果可用）
      if (global.gc) {
        global.gc();
      }

      // 通过事件总线发布内存清理完成事件
      this.eventBus.publish(EventTypes.SYSTEM.memoryCleanupCompleted, {
        timestamp: Date.now()
      });

      this.emit('memoryCleanupCompleted');
    } catch (error) {
      this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.performMemoryCleanup' });
    }
  }

  /**
   * 执行重启
   */
  private async performRestart(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    const restartInfo = {
      restartCount: this.restartCount,
      timestamp: Date.now()
    };

    // 通过事件总线发布重启开始事件
    this.eventBus.publish(EventTypes.SYSTEM.restarting, restartInfo);

    this.emit('restarting');

    try {
      await this.stop();

      // 等待重启延迟
      await new Promise(resolve => setTimeout(resolve, this.config.restartDelay));

      await this.start();

      this.restartCount++;
      this.lastRestartTime = Date.now();

      const completedRestartInfo = {
        restartCount: this.restartCount,
        restartTime: this.lastRestartTime
      };

      // 通过事件总线发布重启完成事件
      this.eventBus.publish(EventTypes.SYSTEM.restarted, completedRestartInfo);

      this.emit('restarted', completedRestartInfo);
    } catch (error) {
      this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.performRestart' });

      // 通过事件总线发布重启失败事件
      this.eventBus.publish(EventTypes.SYSTEM.restartFailed, {
        error,
        timestamp: Date.now()
      });

      this.emit('restartFailed', error);
    }
  }

  /**
   * 优雅关闭
   */
  async gracefulShutdown(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    const shutdownInfo = {
      timestamp: Date.now(),
      timeout: this.config.gracefulShutdownTimeout
    };

    // 通过事件总线发布关闭开始事件
    this.eventBus.publish(EventTypes.SYSTEM.shuttingDown, shutdownInfo);

    this.emit('shuttingDown');

    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
      // 设置超时
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('Graceful shutdown timeout')), this.config.gracefulShutdownTimeout);
      });

      await Promise.race([
        this.stop(),
        timeoutPromise
      ]);

      // 关闭完成后释放架构组件
      await this.cleanupArchitectureComponents();

      const completedShutdownInfo = {
        timestamp: Date.now(),
        duration: Date.now() - shutdownInfo.timestamp
      };

      // 通过事件总线发布关闭完成事件
      this.eventBus.publish(EventTypes.SYSTEM.shutdownCompleted, completedShutdownInfo);

      this.emit('shutdownCompleted');
    } catch (error) {
      this.errorHandler.handleError(error as Error, { operation: 'DHTSniffer.gracefulShutdown' });

      // 通过事件总线发布关闭失败事件
      this.eventBus.publish(EventTypes.SYSTEM.shutdownFailed, {
        error,
        timestamp: Date.now()
      });

      this.emit('shutdownFailed', error);
      throw error;
    } finally {
      // 清除定时器，避免关闭完成后进程被遗留的定时器拖住
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}