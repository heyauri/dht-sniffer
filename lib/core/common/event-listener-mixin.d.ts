import { ErrorHandlerImpl } from '../../errors/error-handler';
import { ErrorHandlingEventEmitter } from './error-handling-mixin';
export interface EventListenerConfig {
    event: string;
    handler: (...args: any[]) => void;
    errorHandler?: ErrorHandlerImpl;
    errorContext?: any;
    once?: boolean;
    priority?: number;
}
export interface EventListenerMixin {
    setupEventListeners(): void;
    addEventListener(config: EventListenerConfig): void;
    removeEventListener(event: string, handler: (...args: any[]) => void): void;
    removeAllEventListeners(): void;
    safeEmit(event: string, ...args: any[]): boolean;
}
export declare class EventListenerEventEmitter extends ErrorHandlingEventEmitter implements EventListenerMixin {
    private eventListeners;
    setupEventListeners(): void;
    addEventListener(config: EventListenerConfig): void;
    removeEventListener(event: string, handler: (...args: any[]) => void): void;
    removeAllEventListeners(): void;
    safeEmit(event: string, ...args: any[]): boolean;
    private createSafeHandler;
    setupBatchEventListeners(configs: EventListenerConfig[]): void;
    getEventListenerCount(event?: string): number;
}
export declare class EventListenerFactory {
    static createErrorListener(_errorHandler: ErrorHandlerImpl, managerName: string, errorContext?: any): EventListenerConfig;
    static createWarningListener(_errorHandler: ErrorHandlerImpl, managerName: string): EventListenerConfig;
    static createPerformanceWarningListener(_errorHandler: ErrorHandlerImpl, managerName: string): EventListenerConfig;
    static createMemoryCleanupListener(_errorHandler: ErrorHandlerImpl, managerName: string): EventListenerConfig;
    static createRetryListener(_errorHandler: ErrorHandlerImpl, managerName: string): EventListenerConfig;
}
