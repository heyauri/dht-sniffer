(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.normalizeSnifferConfig = normalizeSnifferConfig;
    function normalizeSnifferConfig(config) {
        const dht = {};
        const metadata = {};
        const peer = {};
        const error = {};
        if (config.port !== undefined)
            dht.port = config.port;
        if (config.address !== undefined)
            dht.address = config.address;
        if (config.nodesMaxSize !== undefined)
            dht.nodesMaxSize = config.nodesMaxSize;
        if (config.refreshPeriod !== undefined)
            dht.refreshPeriod = config.refreshPeriod;
        if (config.announcePeriod !== undefined)
            dht.announcePeriod = config.announcePeriod;
        if (config.bootstrap !== undefined)
            dht.bootstrap = config.bootstrap;
        if (config.bootstrapNodes !== undefined)
            dht.bootstrapNodes = config.bootstrapNodes;
        if (config.maximumParallelFetchingTorrent !== undefined)
            metadata.maximumParallelFetchingTorrent = config.maximumParallelFetchingTorrent;
        if (config.maximumWaitingQueueSize !== undefined)
            metadata.maximumWaitingQueueSize = config.maximumWaitingQueueSize;
        if (config.downloadMaxTime !== undefined)
            metadata.downloadMaxTime = config.downloadMaxTime;
        if (config.ignoreFetched !== undefined)
            metadata.ignoreFetched = config.ignoreFetched;
        if (config.aggressiveLevel !== undefined)
            metadata.aggressiveLevel = config.aggressiveLevel;
        if (config.blockPrivateAddresses !== undefined)
            metadata.blockPrivateAddresses = config.blockPrivateAddresses;
        if (config.fetchedInfoHashStorePath !== undefined)
            metadata.fetchedInfoHashStorePath = config.fetchedInfoHashStorePath;
        const cacheConfig = config.cacheConfig || {};
        const cache = Object.assign({}, cacheConfig);
        cache.fetchedTupleSize = cacheConfig.fetchedTupleSize || 1000;
        cache.fetchedInfoHashSize = cacheConfig.fetchedInfoHashSize || 5000;
        cache.findNodeCacheSize = cacheConfig.findNodeCacheSize || 2000;
        cache.latestCalledPeersSize = cacheConfig.latestCalledPeersSize || 1000;
        cache.usefulPeersSize = cacheConfig.usefulPeersSize || 5000;
        cache.metadataFetchingCacheSize = cacheConfig.metadataFetchingCacheSize || 1000;
        if (config.maxNodes !== undefined)
            peer.maxNodes = config.maxNodes;
        if (config.enableErrorHandling !== undefined)
            error.enableErrorHandling = config.enableErrorHandling;
        if (config.maxErrorHistory !== undefined)
            error.maxErrorHistory = config.maxErrorHistory;
        if (config.maxMemoryUsage !== undefined) {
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
});
