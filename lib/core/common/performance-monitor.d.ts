import { EventEmitter } from 'events';
export interface PerformanceMonitorConfig {
    enablePerformanceMonitoring: boolean;
    monitoringInterval: number;
    enableMemoryMonitoring: boolean;
    memoryThreshold: number;
}
export interface PerformanceStats {
    uptime: number;
    memoryUsage?: {
        heapUsed: number;
        heapTotal: number;
        external: number;
        rss: number;
    };
    lastMonitoringTime: number;
    monitoringCount: number;
    customMetrics: Record<string, number>;
}
export interface PerformanceWarningEvent {
    type: 'memory' | 'cpu' | 'custom';
    metric: string;
    value: number;
    threshold: number;
    timestamp: number;
}
export declare class PerformanceMonitor extends EventEmitter {
    private config;
    private monitoringInterval?;
    private startTime;
    private monitoringCount;
    private customMetrics;
    private customThresholds;
    constructor(config?: Partial<PerformanceMonitorConfig>);
    private startMonitoring;
    private performMonitoring;
    private checkMemoryUsage;
    private checkCustomMetrics;
    getPerformanceStats(): PerformanceStats;
    private getMemoryUsage;
    setCustomMetric(name: string, value: number): void;
    incrementCustomMetric(name: string, increment?: number): void;
    setCustomThreshold(name: string, threshold: number): void;
    getCustomMetric(name: string): number | undefined;
    updateConfig(newConfig: Partial<PerformanceMonitorConfig>): void;
    private stopMonitoring;
    resetStats(): void;
    forceMonitoring(): void;
    destroy(): void;
}
