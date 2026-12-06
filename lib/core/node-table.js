(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports", "../utils/dht-utils"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.NodeTable = void 0;
    const dht_utils_1 = require("../utils/dht-utils");
    class NodeTable {
        constructor(maxNodes, maxNodeAge) {
            this.maxNodes = maxNodes;
            this.maxNodeAge = maxNodeAge;
            this.nodes = [];
            this.nodesDict = {};
            this.nodeCreationTimes = new Map();
        }
        get size() {
            return this.nodes.length;
        }
        getNodes() {
            return [...this.nodes];
        }
        getNodesDict() {
            return Object.assign({}, this.nodesDict);
        }
        has(node) {
            if (!node || !node.host || !node.port)
                return false;
            return !!this.nodesDict[(0, dht_utils_1.getPeerKey)(node)];
        }
        add(node) {
            if (!node || !node.host || !node.port)
                return false;
            const nodeKey = (0, dht_utils_1.getPeerKey)(node);
            if (this.nodesDict[nodeKey])
                return false;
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
        replace(nodes) {
            this.nodes = nodes;
            this.nodesDict = {};
            const now = Date.now();
            const nextCreationTimes = new Map();
            for (const node of nodes) {
                if (!node || !node.host || !node.port)
                    continue;
                const nodeKey = (0, dht_utils_1.getPeerKey)(node);
                this.nodesDict[nodeKey] = 1;
                nextCreationTimes.set(nodeKey, this.nodeCreationTimes.get(nodeKey) || now);
            }
            this.nodeCreationTimes = nextCreationTimes;
        }
        shuffle() {
            for (let i = this.nodes.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                const tmp = this.nodes[i];
                this.nodes[i] = this.nodes[j];
                this.nodes[j] = tmp;
            }
        }
        cleanup(now = Date.now()) {
            const before = this.nodes.length;
            this.nodes = this.nodes.filter(node => {
                const nodeKey = (0, dht_utils_1.getPeerKey)(node);
                const creationTime = this.nodeCreationTimes.get(nodeKey);
                if (creationTime && (now - creationTime) > this.maxNodeAge) {
                    this.nodeCreationTimes.delete(nodeKey);
                    return false;
                }
                return true;
            });
            for (const [nodeKey, creationTime] of this.nodeCreationTimes) {
                if ((now - creationTime) > this.maxNodeAge) {
                    this.nodeCreationTimes.delete(nodeKey);
                }
            }
            this.nodesDict = {};
            for (const node of this.nodes) {
                this.nodesDict[(0, dht_utils_1.getPeerKey)(node)] = 1;
            }
            return before - this.nodes.length;
        }
        clear() {
            this.nodes = [];
            this.nodesDict = {};
            this.nodeCreationTimes.clear();
        }
    }
    exports.NodeTable = NodeTable;
});
