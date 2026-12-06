import { EventEmitter } from 'events';
export interface MemoryManagerConfig {
    enableMemoryOptimization: boolean;
    memoryCleanupThreshold: number;
    enableGarbageCollection: boolean;
    maxMemoryUsage: number;
    cleanupInterval: number;
}
export interface MemoryStats {
    heapUsed: number;
    heapTotal: number;
    external: number;
    rss: number;
    heapUsagePercentage: number;
    cleanupCount: number;
    lastCleanupTime: number;
    memoryWarnings: number;
}
export interface MemoryCleanupEvent {
    cleanedItems?: number;
    remainingItems?: number;
    memoryFreed?: number;
    cleanupType: 'light' | 'deep' | 'forced';
    timestamp: number;
}
export declare class MemoryManager extends EventEmitter {
    private config;
    private cleanupInterval?;
    private cleanupCount;
    private memoryWarnings;
    private operationCount;
    constructor(config?: Partial<MemoryManagerConfig>);
    private startPeriodicCleanup;
    performMemoryCleanup(cleanupType?: 'light' | 'deep' | 'forced'): void;
    private executeCleanupOperations;
    private performLightCleanup;
    private performDeepCleanup;
    private performForcedCleanup;
    checkMemoryUsage(): boolean;
    getMemoryStats(): MemoryStats;
    recordOperation(): void;
    updateConfig(newConfig: Partial<MemoryManagerConfig>): void;
    private stopPeriodicCleanup;
    resetStats(): void;
    getMemoryUsagePercentage(): number;
    shouldCleanup(): boolean;
    destroy(): void;
}
