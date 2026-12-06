import { EventEmitter } from 'events';
import { AppError, ErrorHandler, ErrorType, ErrorStats } from '../types/error';
interface ExtendedErrorStats extends ErrorStats {
    errorRates: {
        '1m': number;
        '5m': number;
        '15m': number;
        '1h': number;
    };
    recoveryStats: {
        totalAttempts: number;
        successfulRecoveries: number;
        failedRecoveries: number;
        recoveryRate: number;
    };
    topErrorTypes: Array<{
        type: string;
        count: number;
    }>;
    timeRange: {
        start: number;
        end: number;
    };
    lastError: ExtendedAppError | null;
    firstError: ExtendedAppError | null;
}
export interface ErrorMonitorConfig {
    statsIntervalMs: number;
    maxRecentErrors: number;
    errorRateWindowMs: number;
    enableAlerts: boolean;
    alertThresholds: {
        errorRate: number;
        criticalErrors: number;
        consecutiveErrors: number;
    };
}
interface ExtendedAppError extends AppError {
    errorId: string;
    timestamp: number;
}
interface ErrorHandlerWithEvents extends ErrorHandler, EventEmitter {
    on(event: string, listener: (...args: any[]) => void): this;
    emit(event: string, ...args: any[]): boolean;
}
export declare class ErrorMonitor extends EventEmitter {
    private errorHandler;
    private config;
    private statsInterval;
    private errorTimestamps;
    private consecutiveErrorCount;
    private lastErrorTime;
    private recoveryStartTime;
    private totalErrors;
    private errorsByType;
    private errorsBySeverity;
    private recentErrors;
    private peakErrorCount;
    constructor(errorHandler: ErrorHandlerWithEvents, config?: Partial<ErrorMonitorConfig>);
    private initErrorCount;
    private initSeverityCount;
    private setupErrorListeners;
    private recordError;
    private startStatsCollection;
    private checkErrorRateThreshold;
    private checkCriticalErrorThreshold;
    private checkConsecutiveErrorThreshold;
    getCurrentStats(): ExtendedErrorStats;
    getStats(): ExtendedErrorStats;
    getErrorTrends(hours?: number): Array<{
        time: number;
        errorCount: number;
        errorRate: number;
    }>;
    resetStats(): void;
    getErrorDetails(errorType: ErrorType): {
        count: number;
        recentErrors: ExtendedAppError[];
        averageTimeBetweenErrors: number;
    };
    stop(): void;
}
export declare class ErrorReportGenerator {
    static generateReport(stats: ExtendedErrorStats): string;
    static generateJSONReport(stats: ExtendedErrorStats): string;
}
export declare let globalErrorMonitor: ErrorMonitor;
export declare function initGlobalErrorMonitor(errorHandler: ErrorHandlerWithEvents, config?: Partial<ErrorMonitorConfig>): void;
export {};
