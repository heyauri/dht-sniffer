(function (factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        var v = factory(require, exports);
        if (v !== undefined) module.exports = v;
    }
    else if (typeof define === "function" && define.amd) {
        define(["require", "exports", "events", "crypto", "./dht"], factory);
    }
})(function (require, exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DHTClient = void 0;
    const events_1 = require("events");
    const crypto = require("crypto");
    const dht_1 = require("./dht");
    const FORWARDED_EVENTS = [
        'node',
        'peer',
        'get_peers',
        'error',
        'warning',
        'listening',
        'ready',
        'announce_peer',
        'find_node',
        'announce',
        'lookup',
        'put',
        'get'
    ];
    class DHTClient extends events_1.EventEmitter {
        constructor(options = {}) {
            super();
            this.dht = new dht_1.DHT(options);
            this.nodeId = this.dht.nodeId;
            for (const event of FORWARDED_EVENTS) {
                this.dht.on(event, (...args) => this.emit(event, ...args));
            }
        }
        raw() {
            return this.dht;
        }
        listen(...args) {
            this.dht.listen(...args);
        }
        destroy(callback) {
            this.dht.destroy(callback);
        }
        isListening() {
            return !!(this.dht && this.dht.listening);
        }
        isReady() {
            return !!(this.dht && this.dht.ready);
        }
        isDestroyed() {
            return !!(this.dht && this.dht.destroyed);
        }
        getAddress() {
            return this.dht.address();
        }
        getNodes() {
            const nodes = this.dht && this.dht._rpc && this.dht._rpc.nodes;
            return nodes && typeof nodes.toArray === 'function' ? nodes.toArray() : [];
        }
        getPendingCount() {
            const pending = this.dht && this.dht._rpc && this.dht._rpc.pending;
            return Array.isArray(pending) ? pending.length : 0;
        }
        addNode(node) {
            this.dht.addNode(node);
        }
        removeNode(nodeId) {
            this.dht.removeNode(nodeId);
        }
        hasNode(nodeId) {
            const nodes = this.dht && this.dht._rpc && this.dht._rpc.nodes;
            return !!(nodes && typeof nodes.get === 'function' && nodes.get(nodeId));
        }
        sendFindNode(node, target, callback) {
            const message = {
                t: crypto.randomBytes(4),
                y: 'q',
                q: 'find_node',
                a: {
                    id: this.nodeId,
                    target
                }
            };
            this.dht._rpc.query(node, message, callback);
        }
        queryClosest(target, callback) {
            this.dht._rpc.closest(target, {
                q: 'find_node',
                a: { id: this.nodeId, target }
            }, null, callback || (() => { }));
        }
        bootstrap(populate = true) {
            this.dht._bootstrap(populate);
        }
        announce(infoHash, port, callback) {
            this.dht.announce(infoHash, port, callback);
        }
        lookup(infoHash, callback) {
            return this.dht.lookup(infoHash, callback);
        }
    }
    exports.DHTClient = DHTClient;
});
