import { Peer, ParsedMetadata } from '../types';
export interface MetadataFetchTarget {
    infoHash: Buffer;
    peer: Peer;
}
export interface MetadataFetchConfig {
    downloadMaxTime?: number;
    blockPrivateAddresses?: boolean;
}
export declare function fetch(target: MetadataFetchTarget, config: MetadataFetchConfig): Promise<Buffer>;
export declare function parseMetaData(rawMetadata: Buffer): ParsedMetadata;
