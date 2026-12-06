var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports", "events", "./core/container", "./config/validator", "./config/normalize", "./core/event-bus"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DHTSniffer = void 0;
    const events_1 = require("events");
    const container_1 = require("./core/container");
    const validator_1 = require("./config/validator");
    const normalize_1 = require("./config/normalize");
    const event_bus_1 = require("./core/event-bus");
    class DHTSniffer extends events_1.EventEmitter {
        constructor(config = {}) {
            super();
            this.config = Object.assign({
                port: 6881,
                nodesMaxSize: 10000,
                refreshPeriod: 30000,
                announcePeriod: 30000,
                maximumParallelFetchingTorrent: 40,
                maximumWaitingQueueSize: 100000,
                downloadMaxTime: 20000,
                ignoreFetched: true,
                aggressiveLevel: 0,
                enablePerformanceMonitoring: true,
                performanceMonitoringInterval: 30000,
                enableHealthCheck: true,
                healthCheckInterval: 60000,
                gracefulShutdownTimeout: 10000,
                maxMemoryUsage: 512 * 1024 * 1024,
                enableAutoRestart: false,
                restartDelay: 5000
            }, config);
            this.isRunning = false;
            this.startTime = Date.now();
            this.restartCount = 0;
            this.lastRestartTime = 0;
            this.isShuttingDown = false;
            this.normalizedConfig = (0, normalize_1.normalizeSnifferConfig)(this.config);
            this.initializeArchitectureComponents();
            this.initializeBusinessComponentsWithConfig(this.normalizedConfig);
            this.setupEventListeners();
        }
        initializeArchitectureComponents() {
            this.configValidator = new validator_1.ConfigValidatorManager();
            const _a = this.normalizedConfig, { errorMonitorConfig: _errorMonitorConfig, services: _services } = _a, validatableConfig = __rest(_a, ["errorMonitorConfig", "services"]);
            const validationResult = this.configValidator.validateAll(validatableConfig);
            const hasErrors = Object.values(validationResult).some(result => !result.isValid);
            if (hasErrors) {
                const errorMessages = Object.entries(validationResult)
                    .filter(([, result]) => !result.isValid)
                    .map(([type, result]) => `${type}: ${result.errors.join(', ')}`)
                    .join('; ');
                throw new Error(`Configuration validation failed: ${errorMessages}`);
            }
            this.eventBus = (0, event_bus_1.createDefaultEventBus)();
        }
        initializeBusinessComponentsWithConfig(groupedConfig) {
            this.container = (0, container_1.createDefaultContainer)(groupedConfig, groupedConfig.services);
            this.errorHandler = this.container.get('errorHandler');
            this.errorMonitor = this.container.get('errorMonitor');
            this.cacheManager = this.container.get('cacheManager');
            this.peerManager = this.container.get('peerManager');
            this.metadataManager = this.container.get('metadataManager');
            this.dhtManager = this.container.get('dhtManager');
            this.peerManager.setDHT(this.dhtManager);
        }
        setupEventListeners() {
            this.setupEventBusListeners();
            this.setupManagerEventForwarding();
        }
        setupEventBusListeners() {
            this.eventBus.subscribe(event_bus_1.EventTypes.DHT.error, (error) => {
                this.emit('error', error);
            });
            this.eventBus.subscribe(event_bus_1.EventTypes.DHT.warning, (warning) => {
                this.emit('warning', warning);
            });
            this.eventBus.subscribe(event_bus_1.EventTypes.METADATA.fetched, (metadataInfo) => {
                this.emit('metadata', metadataInfo);
            });
            this.eventBus.subscribe(event_bus_1.EventTypes.METADATA.error, (errorInfo) => {
                this.emit('metadataError', errorInfo);
            });
            this.eventBus.subscribe(event_bus_1.EventTypes.SYSTEM.memoryWarning, (warning) => {
                this.emit('memoryWarning', warning);
            });
            this.eventBus.subscribe(event_bus_1.EventTypes.SYSTEM.performanceStats, (stats) => {
                this.emit('performanceStats', stats);
            });
            this.eventBus.subscribe(event_bus_1.EventTypes.SYSTEM.healthCheck, (health) => {
                this.emit('healthCheck', health);
            });
        }
        setupManagerEventForwarding() {
            this.dhtManager.on('peer', (peerInfo) => {
                this.emit('peer', peerInfo);
                this.publishIfObserved(event_bus_1.EventTypes.DHT.peerFound, peerInfo);
            });
            this.dhtManager.on('node', (node) => {
                this.emit('node', node);
                this.publishIfObserved(event_bus_1.EventTypes.DHT.nodeFound, node);
            });
            this.dhtManager.on('error', (error) => {
                this.eventBus.publish(event_bus_1.EventTypes.DHT.error, error);
            });
            this.dhtManager.on('warning', (warning) => {
                this.eventBus.publish(event_bus_1.EventTypes.DHT.warning, { message: warning });
            });
            this.dhtManager.on('infoHash', (peerInfo) => {
                this.emit('infoHash', peerInfo);
                this.publishIfObserved(event_bus_1.EventTypes.DHT.infoHashFound, peerInfo);
            });
            this.metadataManager.on('metadata', (metadataInfo) => {
                this.eventBus.publish(event_bus_1.EventTypes.METADATA.fetched, metadataInfo);
            });
            this.metadataManager.on('metadataError', (errorInfo) => {
                this.eventBus.publish(event_bus_1.EventTypes.METADATA.error, errorInfo);
            });
        }
        publishIfObserved(event, data) {
            if (this.eventBus.hasSubscribers(event) || this.eventBus.listenerCount(event) > 0) {
                this.eventBus.publish(event, data, { recordHistory: false });
            }
        }
        start() {
            return __awaiter(this, void 0, void 0, function* () {
                if (this.isRunning) {
                    return;
                }
                try {
                    yield this.dhtManager.start();
                    const dhtClient = this.dhtManager.getClient();
                    this.peerManager.setDHT(dhtClient);
                    this.isRunning = true;
                    this.startTime = Date.now();
                    this.startManagerTimers();
                    if (this.config.enablePerformanceMonitoring) {
                        this.startPerformanceMonitoring();
                    }
                    if (this.config.enableHealthCheck) {
                        this.startHealthCheck();
                    }
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.started, {
                        startTime: this.startTime,
                        config: this.config
                    });
                    this.emit('started');
                }
                catch (error) {
                    this.isRunning = false;
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.start' });
                    throw error;
                }
            });
        }
        stop() {
            return __awaiter(this, void 0, void 0, function* () {
                if (!this.isRunning || this.isShuttingDown) {
                    return;
                }
                this.isShuttingDown = true;
                try {
                    this.stopPerformanceMonitoring();
                    this.stopHealthCheck();
                    this.stopManagerTimers();
                    yield this.dhtManager.stop();
                    this.metadataManager.clear();
                    this.cacheManager.clearAllCaches();
                    this.peerManager.clear();
                    this.isRunning = false;
                    this.isShuttingDown = false;
                    this.emit('stopped');
                }
                catch (error) {
                    this.isShuttingDown = false;
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.stop' });
                    throw error;
                }
            });
        }
        startManagerTimers() {
            this.dhtManager.startTimers();
            this.peerManager.startTimers();
            this.metadataManager.startTimers();
            this.cacheManager.startTimers();
        }
        stopManagerTimers() {
            this.dhtManager.stopTimers();
            this.peerManager.stopTimers();
            this.metadataManager.stopTimers();
            this.cacheManager.stopTimers();
        }
        cleanupArchitectureComponents() {
            return __awaiter(this, void 0, void 0, function* () {
                try {
                    this.eventBus.clearAllSubscriptions();
                    yield this.container.clear();
                }
                catch (error) {
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.cleanupArchitectureComponents' });
                }
            });
        }
        findNode(target) {
            this.dhtManager.findNodesByTarget(target);
        }
        getPeers(infoHash) {
            this.dhtManager.getPeers(infoHash);
        }
        fetchMetaData(peerInfo) {
            const { infoHash, peer } = peerInfo;
            this.metadataManager.addQueuingMetadata(infoHash, peer);
        }
        parseMetaData(rawMetadata) {
            return this.metadataManager.parseMetaData(rawMetadata);
        }
        exportNodes() {
            return this.dhtManager.exportNodes();
        }
        importNodes(nodes) {
            this.dhtManager.importNodes(nodes);
        }
        exportPeers() {
            return this.dhtManager.exportPeers();
        }
        exportUsefulPeers() {
            return this.peerManager.exportUsefulPeers();
        }
        importPeers(peers) {
            this.dhtManager.importPeers(peers);
        }
        importPeer(peer) {
            this.dhtManager.importPeer(peer);
        }
        exportWaitingQueue() {
            return this.metadataManager.exportWaitingQueue();
        }
        importWaitingQueue(arr) {
            this.metadataManager.importWaitingQueue(arr);
        }
        getFullStats() {
            const dhtStats = this.dhtManager.getStats();
            const metadataStats = this.metadataManager.getStats();
            const errorStats = this.errorMonitor.getStats();
            const cacheStats = this.cacheManager.getCacheStats();
            const memoryUsage = process.memoryUsage();
            const uptime = Date.now() - this.startTime;
            return Object.assign(Object.assign(Object.assign(Object.assign({}, dhtStats), metadataStats), cacheStats), { errors: errorStats, system: {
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
                } });
        }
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
        isRunningStatus() {
            return this.isRunning;
        }
        getErrorHandler() {
            return this.errorHandler;
        }
        getErrorMonitor() {
            return this.errorMonitor;
        }
        getCacheManager() {
            return this.cacheManager;
        }
        getPeerManager() {
            return this.peerManager;
        }
        getMetadataManager() {
            return this.metadataManager;
        }
        getDHTManager() {
            return this.dhtManager;
        }
        getContainer() {
            return this.container;
        }
        getConfigValidator() {
            return this.configValidator;
        }
        getEventBus() {
            return this.eventBus;
        }
        startPerformanceMonitoring() {
            var _a, _b;
            if (this.performanceMonitoringInterval) {
                return;
            }
            this.performanceMonitoringInterval = setInterval(() => {
                const stats = this.getFullStats();
                const memoryUsage = stats.system.memory;
                if (memoryUsage.heapUsed > this.config.maxMemoryUsage) {
                    const memoryWarning = {
                        current: memoryUsage.heapUsed,
                        max: this.config.maxMemoryUsage,
                        message: 'Memory usage exceeds threshold'
                    };
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.memoryWarning, memoryWarning);
                    this.performMemoryCleanup();
                }
                const performanceStats = {
                    memory: memoryUsage,
                    uptime: stats.system.uptime,
                    cpu: stats.system.cpu,
                    cache: {
                        hitRate: stats.cacheHitRate || 0,
                        size: stats.cacheSize || 0
                    }
                };
                this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.performanceStats, performanceStats);
            }, this.config.performanceMonitoringInterval);
            (_b = (_a = this.performanceMonitoringInterval).unref) === null || _b === void 0 ? void 0 : _b.call(_a);
        }
        stopPerformanceMonitoring() {
            if (this.performanceMonitoringInterval) {
                clearInterval(this.performanceMonitoringInterval);
                this.performanceMonitoringInterval = undefined;
            }
        }
        startHealthCheck() {
            var _a, _b;
            if (this.healthCheckInterval) {
                return;
            }
            this.healthCheckInterval = setInterval(() => __awaiter(this, void 0, void 0, function* () {
                try {
                    const health = yield this.performHealthCheck();
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.healthCheck, health);
                    if (!health.healthy && this.config.enableAutoRestart && !this.isShuttingDown) {
                        yield this.performRestart();
                    }
                }
                catch (error) {
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.healthCheck' });
                }
            }), this.config.healthCheckInterval);
            (_b = (_a = this.healthCheckInterval).unref) === null || _b === void 0 ? void 0 : _b.call(_a);
        }
        stopHealthCheck() {
            if (this.healthCheckInterval) {
                clearInterval(this.healthCheckInterval);
                this.healthCheckInterval = undefined;
            }
        }
        performHealthCheck() {
            return __awaiter(this, void 0, void 0, function* () {
                const now = Date.now();
                const uptime = now - this.startTime;
                const startupGracePeriod = 5 * 60 * 1000;
                const isStartingUp = uptime < startupGracePeriod;
                const lastReceive = this.dhtManager.getLastReceiveTime();
                const metadataStats = this.metadataManager.getStats();
                const stalledMetadata = metadataStats.metadataWaitingQueueSize > 0
                    && metadataStats.activeFetchingCount === 0;
                const checks = {
                    dhtManager: this.dhtManager.getIsRunning()
                        && (isStartingUp || this.dhtManager.isListening()),
                    network: isStartingUp || (lastReceive > 0 && now - lastReceive < startupGracePeriod),
                    peerManager: isStartingUp || this.peerManager.getNodeCount() > 0,
                    metadataManager: !stalledMetadata,
                    memory: process.memoryUsage().heapUsed < this.config.maxMemoryUsage
                };
                const issues = [];
                if (!checks.dhtManager)
                    issues.push('DHT Manager is not running or not listening');
                if (!checks.network)
                    issues.push('No DHT message received in the last 5 minutes');
                if (!checks.peerManager)
                    issues.push('Peer Manager has no nodes');
                if (!checks.metadataManager)
                    issues.push('Metadata queue is stalled');
                if (!checks.memory)
                    issues.push('Memory usage too high');
                return {
                    healthy: Object.values(checks).every(check => check),
                    checks,
                    issues
                };
            });
        }
        performMemoryCleanup() {
            return __awaiter(this, void 0, void 0, function* () {
                try {
                    yield this.cacheManager.cleanupMemory();
                    this.peerManager.cleanup();
                    this.dhtManager.performMemoryCleanup();
                    if (global.gc) {
                        global.gc();
                    }
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.memoryCleanupCompleted, {
                        timestamp: Date.now()
                    });
                    this.emit('memoryCleanupCompleted');
                }
                catch (error) {
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.performMemoryCleanup' });
                }
            });
        }
        performRestart() {
            return __awaiter(this, void 0, void 0, function* () {
                if (this.isShuttingDown) {
                    return;
                }
                const restartInfo = {
                    restartCount: this.restartCount,
                    timestamp: Date.now()
                };
                this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.restarting, restartInfo);
                this.emit('restarting');
                try {
                    yield this.stop();
                    yield new Promise(resolve => setTimeout(resolve, this.config.restartDelay));
                    yield this.start();
                    this.restartCount++;
                    this.lastRestartTime = Date.now();
                    const completedRestartInfo = {
                        restartCount: this.restartCount,
                        restartTime: this.lastRestartTime
                    };
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.restarted, completedRestartInfo);
                    this.emit('restarted', completedRestartInfo);
                }
                catch (error) {
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.performRestart' });
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.restartFailed, {
                        error,
                        timestamp: Date.now()
                    });
                    this.emit('restartFailed', error);
                }
            });
        }
        gracefulShutdown() {
            return __awaiter(this, void 0, void 0, function* () {
                if (this.isShuttingDown) {
                    return;
                }
                const shutdownInfo = {
                    timestamp: Date.now(),
                    timeout: this.config.gracefulShutdownTimeout
                };
                this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.shuttingDown, shutdownInfo);
                this.emit('shuttingDown');
                let timeoutHandle;
                try {
                    const timeoutPromise = new Promise((_, reject) => {
                        timeoutHandle = setTimeout(() => reject(new Error('Graceful shutdown timeout')), this.config.gracefulShutdownTimeout);
                    });
                    yield Promise.race([
                        this.stop(),
                        timeoutPromise
                    ]);
                    yield this.cleanupArchitectureComponents();
                    const completedShutdownInfo = {
                        timestamp: Date.now(),
                        duration: Date.now() - shutdownInfo.timestamp
                    };
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.shutdownCompleted, completedShutdownInfo);
                    this.emit('shutdownCompleted');
                }
                catch (error) {
                    this.errorHandler.handleError(error, { operation: 'DHTSniffer.gracefulShutdown' });
                    this.eventBus.publish(event_bus_1.EventTypes.SYSTEM.shutdownFailed, {
                        error,
                        timestamp: Date.now()
                    });
                    this.emit('shutdownFailed', error);
                    throw error;
                }
                finally {
                    if (timeoutHandle) {
                        clearTimeout(timeoutHandle);
                    }
                }
            });
        }
    }
    exports.DHTSniffer = DHTSniffer;
});
