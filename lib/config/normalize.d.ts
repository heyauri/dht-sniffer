export interface NormalizedSnifferConfig {
    dht: Record<string, any>;
    metadata: Record<string, any>;
    cache: Record<string, any>;
    peer: Record<string, any>;
    error: Record<string, any>;
    errorMonitorConfig?: any;
    services: {
        errorHandler?: any;
        errorMonitor?: any;
        cacheManager?: any;
    };
}
export declare function normalizeSnifferConfig(config: any): NormalizedSnifferConfig;
