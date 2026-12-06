import { ErrorHandlerImpl } from '../errors/error-handler';
import { ErrorType } from '../types/error';
import { RetryManager, RetryConfig } from './common/retry-manager';
import { PerformanceMonitor, PerformanceMonitorConfig } from './common/performance-monitor';
import { MemoryManager, MemoryManagerConfig } from './common/memory-manager';
import { ConfigValidator, ValidationRule } from './common/config-validator';
import { ConfigValidationEventEmitter, ConfigValidationMixin } from './common/config-mixin';
import { EventListenerMixin } from './common/event-listener-mixin';
import { ErrorHandlingMixin } from './common/error-handling-mixin';
export interface BaseManagerConfig {
    enableErrorHandling?: boolean;
    enableMemoryMonitoring?: boolean;
    cleanupInterval?: number;
    memoryThreshold?: number;
    retryConfig?: RetryConfig;
    performanceConfig?: PerformanceMonitorConfig;
    memoryConfig?: MemoryManagerConfig;
    enableRetry?: boolean;
    enablePerformanceMonitoring?: boolean;
}
export interface ManagerStats {
    uptime: number;
    memoryUsage?: {
        heapUsed: number;
        heapTotal: number;
        external: number;
        rss: number;
    };
    lastCleanupTime?: number;
    cleanupCount?: number;
}
export declare abstract class BaseManager extends ConfigValidationEventEmitter implements ConfigValidationMixin, EventListenerMixin, ErrorHandlingMixin {
    protected config: BaseManagerConfig;
    protected cleanupInterval: NodeJS.Timeout | null;
    protected startTime: number;
    protected cleanupCount: number;
    protected lastCleanupTime: number;
    protected isDestroyed: boolean;
    protected retryManager?: RetryManager;
    protected performanceMonitor?: PerformanceMonitor;
    protected memoryManager?: MemoryManager;
    protected configValidator?: ConfigValidator;
    constructor(config: BaseManagerConfig, errorHandler?: ErrorHandlerImpl);
    startTimers(): void;
    stopTimers(): void;
    protected abstract getManagerName(): string;
    private initializeCommonModules;
    private setupCommonEventListeners;
    validateConfig(config: BaseManagerConfig): void;
    protected abstract performCleanup(): void;
    getStatsLite(): ManagerStats;
    getStats(): ManagerStats;
    protected getMemoryUsage(): NodeJS.MemoryUsage;
    handleError(operation: string, error: any, context?: any, errorType?: ErrorType): void;
    handleWarning(operation: string, message: string, context?: any): void;
    handleCriticalError(operation: string, error: any, context?: any): void;
    private startPeriodicCleanup;
    private executeCleanup;
    private checkMemoryUsage;
    protected performDeepCleanup(): void;
    protected stopPeriodicCleanup(): void;
    protected abstract clearData(): void;
    clear(): void;
    protected executeWithRetry<T>(operation: () => Promise<T>, operationName: string, context?: any): Promise<T>;
    protected addPerformanceMetric(name: string, value: number): void;
    protected performMemoryCleanup(): void;
    protected validateConfiguration(config: any, rules: ValidationRule[]): void;
    destroy(): void;
    private destroyCommonModules;
}
