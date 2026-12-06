var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports", "crypto", "../dht/client", "../utils", "../types/error", "./base-manager"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DHTManager = void 0;
    const crypto = require("crypto");
    const client_1 = require("../dht/client");
    const utils_1 = require("../utils");
    const error_1 = require("../types/error");
    const base_manager_1 = require("./base-manager");
    const bootstrapNodes = [
        { host: 'dht.libtorrent.org', port: 25401, id: Buffer.alloc(20) },
        { host: 'dht.aelitis.com', port: 6881, id: Buffer.alloc(20) },
        { host: 'dht.bittorrent.com', port: 6881, id: Buffer.alloc(20) },
        { host: 'dht.addict.ninja', port: 6881, id: Buffer.alloc(20) },
        { host: 'dht.ccc.de', port: 6881, id: Buffer.alloc(20) },
        { host: 'dht.tbtt.org', port: 6881, id: Buffer.alloc(20) },
        { host: 'router.bitcomet.com', port: 6881, id: Buffer.alloc(20) },
        { host: 'dht.vuze.com', port: 6881, id: Buffer.alloc(20) },
        { host: 'dht.trackon.org', port: 6881, id: Buffer.alloc(20) },
    ];
    class DHTManager extends base_manager_1.BaseManager {
        constructor(config, errorHandler, peerManager, cacheManager) {
            super(config, errorHandler);
            this.lastRefreshTime = 0;
            this.metadataWaitingQueues = [];
            this.latestReceive = null;
            this.announceInfoHash = crypto.randomBytes(20).toString('hex');
            this.findNodeQueue = [];
            this.findNodeQueuedKeys = new Set();
            this.isProcessingFindNodeQueue = false;
            this.lastFindNodeTime = 0;
            this.findNodeInterval = 50;
            this.maxFindNodeQueueSize = 10000;
            this.peerManager = peerManager;
            this.cacheManager = cacheManager;
            this.hasCustomBootstrapNodes = Array.isArray(config === null || config === void 0 ? void 0 : config.bootstrapNodes)
                && config.bootstrapNodes.length > 0;
            this.config = Object.assign(this.config, {
                port: 6881,
                bootstrapNodes: bootstrapNodes,
                enableMemoryMonitoring: true,
                memoryThreshold: 100 * 1024 * 1024,
                cleanupInterval: 5 * 60 * 1000,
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
        start() {
            if (this.isDHTRunning()) {
                return;
            }
            try {
                const bootstrap = this.config.bootstrap !== undefined
                    ? this.config.bootstrap
                    : (this.hasCustomBootstrapNodes
                        ? this.config.bootstrapNodes.map(node => `${node.host}:${node.port}`)
                        : undefined);
                const dhtConfig = {
                    port: this.config.port,
                    bootstrap,
                    bootstrapNodes: this.config.bootstrapNodes,
                    maxTables: this.config.maxTables,
                    maxValues: this.config.maxValues,
                    maxPeers: this.config.maxPeers,
                    maxAge: this.config.maxAge,
                    timeBucketOutdated: this.config.timeBucketOutdated
                };
                this.client = new client_1.DHTClient(dhtConfig);
                this.dht = this.client.raw();
                this.setupEventListeners();
                this.startPeriodicTasks();
                this.listen(this.config.port, this.config.address);
                this.emit('started');
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to start DHT: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_start', config: this.config, cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('start', networkError);
                throw networkError;
            }
        }
        stop() {
            if (!this.isDHTRunning()) {
                return;
            }
            try {
                this.clearPeriodicTasks();
                if (this.client) {
                    this.client.destroy();
                    this.client = null;
                    this.dht = null;
                }
                this.findNodeQueue = [];
                this.findNodeQueuedKeys.clear();
                this.isProcessingFindNodeQueue = false;
                this.emit('stopped');
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to stop DHT: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_stop', cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('stop', networkError);
            }
        }
        setupEventListeners() {
            if (!this.client)
                return;
            this.client.on('node', (node) => {
                var _a;
                if (node && node.host && node.port) {
                    this.latestReceive = new Date();
                    this.emit('node', node);
                    let nodeKey = `${node.host}:${node.port}`;
                    if (!this.cacheManager.getFindNodeCache().get(nodeKey) &&
                        Math.random() > (((_a = this.client) === null || _a === void 0 ? void 0 : _a.getPendingCount()) || 0) / 10 &&
                        this.peerManager.getNodeCount() < 400) {
                        this.findNode(node, node.id);
                    }
                }
            });
            this.client.on('peer', (peer, infoHash) => {
                if (peer && peer.host && peer.port) {
                    this.latestReceive = new Date();
                    this.peerManager.addPeer({ infoHash, peer });
                    this.emit('peer', { infoHash, peer });
                }
            });
            this.client.on('get_peers', (data) => {
                if (data && data.peer && data.peer.host && data.peer.port) {
                    this.latestReceive = new Date();
                    this.peerManager.importPeer(data.peer);
                    this.emit('infoHash', { infoHash: data.infoHash, peer: data.peer });
                }
            });
            this.client.on('error', (error) => {
                const networkError = new error_1.NetworkError(`DHT error: ${error.message}`, { operation: 'dht_event', cause: error });
                this.handleError('setupEventListeners', networkError);
                this.emit('error', networkError);
            });
            this.client.on('warning', (warning) => {
                const warningMessage = warning instanceof Error ? warning.message : warning;
                if (warningMessage.includes('Unknown type: undefined')) {
                    this.emit('debug', {
                        type: 'malformed_message',
                        message: warningMessage,
                        timestamp: Date.now()
                    });
                    return;
                }
                if (warningMessage.includes('Unexpected transaction id:')) {
                    this.emit('debug', {
                        type: 'transaction_id_mismatch',
                        message: warningMessage,
                        timestamp: Date.now()
                    });
                    return;
                }
                if (warningMessage.includes('Out of order response')) {
                    this.emit('debug', {
                        type: 'out_of_order_response',
                        message: warningMessage,
                        timestamp: Date.now()
                    });
                    return;
                }
                this.emit('warning', warning);
            });
        }
        startPeriodicTasks() {
            var _a, _b, _c, _d, _e, _f;
            this.refreshInterval = setInterval(() => {
                this.refreshNodes();
            }, this.config.refreshPeriod);
            (_b = (_a = this.refreshInterval).unref) === null || _b === void 0 ? void 0 : _b.call(_a);
            this.announceInterval = setInterval(() => {
                const defaultInfoHash = this.config.defaultInfoHash || this.announceInfoHash;
                let announcePort = this.config.defaultPort;
                if (!announcePort) {
                    try {
                        announcePort = this.client && this.client.isListening() ? this.client.getAddress().port : 6881;
                    }
                    catch (_a) {
                        announcePort = 6881;
                    }
                }
                this.announce(defaultInfoHash, announcePort);
            }, this.config.announcePeriod);
            (_d = (_c = this.announceInterval).unref) === null || _d === void 0 ? void 0 : _d.call(_c);
            if (this.config.enableMemoryMonitoring) {
                this.memoryCleanupInterval = setInterval(() => {
                    this.performMemoryCleanup();
                }, this.config.cleanupInterval);
                (_f = (_e = this.memoryCleanupInterval).unref) === null || _f === void 0 ? void 0 : _f.call(_e);
            }
        }
        clearPeriodicTasks() {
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
        refreshNodes() {
            if (!this.client || !this.isDHTRunning())
                return;
            const operationKey = 'refreshNodes';
            this.executeWithRetry(() => __awaiter(this, void 0, void 0, function* () {
                var _a;
                let nodes = this.client.getNodes();
                this.peerManager.updateNodes();
                const shuffledNodes = [...nodes];
                (0, utils_1.shuffle)(shuffledNodes);
                const refreshTime = this.config.refreshTime || 30000;
                const now = Date.now();
                if (now - (this.lastRefreshTime || 0) >= refreshTime) {
                    shuffledNodes.forEach(node => {
                        const shouldCallFindNode = nodes.length < 5 ||
                            (this.peerManager.shouldCallFindNode(node) &&
                                nodes.length < 400 &&
                                Math.random() > (this.client.getPendingCount()) / 12);
                        if (shouldCallFindNode) {
                            this.findNode(node, this.client.nodeId);
                        }
                    });
                    this.lastRefreshTime = now;
                }
                if (nodes.length <= 3) {
                    this.client.bootstrap(true);
                }
                if (((_a = this.metadataWaitingQueues) === null || _a === void 0 ? void 0 : _a.length) > 100) {
                    (0, utils_1.shuffle)(this.metadataWaitingQueues);
                }
                this.boostMetadataFetching();
                this.importUsefulPeers();
                this.emit('refresh');
            }), operationKey);
        }
        boostMetadataFetching() {
            if (!this.metadataManager)
                return;
            try {
                this.metadataManager.boostMetadataFetching();
            }
            catch (error) {
                this.handleError('boostMetadataFetching', error instanceof Error ? error : new Error(String(error)));
            }
        }
        importUsefulPeers() {
            if (!this.peerManager)
                return;
            try {
                this.peerManager.importUsefulPeers();
            }
            catch (error) {
                this.handleError('importUsefulPeers', error instanceof Error ? error : new Error(String(error)));
            }
        }
        announce(infoHash, port, callback) {
            if (!this.isDHTRunning()) {
                const error = new error_1.NetworkError('DHT is not running', { operation: 'announce', infoHash });
                this.handleError('announce', error);
                if (callback)
                    callback(error);
                return;
            }
            this.executeWithRetry(() => __awaiter(this, void 0, void 0, function* () {
                this.client.announce(infoHash, port, (err) => {
                    if (err) {
                        this.handleError('announce', err, { infoHash, port });
                        if (callback)
                            callback(err);
                    }
                    else {
                        this.emit('announce', { infoHash, port });
                        if (callback)
                            callback(null);
                    }
                });
            }), 'announce', { infoHash, port });
        }
        findNode(node, nodeId) {
            if (!this.client || !this.isDHTRunning())
                return;
            if (!node || !node.host || !node.port)
                return;
            const nodeKey = `${node.host}:${node.port}`;
            if (this.findNodeQueuedKeys.has(nodeKey))
                return;
            while (this.findNodeQueue.length >= this.maxFindNodeQueueSize) {
                const dropped = this.findNodeQueue.shift();
                if (dropped && dropped.node) {
                    this.findNodeQueuedKeys.delete(`${dropped.node.host}:${dropped.node.port}`);
                }
            }
            this.findNodeQueue.push({
                node,
                nodeId,
                timestamp: Date.now()
            });
            this.findNodeQueuedKeys.add(nodeKey);
            if (!this.isProcessingFindNodeQueue) {
                this.processFindNodeQueue();
            }
        }
        processFindNodeQueue() {
            var _a, _b;
            if (this.isProcessingFindNodeQueue)
                return;
            this.isProcessingFindNodeQueue = true;
            const processNext = () => {
                var _a, _b;
                if (this.findNodeQueue.length === 0) {
                    this.isProcessingFindNodeQueue = false;
                    return;
                }
                const now = Date.now();
                const timeSinceLastFindNode = now - this.lastFindNodeTime;
                if (timeSinceLastFindNode >= this.findNodeInterval) {
                    let request = this.findNodeQueue.shift();
                    if (request && request.node) {
                        this.findNodeQueuedKeys.delete(`${request.node.host}:${request.node.port}`);
                    }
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
                (_b = (_a = setTimeout(processNext, Math.max(0, this.findNodeInterval - timeSinceLastFindNode))).unref) === null || _b === void 0 ? void 0 : _b.call(_a);
            };
            (_b = (_a = setTimeout(processNext, 0)).unref) === null || _b === void 0 ? void 0 : _b.call(_a);
        }
        executeFindNodeRequest(node, nodeId) {
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                if (!this.peerManager.shouldCallFindNode(node))
                    return;
                this.peerManager.markNodeAsCalled(node);
                const target = nodeId !== undefined && nodeId.length === 20
                    ? (0, utils_1.getNeighborId)(nodeId, this.client.nodeId)
                    : crypto.randomBytes(20);
                this.client.sendFindNode(node, target, (err, reply) => {
                    try {
                        if (node && node.id && this.client && this.client.hasNode(node.id) && (0, utils_1.isNodeId)(node.id, 20)) {
                            if (err && (err.code === 'EUNEXPECTEDNODE' || err.code === 'ETIMEDOUT')) {
                                this.client.removeNode(node.id);
                            }
                        }
                    }
                    catch (e) {
                    }
                    if (reply && reply.r && reply.r.nodes) {
                        const nodes = (0, utils_1.parseNodes)(reply.r.nodes, 20);
                        for (const node of nodes) {
                            if ((0, utils_1.isNodeId)(node.id, 20)) {
                                this.peerManager.importPeer(node);
                            }
                        }
                    }
                });
                this.emit('findNode', node, target);
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to find node: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_find_node', node, cause: error instanceof Error ? error : new Error(String(error)) }, true);
                this.handleError('findNode', networkError);
            }
        }
        lookup(infoHash, callback) {
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                this.client.lookup(infoHash, (err, totalNodes) => {
                    if (err) {
                        const networkError = new error_1.NetworkError(`DHT lookup failed for ${infoHash.toString('hex')}: ${err.message}`, { operation: 'dht_lookup', infoHash: infoHash.toString('hex'), cause: err });
                        this.handleError('lookup', networkError);
                        this.emit('error', networkError);
                    }
                    if (callback) {
                        callback(err, totalNodes);
                    }
                });
                this.emit('lookup', infoHash);
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to lookup: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_lookup', infoHash: infoHash.toString('hex'), cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('lookup', networkError);
            }
        }
        getPeers(infoHash) {
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                this.client.lookup(infoHash);
                this.emit('getPeers', infoHash);
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to get peers: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_get_peers', infoHash: infoHash.toString('hex'), cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('getPeers', networkError);
            }
        }
        findNodesByTarget(target) {
            if (!this.client || !this.isDHTRunning() || !Buffer.isBuffer(target) || target.length !== 20)
                return;
            try {
                this.client.queryClosest(target, () => {
                });
                this.emit('findNodeTarget', target);
            }
            catch (error) {
                this.handleError('findNodesByTarget', error instanceof Error ? error : new Error(String(error)));
            }
        }
        exportNodes() {
            return this.peerManager.exportNodes();
        }
        importNodes(nodes) {
            this.peerManager.importNodes(nodes);
        }
        exportPeers() {
            return this.peerManager.exportPeers();
        }
        importPeers(peers) {
            this.peerManager.importPeers(peers);
        }
        importPeer(peer) {
            this.peerManager.importPeer(peer);
        }
        bootstrap(populate = true) {
            var _a;
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                this.client.bootstrap(populate);
                if (this.config.enhanceBootstrap) {
                    (_a = this.config.bootstrapNodes) === null || _a === void 0 ? void 0 : _a.forEach(node => {
                        this.findNode(node);
                    });
                }
                this.emit('bootstrap', populate);
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to bootstrap: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_bootstrap', populate, cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('bootstrap', networkError);
            }
        }
        refresh() {
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                this.client.bootstrap(true);
                this.emit('refresh');
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to refresh: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_refresh', cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('refresh', networkError);
            }
        }
        addNode(node) {
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                this.client.addNode(node);
                this.emit('addNode', node);
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to add node: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_add_node', peer: node, cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('addNode', networkError);
            }
        }
        removeNode(nodeId) {
            if (!this.client || !this.isDHTRunning())
                return;
            try {
                this.client.removeNode(nodeId);
                this.emit('removeNode', nodeId);
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to remove node: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_remove_node', nodeId: nodeId.toString('hex'), cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('removeNode', networkError);
            }
        }
        getDHTStats() {
            const peerStats = Object.assign(Object.assign({}, this.peerManager.getStatsLite()), this.peerManager.getPeerStats());
            return Object.assign({ isRunning: this.isDHTRunning(), dht: this.client ? {
                    nodes: this.client.getNodes().length,
                    pendingCalls: this.client.getPendingCount(),
                    listening: this.client.isListening(),
                    destroyed: this.client.isDestroyed()
                } : null }, peerStats);
        }
        getClient() {
            return this.client;
        }
        getDHT() {
            return this.dht;
        }
        isDHTRunning() {
            return this.client !== null;
        }
        getIsRunning() {
            return this.isDHTRunning();
        }
        address() {
            if (!this.client || !this.isDHTRunning())
                return null;
            try {
                return this.client.getAddress();
            }
            catch (error) {
                const networkError = new error_1.NetworkError(`Failed to get address: ${error instanceof Error ? error.message : String(error)}`, { operation: 'dht_address', cause: error instanceof Error ? error : new Error(String(error)) });
                this.handleError('address', networkError);
                return null;
            }
        }
        isReady() {
            return this.client ? this.client.isReady() : false;
        }
        getLastReceiveTime() {
            return this.latestReceive ? this.latestReceive.getTime() : 0;
        }
        isListening() {
            return this.client ? this.client.isListening() : false;
        }
        listen(port, address, callback) {
            if (!this.client)
                return;
            this.executeWithRetry(() => __awaiter(this, void 0, void 0, function* () {
                const validatedPort = typeof port === 'number' && port > 0 && port <= 65535 ? port : undefined;
                const validatedAddress = typeof address === 'string' && address.trim() !== '' ? address.trim() : undefined;
                if (validatedPort && validatedAddress && callback) {
                    this.client.listen(validatedPort, validatedAddress, callback);
                }
                else if (validatedPort && callback) {
                    this.client.listen(validatedPort, callback);
                }
                else if (validatedPort) {
                    this.client.listen(validatedPort);
                }
                else {
                    this.client.listen();
                }
                this.emit('listening');
            }), 'listen', { port, address });
        }
        performMemoryCleanup() {
            if (!this.config.enableMemoryMonitoring)
                return;
            const memoryUsage = process.memoryUsage();
            const threshold = this.config.memoryThreshold || 100 * 1024 * 1024;
            if (memoryUsage.heapUsed > threshold) {
                this.emit('memoryWarning', {
                    heapUsed: memoryUsage.heapUsed,
                    heapTotal: memoryUsage.heapTotal,
                    external: memoryUsage.external,
                    rss: memoryUsage.rss,
                    threshold
                });
                this.cleanupMemory();
                super.performMemoryCleanup();
            }
        }
        cleanupMemory() {
            if (this.peerManager && typeof this.peerManager.cleanupOldNodes === 'function') {
                this.peerManager.cleanupOldNodes();
            }
            if (this.client) {
                const now = Date.now();
                const maxAge = 30 * 60 * 1000;
                for (const node of this.client.getNodes()) {
                    if (node.seen && (now - node.seen) > maxAge) {
                        this.client.removeNode(node.id);
                    }
                }
            }
            if (global.gc) {
                global.gc();
            }
            this.emit('memoryCleaned');
        }
        getMemoryStats() {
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
        getManagerName() {
            return 'DHTManager';
        }
        performCleanup() {
        }
        clearData() {
        }
        getStats() {
            return Object.assign(Object.assign({}, this.getStatsLite()), this.getDHTStats());
        }
        handleDHTError(operation, error, context) {
            const networkError = new error_1.NetworkError(`DHT operation failed: ${operation}`, Object.assign(Object.assign({ operation }, context), { cause: error instanceof Error ? error : new Error(String(error)) }));
            super.handleError(operation, networkError, context);
        }
        performDeepCleanup() {
            try {
                this.cleanupMemory();
                super.performDeepCleanup();
            }
            catch (error) {
                this.handleDHTError('performDeepCleanup', error);
            }
        }
        destroy() {
            this.stop();
            super.destroy();
        }
    }
    exports.DHTManager = DHTManager;
});
