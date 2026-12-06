import { Peer } from '../types/dht';
export declare class NodeTable {
    private readonly maxNodes;
    private readonly maxNodeAge;
    private nodes;
    private nodesDict;
    private nodeCreationTimes;
    constructor(maxNodes: number, maxNodeAge: number);
    get size(): number;
    getNodes(): Peer[];
    getNodesDict(): Record<string, number>;
    has(node: Peer): boolean;
    add(node: Peer): boolean;
    replace(nodes: Peer[]): void;
    shuffle(): void;
    cleanup(now?: number): number;
    clear(): void;
}
