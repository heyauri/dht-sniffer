import { EventEmitter } from 'events';
import { ErrorHandlerImpl } from '../errors/error-handler-impl';
import { ErrorMonitor } from '../errors/error-monitor';
import { CacheManager } from './cache-manager';
export declare class DIContainer extends EventEmitter {
    private services;
    private singletons;
    private instances;
    private initializing;
    private externalServices;
    markExternal(name: string): void;
    register<T>(name: string, factory: () => T, singleton?: boolean): void;
    get<T>(name: string): T;
    has(name: string): boolean;
    remove(name: string): void;
    clear(): Promise<void>;
    getServiceNames(): string[];
    getStats(): {
        services: number;
        singletons: number;
        instances: number;
        total: number;
        serviceNames: string[];
    };
}
export interface ContainerServices {
    errorHandler?: ErrorHandlerImpl;
    errorMonitor?: ErrorMonitor;
    cacheManager?: CacheManager;
}
export declare function createDefaultContainer(config: any, services?: ContainerServices): DIContainer;
export declare const globalContainer: DIContainer;
