(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports", "../types/error", "../utils/dht-utils", "../utils/array-utils", "./base-manager", "./node-table"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.PeerManager = void 0;
    const error_1 = require("../types/error");
    const dht_utils_1 = require("../utils/dht-utils");
    const array_utils_1 = require("../utils/array-utils");
    const base_manager_1 = require("./base-manager");
    const node_table_1 = require("./node-table");
    class PeerManager extends base_manager_1.BaseManager {
        constructor(config, dht, cacheManager, errorHandler) {
            super(config, errorHandler);
            this.dht = dht;
            this.cacheManager = cacheManager;
            this.config = Object.assign(this.config, {
                maxNodes: 10000,
                nodeRefreshTime: 5 * 60 * 1000,
                findNodeProbability: 0.1,
                maxNodeAge: 24 * 60 * 60 * 1000
            }, config);
            this.nodeTable = new node_table_1.NodeTable(this.config.maxNodes, this.config.maxNodeAge || 24 * 60 * 60 * 1000);
        }
        importPeer(peer) {
            if (!peer || !peer.host || !peer.port) {
                this.handleError('importPeer', new error_1.ValidationError('Invalid peer data', { peer }), { peer, errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            const peerKey = (0, dht_utils_1.getPeerKey)(peer);
            if (!this.nodeTable.has(peer)) {
                try {
                    if (this.dht && typeof this.dht.addNode === 'function') {
                        this.dht.addNode({ host: peer.host, port: peer.port });
                    }
                    this.addNode(peer);
                    this.cacheManager.addPeerToCache(peerKey, { peer });
                }
                catch (error) {
                    this.handleError('importPeer', error, { peer, errorType: error_1.ErrorType.NETWORK });
                }
            }
        }
        importUsefulPeers() {
            if (!this.cacheManager || !this.cacheManager.getUsefulPeers) {
                this.handleError('importUsefulPeers', new error_1.ValidationError('Cache manager not available', { operation: 'importUsefulPeers' }), { errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            try {
                const usefulPeers = this.cacheManager.getUsefulPeers();
                const peers = (0, array_utils_1.shuffle)([...usefulPeers.values()]);
                const pendingCount = this.getPendingCount();
                for (const entry of peers) {
                    const peer = entry && entry.peer;
                    if (!peer)
                        continue;
                    if (Math.random() > Math.min(0.99, (pendingCount / 50 + this.nodeTable.size / 500))) {
                        this.importPeer(peer);
                    }
                }
            }
            catch (error) {
                this.handleError('importUsefulPeers', error, { errorType: error_1.ErrorType.SYSTEM });
            }
        }
        exportUsefulPeers() {
            const usefulPeers = this.cacheManager.getUsefulPeers();
            const peers = [];
            for (const [_key, value] of usefulPeers) {
                if (value.peer && value.peer.host && value.peer.port) {
                    peers.push(Object.assign({}, value.peer));
                }
            }
            return peers;
        }
        updateNodes() {
            if (!this.dht) {
                this.handleError('updateNodes', new error_1.ValidationError('DHT client not available', { operation: 'updateNodes' }), { errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            try {
                this.nodeTable.replace(this.getAllNodes());
                this.nodeTable.shuffle();
            }
            catch (error) {
                this.handleError('updateNodes', error, { errorType: error_1.ErrorType.NETWORK });
            }
        }
        getNodeCount() {
            return this.nodeTable.size;
        }
        getNodesDict() {
            return this.nodeTable.getNodesDict();
        }
        getNodes() {
            return this.nodeTable.getNodes();
        }
        shouldExpandNodes(lastReceiveTime) {
            const timeDiff = Date.now() - lastReceiveTime.getTime();
            return this.nodeTable.size < 5 || timeDiff > this.config.nodeRefreshTime;
        }
        shouldCallFindNode(node) {
            const nodeKey = `${node.host}:${node.port}`;
            const findNodeCache = this.cacheManager.getFindNodeCache();
            const latestCalledPeers = this.cacheManager.getLatestCalledPeers();
            const pendingCount = this.getPendingCount();
            return !findNodeCache.get(nodeKey) &&
                !latestCalledPeers.get(nodeKey) &&
                Math.random() > this.config.findNodeProbability + pendingCount / 10 &&
                this.nodeTable.size < this.config.maxNodes;
        }
        markNodeAsCalled(node) {
            const nodeKey = `${node.host}:${node.port}`;
            const findNodeCache = this.cacheManager.getFindNodeCache();
            const latestCalledPeers = this.cacheManager.getLatestCalledPeers();
            findNodeCache.set(nodeKey, 1);
            latestCalledPeers.set(nodeKey, 1);
        }
        isNodeCountCritical() {
            return this.nodeTable.size <= 3;
        }
        setDHT(dht) {
            this.dht = dht;
        }
        getPendingCount() {
            var _a, _b;
            if (!this.dht)
                return 0;
            if (typeof this.dht.getPendingCount === 'function') {
                return this.dht.getPendingCount();
            }
            return ((_b = (_a = this.dht._rpc) === null || _a === void 0 ? void 0 : _a.pending) === null || _b === void 0 ? void 0 : _b.length) || 0;
        }
        getAllNodes() {
            var _a, _b;
            if (!this.dht)
                return [];
            if (typeof this.dht.getNodes === 'function') {
                return this.dht.getNodes();
            }
            return ((_b = (_a = this.dht._rpc) === null || _a === void 0 ? void 0 : _a.nodes) === null || _b === void 0 ? void 0 : _b.toArray()) || [];
        }
        cleanup() {
            try {
                const cleanedNodes = this.nodeTable.cleanup();
                this.emit('cleanupCompleted', {
                    remainingNodes: this.nodeTable.size,
                    cleanedNodes
                });
            }
            catch (error) {
                this.handleError('cleanup', error, { errorType: error_1.ErrorType.SYSTEM });
            }
        }
        addNode(node) {
            if (!node || !node.host || !node.port) {
                this.handleError('addNode', new error_1.ValidationError('Invalid node data', { node }), { node, errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            try {
                if (this.nodeTable.add(node)) {
                    this.emit('node', node);
                }
            }
            catch (error) {
                this.handleError('addNode', error, { node, errorType: error_1.ErrorType.SYSTEM });
            }
        }
        addPeer(peerInfo) {
            if (!peerInfo || !peerInfo.peer || !peerInfo.infoHash) {
                this.handleError('addPeer', new error_1.ValidationError('Invalid peer info', { peerInfo }), { peerInfo, errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            if (!peerInfo.peer.host || !peerInfo.peer.port) {
                this.handleError('addPeer', new error_1.ValidationError('Peer address or port is undefined', { peer: peerInfo.peer }), { peer: peerInfo.peer, errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            try {
                const { peer, infoHash } = peerInfo;
                const peerKey = (0, dht_utils_1.getPeerKey)(peer);
                this.cacheManager.addPeerToCache(peerKey, { peer, infoHash });
                this.emit('peer', { infoHash, peer });
            }
            catch (error) {
                this.handleError('addPeer', error instanceof Error ? error : new Error(String(error)), { peerInfo, errorType: error_1.ErrorType.CACHE });
            }
        }
        exportNodes() {
            return this.nodeTable.getNodes().filter(node => node && node.host && node.port);
        }
        importNodes(nodes) {
            if (!Array.isArray(nodes)) {
                this.handleError('importNodes', new error_1.ValidationError('Nodes must be an array', { nodes }), { nodes, errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            try {
                for (const node of nodes) {
                    if (!node || !node.host || !node.port) {
                        this.handleError('importNodes', new error_1.ValidationError('Node address or port is undefined', { node }), { node, errorType: error_1.ErrorType.VALIDATION });
                        continue;
                    }
                    this.addNode(node);
                }
            }
            catch (error) {
                this.handleError('importNodes', error instanceof Error ? error : new Error(String(error)), { nodes, errorType: error_1.ErrorType.SYSTEM });
            }
        }
        exportPeers() {
            return this.exportUsefulPeers();
        }
        importPeers(peers) {
            if (!Array.isArray(peers)) {
                this.handleError('importPeers', new error_1.ValidationError('Peers must be an array', { peers }), { peers, errorType: error_1.ErrorType.VALIDATION });
                return;
            }
            try {
                for (const peer of peers) {
                    this.importPeer(peer);
                }
            }
            catch (error) {
                this.handleError('importPeers', error instanceof Error ? error : new Error(String(error)), { peers, errorType: error_1.ErrorType.CACHE });
            }
        }
        getPeerStats() {
            return {
                nodeCount: this.nodeTable.size,
                peerCount: this.cacheManager.getPeerCount(),
                cacheStats: this.cacheManager.getCacheStats()
            };
        }
        clearPeerData() {
            this.nodeTable.clear();
            this.emit('peerDataCleared');
        }
        cleanupOldNodes() {
            this.nodeTable.cleanup();
        }
        getManagerName() {
            return 'PeerManager';
        }
        performCleanup() {
            try {
                this.cleanupOldNodes();
                if (this.config.enableMemoryMonitoring) {
                }
            }
            catch (error) {
                this.handleError('performCleanup', error instanceof Error ? error : new Error(String(error)), { errorType: error_1.ErrorType.SYSTEM });
            }
        }
        clearData() {
            this.clearPeerData();
        }
        getStats() {
            return Object.assign(Object.assign({}, this.getStatsLite()), this.getPeerStats());
        }
        handlePeerError(operation, error, context) {
            const peerError = new error_1.ValidationError(`Peer operation failed: ${operation}`, Object.assign(Object.assign({ operation }, context), { cause: error instanceof Error ? error : new Error(String(error)) }));
            super.handleError(operation, peerError, context);
        }
        performDeepCleanup() {
            try {
                this.clearPeerData();
                super.performDeepCleanup();
            }
            catch (error) {
                this.handlePeerError('performDeepCleanup', error);
            }
        }
    }
    exports.PeerManager = PeerManager;
});
