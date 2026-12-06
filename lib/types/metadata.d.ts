export interface MetadataFetchTarget {
    infoHash: Buffer;
    peer: Peer;
}
export interface MetadataFetchConfig {
    downloadMaxTime?: number;
}
export interface MetadataInfo {
    length?: number;
    files?: Array<{
        length: number;
        path: string[];
    }>;
    name?: string;
    pieceLength?: number;
    pieces?: Buffer;
    private?: boolean;
    [key: string]: unknown;
}
export interface ParsedMetadata {
    infoHash: Buffer;
    name: string;
    size: number;
    torrentType: 'single' | 'multiple';
    filePaths: string[] | string;
    info: MetadataInfo;
    rawMetadata: Buffer;
}
export interface Metadata {
    infoHash: Buffer;
    name: string;
    size: number;
    torrentType: 'single' | 'multiple';
    filePaths: string[];
    info: MetadataInfo;
    rawMetadata: Buffer;
    timestamp: number;
    peer?: Peer;
}
export interface MetadataError {
    infoHash: Buffer;
    error: Error | string;
    timestamp?: number;
    retryCount?: number;
}
export interface MetadataWaitingItem {
    infoHash: Buffer;
    peer: Peer;
    infoHashStr: string;
    enqueuedAt?: number;
}
export interface MetadataStats {
    fetchingNum: number;
    metadataWaitingQueueSize: number;
    uniqueWaitingKeys: number;
    activeFetchingCount: number;
    totalFetchCount: number;
    successFetchCount: number;
    failedFetchCount: number;
    successRate: number;
    uptime: number;
    aggressiveLimit: number;
}
export interface MetadataManagerConfig {
    maximumParallelFetchingTorrent: number;
    maximumWaitingQueueSize: number;
    downloadMaxTime: number;
    ignoreFetched: boolean;
    aggressiveLevel: number;
    enableRetry?: boolean;
    maxRetries?: number;
    retryDelay?: number;
    retryBackoffFactor?: number;
    enablePerformanceMonitoring?: boolean;
    performanceMonitoringInterval?: number;
    maxConcurrentRequests?: number;
    requestTimeout?: number;
    enableMemoryOptimization?: boolean;
    memoryCleanupThreshold?: number;
    blockPrivateAddresses?: boolean;
    fetchedInfoHashStorePath?: string;
}
import { Peer } from './dht';
