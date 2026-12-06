import { ErrorHandlerImpl } from '../errors/error-handler';
import { Peer, PeerManagerConfig } from '../types/dht';
import { BaseManager, BaseManagerConfig, ManagerStats } from './base-manager';
export interface PeerManagerExtendedConfig extends PeerManagerConfig, BaseManagerConfig {
}
export declare class PeerManager extends BaseManager {
    protected config: PeerManagerExtendedConfig;
    private dht;
    private cacheManager;
    private nodeTable;
    constructor(config: PeerManagerExtendedConfig, dht: any, cacheManager: any, errorHandler?: ErrorHandlerImpl);
    importPeer(peer: Peer): void;
    importUsefulPeers(): void;
    exportUsefulPeers(): Peer[];
    updateNodes(): void;
    getNodeCount(): number;
    getNodesDict(): Record<string, number>;
    getNodes(): Peer[];
    shouldExpandNodes(lastReceiveTime: Date): boolean;
    shouldCallFindNode(node: Peer): boolean;
    markNodeAsCalled(node: Peer): void;
    isNodeCountCritical(): boolean;
    setDHT(dht: any): void;
    private getPendingCount;
    private getAllNodes;
    cleanup(): void;
    addNode(node: Peer): void;
    addPeer(peerInfo: {
        peer: Peer;
        infoHash: Buffer;
    }): void;
    exportNodes(): Peer[];
    importNodes(nodes: Peer[]): void;
    exportPeers(): Peer[];
    importPeers(peers: Peer[]): void;
    getPeerStats(): {
        nodeCount: number;
        peerCount: any;
        cacheStats: any;
    };
    clearPeerData(): void;
    cleanupOldNodes(): void;
    protected getManagerName(): string;
    protected performCleanup(): void;
    protected clearData(): void;
    getStats(): ManagerStats & any;
    protected handlePeerError(operation: string, error: any, context?: any): void;
    protected performDeepCleanup(): void;
}
