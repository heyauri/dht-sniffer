export { RetryManager } from './retry-manager';
export type { RetryConfig, RetryStats, RetryEvent } from './retry-manager';
export { PerformanceMonitor } from './performance-monitor';
export type { PerformanceMonitorConfig, PerformanceStats, PerformanceWarningEvent } from './performance-monitor';
export { MemoryManager } from './memory-manager';
export type { MemoryManagerConfig, MemoryStats, MemoryCleanupEvent } from './memory-manager';
export { ConfigValidator, ValidationRules, createConfigValidator } from './config-validator';
export type { ValidationRule, ConfigValidationError } from './config-validator';
export declare class CommonModulesFactory {
    static createRetryManager(config?: Partial<import('./retry-manager').RetryConfig>): import('./retry-manager').RetryManager;
    static createPerformanceMonitor(config?: Partial<import('./performance-monitor').PerformanceMonitorConfig>): import('./performance-monitor').PerformanceMonitor;
    static createMemoryManager(config?: Partial<import('./memory-manager').MemoryManagerConfig>): import('./memory-manager').MemoryManager;
    static createConfigValidator(): import('./config-validator').ConfigValidator;
}
export interface CommonModulesConfig {
    retry?: Partial<import('./retry-manager').RetryConfig>;
    performance?: Partial<import('./performance-monitor').PerformanceMonitorConfig>;
    memory?: Partial<import('./memory-manager').MemoryManagerConfig>;
}
export interface CommonModules {
    retryManager: import('./retry-manager').RetryManager;
    performanceMonitor: import('./performance-monitor').PerformanceMonitor;
    memoryManager: import('./memory-manager').MemoryManager;
    configValidator: import('./config-validator').ConfigValidator;
}
export declare function createCommonModules(config?: CommonModulesConfig): CommonModules;
