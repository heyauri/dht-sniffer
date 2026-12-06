import { EventEmitter } from 'events';
export interface RetryConfig {
    enableRetry: boolean;
    maxRetries: number;
    retryDelay: number;
    retryBackoffFactor: number;
    requestTimeout: number;
}
export interface RetryStats {
    totalAttempts: number;
    successfulAttempts: number;
    failedAttempts: number;
    currentRetryCount: Record<string, number>;
}
export interface RetryEvent {
    operation: string;
    attempt: number;
    maxAttempts: number;
    delay: number;
    error: string;
    context?: any;
}
export declare class RetryManager extends EventEmitter {
    private config;
    private retryCount;
    private stats;
    constructor(config?: Partial<RetryConfig>);
    executeWithRetry<T>(operation: () => Promise<T>, operationKey: string, context?: any): Promise<T>;
    resetRetryCount(operationKey: string): void;
    cleanupExpiredRetries(maxAge?: number): void;
    getRetryStats(): RetryStats;
    private getOperationStartTime;
    updateConfig(newConfig: Partial<RetryConfig>): void;
    clearAllRetryCounts(): void;
    destroy(): void;
}
