import { LRUCache } from 'lru-cache';
import { ErrorHandlerImpl } from '../errors/error-handler';
import { CacheConfig, CacheStats } from '../types/cache';
import { BaseManager, BaseManagerConfig, ManagerStats } from './base-manager';
interface ExtendedMemoryUsage extends NodeJS.MemoryUsage {
    cacheMemory: number;
    isMemoryWarning: boolean;
}
export interface CacheManagerExtendedConfig extends CacheConfig, BaseManagerConfig {
}
export declare class CacheManager extends BaseManager {
    private fetchedTuple;
    private fetchedInfoHash;
    private findNodeCache;
    private latestCalledPeers;
    private usefulPeers;
    private metadataFetchingCache;
    private metadataFailureCache;
    private counter;
    protected config: CacheManagerExtendedConfig;
    private compressedCache;
    private cacheAccessHistory;
    private circuitBreakerState;
    private retryAttempts;
    constructor(config: CacheManagerExtendedConfig, errorHandler?: ErrorHandlerImpl);
    getFetchedTuple(): LRUCache<string, number>;
    getFetchedInfoHash(): LRUCache<string, number>;
    getFindNodeCache(): LRUCache<string, number>;
    getLatestCalledPeers(): LRUCache<string, number>;
    getUsefulPeers(): LRUCache<string, any>;
    getMetadataFetchingCache(): LRUCache<string, number>;
    getMetadataFailureCache(): LRUCache<string, number>;
    incrementFetchedTupleHit(): void;
    incrementFetchedInfoHashHit(): void;
    incrementFetchedTupleMiss(): void;
    incrementFetchedInfoHashMiss(): void;
    getCacheStats(): CacheStats;
    getDetailedStats(): CacheStats & {
        cacheSizes: {
            fetchedTuple: number;
            fetchedInfoHash: number;
            findNodeCache: number;
            latestCalledPeers: number;
            usefulPeers: number;
            metadataFetchingCache: number;
        };
        accessHistorySize: number;
        uptime: number;
    };
    clearAllCaches(): void;
    addPeerToCache(peerKey: string, peerInfo: {
        peer: any;
        infoHash?: Buffer;
    }): void;
    getPeerCount(): number;
    resetStats(): void;
    private updateHitRate;
    private adjustCacheSizes;
    private increaseCacheSizes;
    private decreaseCacheSizes;
    preheatCache(data: Array<{
        key: string;
        value: number;
        cacheName: string;
    }>): void;
    private resetAllCircuitBreakers;
    protected performDeepCleanup(): void;
    protected getManagerName(): string;
    protected performCleanup(): void;
    protected clearData(): void;
    getStats(): ManagerStats & CacheStats;
    protected handleCacheError(operation: string, error: any, context?: any): void;
    validateConfig(config: CacheManagerExtendedConfig): void;
    private shouldCompress;
    private compressData;
    private decompressData;
    getCompressedPeer(peerKey: string): any | null;
    private calculateCacheMemory;
    getMemoryUsage(): ExtendedMemoryUsage;
    private clearExpiredAccessHistory;
    cleanupMemory(): Promise<void>;
    getCompressionStats(): {
        compressedItems: number;
        estimatedOriginalSize: number;
        compressedSize: number;
        compressionRatio: number;
    };
}
export type { CacheConfig } from '../types/cache';
