/**
 * 嗅探器配置归一化
 *
 * 将扁平的用户配置转换为分组配置，并抽出需要注入的组件实例。
 * 这是配置映射的唯一来源，DHTSniffer 只使用这里产出的结果。
 */
export interface NormalizedSnifferConfig {
  dht: Record<string, any>;
  metadata: Record<string, any>;
  cache: Record<string, any>;
  peer: Record<string, any>;
  error: Record<string, any>;
  errorMonitorConfig?: any;
  services: {
    errorHandler?: any;
    errorMonitor?: any;
    cacheManager?: any;
  };
}

export function normalizeSnifferConfig(config: any): NormalizedSnifferConfig {
  const dht: Record<string, any> = {};
  const metadata: Record<string, any> = {};
  const peer: Record<string, any> = {};
  const error: Record<string, any> = {};

  // DHT 相关配置
  if (config.port !== undefined) dht.port = config.port;
  if (config.address !== undefined) dht.address = config.address;
  if (config.nodesMaxSize !== undefined) dht.nodesMaxSize = config.nodesMaxSize;
  if (config.refreshPeriod !== undefined) dht.refreshPeriod = config.refreshPeriod;
  if (config.announcePeriod !== undefined) dht.announcePeriod = config.announcePeriod;
  if (config.bootstrap !== undefined) dht.bootstrap = config.bootstrap;
  if (config.bootstrapNodes !== undefined) dht.bootstrapNodes = config.bootstrapNodes;

  // 元数据相关配置
  if (config.maximumParallelFetchingTorrent !== undefined) metadata.maximumParallelFetchingTorrent = config.maximumParallelFetchingTorrent;
  if (config.maximumWaitingQueueSize !== undefined) metadata.maximumWaitingQueueSize = config.maximumWaitingQueueSize;
  if (config.downloadMaxTime !== undefined) metadata.downloadMaxTime = config.downloadMaxTime;
  if (config.ignoreFetched !== undefined) metadata.ignoreFetched = config.ignoreFetched;
  if (config.aggressiveLevel !== undefined) metadata.aggressiveLevel = config.aggressiveLevel;
  if (config.blockPrivateAddresses !== undefined) metadata.blockPrivateAddresses = config.blockPrivateAddresses;
  if (config.fetchedInfoHashStorePath !== undefined) metadata.fetchedInfoHashStorePath = config.fetchedInfoHashStorePath;

  // 缓存相关配置：支持通过 cacheConfig 自定义
  const cacheConfig = config.cacheConfig || {};
  const cache: Record<string, any> = { ...cacheConfig };
  cache.fetchedTupleSize = cacheConfig.fetchedTupleSize || 1000;
  cache.fetchedInfoHashSize = cacheConfig.fetchedInfoHashSize || 5000;
  cache.findNodeCacheSize = cacheConfig.findNodeCacheSize || 2000;
  cache.latestCalledPeersSize = cacheConfig.latestCalledPeersSize || 1000;
  cache.usefulPeersSize = cacheConfig.usefulPeersSize || 5000;
  cache.metadataFetchingCacheSize = cacheConfig.metadataFetchingCacheSize || 1000;

  // 对等节点相关配置
  if (config.maxNodes !== undefined) peer.maxNodes = config.maxNodes;

  // 错误处理相关配置
  if (config.enableErrorHandling !== undefined) error.enableErrorHandling = config.enableErrorHandling;
  if (config.maxErrorHistory !== undefined) error.maxErrorHistory = config.maxErrorHistory;

  // 系统相关配置
  // enablePerformanceMonitoring/healthCheck/gracefulShutdown/autoRestart 属于
  // DHTSniffer 自身职责，不再下发给管理器（管理器已默认不启用独立监控）
  if (config.maxMemoryUsage !== undefined) {
    // DHTManager 的手动内存清理会使用该阈值
    dht.memoryThreshold = config.maxMemoryUsage;
  }

  return {
    dht,
    metadata,
    cache,
    peer,
    error,
    errorMonitorConfig: config.errorMonitorConfig,
    services: {
      errorHandler: config.errorHandler,
      errorMonitor: config.errorMonitor,
      cacheManager: config.cacheManager
    }
  };
}
