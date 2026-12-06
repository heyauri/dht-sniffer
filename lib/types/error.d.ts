export declare enum ErrorType {
    NETWORK = "NETWORK",
    DHT = "DHT",
    METADATA = "METADATA",
    CACHE = "CACHE",
    PEER = "PEER",
    CONFIG = "CONFIG",
    VALIDATION = "VALIDATION",
    SYSTEM = "SYSTEM",
    UNKNOWN = "UNKNOWN"
}
export declare enum ErrorSeverity {
    DEBUG = "DEBUG",
    INFO = "INFO",
    WARNING = "WARNING",
    LOW = "LOW",
    MEDIUM = "MEDIUM",
    HIGH = "HIGH",
    ERROR = "ERROR",
    CRITICAL = "CRITICAL",
    FATAL = "FATAL"
}
export interface ErrorContext {
    timestamp: number;
    component: string;
    operation?: string;
    metadata?: Record<string, unknown>;
    stack?: string;
    cause?: Error;
    arguments?: unknown[];
    batchIndex?: number;
    executionType?: string;
    retryAttempts?: number;
    finalDelay?: number;
    timeoutMs?: number;
    [key: string]: unknown;
}
export interface RecoveryStrategy {
    canRecover(error: AppError): boolean;
    recover(error: AppError): Promise<boolean>;
    getDelay(attempt: number): number;
    getMaxAttempts(): number;
}
export interface ErrorRecord {
    id: string;
    type: ErrorType;
    message: string;
    severity: ErrorSeverity;
    timestamp: number;
    context: ErrorContext;
    recoverable: boolean;
    retryCount: number;
}
export interface RecoveryOptions {
    maxRetries?: number;
    baseDelay?: number;
    maxDelay?: number;
    backoffFactor?: number;
    jitter?: boolean;
    enableExponentialBackoff?: boolean;
}
export interface RecoveryResult {
    success: boolean;
    attempts: number;
    totalDelay: number;
    recoveryTime: number;
    finalError?: AppError;
}
export declare class AppError extends Error {
    readonly type: ErrorType;
    readonly severity: ErrorSeverity;
    readonly context: ErrorContext;
    readonly recoverable: boolean;
    readonly recoveryStrategy?: RecoveryStrategy;
    readonly timestamp: number;
    readonly errorId: string;
    constructor(message: string, type?: ErrorType, severity?: ErrorSeverity, context?: Partial<ErrorContext>, recoverable?: boolean, recoveryStrategy?: RecoveryStrategy);
    toJSON(): {
        name: string;
        message: string;
        type: ErrorType;
        severity: ErrorSeverity;
        context: ErrorContext;
        recoverable: boolean;
        recoveryStrategy: RecoveryStrategy;
        timestamp: number;
        stack: string;
    };
}
export declare class NetworkError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class DHTError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class MetadataError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class CacheError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class ConfigError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class ValidationError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class SystemError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare class TimeoutError extends AppError {
    constructor(message: string, context?: Partial<ErrorContext>, recoverable?: boolean);
}
export declare function isAppError(error: Error | AppError): error is AppError;
export interface ErrorHandler {
    handleError(error: Error | AppError, context?: Partial<ErrorContext>): void;
    registerHandler(type: ErrorType, handler: (error: AppError) => void): void;
    unregisterHandler(type: ErrorType): void;
    getErrorStats(): {
        totalErrors: number;
        errorsByType: Record<ErrorType, number>;
        errorsBySeverity: Record<ErrorSeverity, number>;
    };
}
export interface ErrorStats {
    totalErrors: number;
    errorsByType: Record<ErrorType, number>;
    errorsBySeverity: Record<ErrorSeverity, number>;
    recentErrors: AppError[];
    lastErrorTime?: number;
}
export interface ErrorReport {
    timestamp: number;
    error: AppError;
    context: {
        system: {
            uptime: number;
            memoryUsage: NodeJS.MemoryUsage;
            cpuUsage: NodeJS.CpuUsage;
        };
        application: {
            version: string;
            environment: string;
        };
    };
}
