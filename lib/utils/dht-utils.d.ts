export declare function getRandomId(): Buffer;
export declare function getNeighborId(target: Buffer, nid: Buffer): Buffer;
export declare function isNodeId(id: Buffer, idLength: number): boolean;
export declare function parseNodes(buf: Buffer, idLength: number): Array<{
    id: Buffer;
    host: string;
    port: number;
    distance: number;
    token: string | null;
}>;
export declare function getPeerKey(peer: {
    host: string;
    port: number;
}): string;
