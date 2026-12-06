import { EventEmitter } from 'events';
export interface DHTClientOptions {
    port?: number;
    bootstrap?: boolean | string[];
    bootstrapNodes?: Array<{
        host: string;
        port: number;
    }>;
    maxTables?: number;
    maxValues?: number;
    maxPeers?: number;
    maxAge?: number;
    timeBucketOutdated?: number;
    [key: string]: any;
}
export interface DHTClientNode {
    id?: Buffer;
    host: string;
    port: number;
    [key: string]: any;
}
export declare class DHTClient extends EventEmitter {
    private dht;
    readonly nodeId: Buffer;
    constructor(options?: DHTClientOptions);
    raw(): any;
    listen(...args: any[]): void;
    destroy(callback?: () => void): void;
    isListening(): boolean;
    isReady(): boolean;
    isDestroyed(): boolean;
    getAddress(): any;
    getNodes(): DHTClientNode[];
    getPendingCount(): number;
    addNode(node: {
        host: string;
        port: number;
        id?: Buffer;
    }): void;
    removeNode(nodeId: Buffer): void;
    hasNode(nodeId: Buffer): boolean;
    sendFindNode(node: DHTClientNode, target: Buffer, callback: (err: any, reply: any) => void): void;
    queryClosest(target: Buffer, callback?: (err: any, totalNodes?: number) => void): void;
    bootstrap(populate?: boolean): void;
    announce(infoHash: string | Buffer, port: number, callback?: (err: Error | null) => void): void;
    lookup(infoHash: Buffer, callback?: (err: Error | null, totalNodes?: number) => void): any;
}
