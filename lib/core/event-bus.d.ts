import { EventEmitter } from 'events';
export interface EventData {
    [key: string]: any;
}
export type EventHandler = (data: EventData) => void | Promise<void>;
export interface EventSubscription {
    event: string;
    handler: EventHandler;
    once?: boolean;
    priority?: number;
}
export declare class EventBus extends EventEmitter {
    private subscribers;
    private prioritySubscribers;
    private eventHistory;
    private maxHistorySize;
    private eventStats;
    constructor();
    subscribe(event: string, handler: EventHandler, options?: {
        once?: boolean;
        priority?: number;
    }): () => void;
    unsubscribe(event: string, handler: EventHandler): void;
    publish(event: string, data?: EventData, options?: {
        async?: boolean;
        recordHistory?: boolean;
    }): void;
    publishAsync(event: string, data?: EventData): Promise<void>;
    private recordEvent;
    private updateEventStats;
    getEventHistory(event?: string, limit?: number): EventData[];
    getEventStats(): Record<string, {
        count: number;
        lastEmitted: number;
    }>;
    getSubscriberCount(event?: string): number;
    getEventNames(): string[];
    clearHistory(): void;
    clearAllSubscriptions(): void;
    setMaxHistorySize(size: number): void;
    hasSubscribers(event: string): boolean;
}
export interface IEventTypes {
    SYSTEM: {
        STARTUP: string;
        SHUTDOWN: string;
        error: string;
        warning: string;
        INFO: string;
        started: string;
        memoryWarning: string;
        performanceStats: string;
        healthCheck: string;
        memoryCleanupCompleted: string;
        restarting: string;
        restarted: string;
        restartFailed: string;
        shuttingDown: string;
        shutdownCompleted: string;
        shutdownFailed: string;
    };
    DHT: {
        STARTED: string;
        STOPPED: string;
        nodeDiscovered: string;
        nodeLost: string;
        querySent: string;
        queryReceived: string;
        responseReceived: string;
        peerFound: string;
        nodeFound: string;
        error: string;
        warning: string;
        infoHashFound: string;
    };
    PEER: {
        connected: string;
        disconnected: string;
        imported: string;
        exported: string;
        updated: string;
    };
    CACHE: {
        HIT: string;
        MISS: string;
        evicted: string;
        cleared: string;
        sizeChanged: string;
    };
    METADATA: {
        fetched: string;
        fetchFailed: string;
        queued: string;
        processing: string;
        completed: string;
        queueRequest: string;
        error: string;
    };
    MANAGER: {
        created: string;
        destroyed: string;
        cleanupCompleted: string;
        memoryWarning: string;
    };
}
export declare const EventTypes: IEventTypes;
export declare function createDefaultEventBus(): EventBus;
export declare const globalEventBus: EventBus;
