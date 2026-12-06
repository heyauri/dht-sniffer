import { EventEmitter } from 'events';
import { ErrorHandler, ErrorType, ErrorSeverity, ErrorContext, AppError } from '../types/error';
export declare class ErrorHandlerImpl extends EventEmitter implements ErrorHandler {
    private errorHistory;
    private errorCounts;
    private lastErrorTime;
    private handlers;
    private lastLogTime;
    constructor();
    handleError(error: Error | AppError, context?: Partial<ErrorContext>): void;
    registerHandler(type: ErrorType, handler: (error: AppError) => void): void;
    unregisterHandler(type: ErrorType): void;
    getErrorStats(): {
        totalErrors: number;
        errorsByType: Record<ErrorType, number>;
        errorsBySeverity: Record<ErrorSeverity, number>;
    };
    private normalizeError;
    private addToHistory;
    private updateErrorCounts;
    private emitBySeverity;
    private logError;
}
export declare const globalErrorHandler: ErrorHandlerImpl;
