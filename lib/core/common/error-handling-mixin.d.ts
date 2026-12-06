import { EventEmitter } from 'events';
import { ErrorHandlerImpl } from '../../errors/error-handler';
import { ErrorType, ErrorSeverity } from '../../types/error';
export interface ErrorHandlingConfig {
    enableErrorHandling?: boolean;
    enableErrorLogging?: boolean;
    enableErrorRecovery?: boolean;
    maxErrorHistory?: number;
    errorThreshold?: number;
    errorThresholdWindow?: number;
}
export interface ErrorHandlingMixin {
    handleError(operation: string, error: any, context?: any, errorType?: ErrorType): void;
    handleWarning(operation: string, warning: string, context?: any): void;
    handleCriticalError(operation: string, error: any, context?: any): void;
    getErrorStats(): {
        totalErrors: number;
        errorsByType: Record<ErrorType, number>;
        errorsBySeverity: Record<ErrorSeverity, number>;
        recentErrors: Array<{
            error: Error;
            timestamp: number;
            operation: string;
        }>;
    };
    clearErrorHistory(): void;
    setErrorThreshold(threshold: number, window: number): void;
}
export declare class ErrorHandlingEventEmitter extends EventEmitter implements ErrorHandlingMixin {
    protected errorHandler: ErrorHandlerImpl;
    protected errorConfig: ErrorHandlingConfig;
    private errorHistory;
    private errorCounts;
    private severityCounts;
    private errorTimestamps;
    private errorThreshold;
    private errorThresholdWindow;
    private managerName;
    constructor(errorHandler?: ErrorHandlerImpl, errorConfig?: ErrorHandlingConfig);
    private initializeErrorHandling;
    handleError(operation: string, error: any, context?: any, errorType?: ErrorType): void;
    handleWarning(operation: string, warning: string, context?: any): void;
    handleCriticalError(operation: string, error: any, context?: any): void;
    getErrorStats(): {
        totalErrors: number;
        errorsByType: Record<ErrorType, number>;
        errorsBySeverity: Record<ErrorSeverity, number>;
        recentErrors: {
            error: Error;
            timestamp: number;
            operation: string;
        }[];
    };
    clearErrorHistory(): void;
    setErrorThreshold(threshold: number, window: number): void;
    private normalizeError;
    private recordError;
    private determineSeverity;
    private checkErrorThreshold;
    private logError;
    private attemptErrorRecovery;
}
export declare class ErrorHandlingDecorator {
    static create(errorHandler: ErrorHandlerImpl, operation: string, _errorType?: ErrorType, context?: any): (_target: any, propertyKey: string, descriptor: PropertyDescriptor) => PropertyDescriptor;
}
