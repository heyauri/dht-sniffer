import { EventEmitter } from 'events';
export interface BaseProtocolEvents {
    handshake: (infoHash: Buffer, peerId: Buffer, extensions: Record<string, unknown>) => void;
    extended: (extension: string, data: Record<string, unknown>) => void;
    choke: () => void;
    unchoke: () => void;
    interested: () => void;
    uninterested: () => void;
    have: (index: number) => void;
    bitfield: (bitfield: Buffer) => void;
    request: (index: number, offset: number, length: number) => void;
    piece: (index: number, offset: number, buffer: Buffer) => void;
    cancel: (index: number, offset: number, length: number) => void;
    port: (port: number) => void;
    timeout: () => void;
    close: () => void;
    error: (error: Error) => void;
}
export declare class Protocol extends EventEmitter {
    on<U extends keyof BaseProtocolEvents>(event: U, listener: BaseProtocolEvents[U]): this;
    emit<U extends keyof BaseProtocolEvents>(event: U, ...args: Parameters<BaseProtocolEvents[U]>): boolean;
    handshake(infoHash?: Buffer, peerId?: Buffer, extensions?: any): void;
    extended(extension: string, data: any): void;
    choke(): void;
    unchoke(): void;
    interested(): void;
    uninterested(): void;
    have(index: number): void;
    bitfield(bitfield: Buffer): void;
    request(index: number, offset: number, length: number): void;
    piece(index: number, offset: number, buffer: Buffer): void;
    cancel(index: number, offset: number, length: number): void;
    port(port: number): void;
    timeout(): void;
    close(): void;
    destroy(): void;
}
export interface UtMetadataExtension {
    name: string;
    on(event: string, listener: (...args: any[]) => void): this;
    emit(event: string, ...args: any[]): boolean;
    request(piece: number): void;
    data(piece: number, buffer: Buffer): void;
    reject(piece: number): void;
    cancel(): void;
}
export interface MetadataExtensionEvents {
    metadata: (metadata: Buffer, infoHash: Buffer) => void;
    warning: (err: Error | string, infoHash?: Buffer, peer?: any) => void;
    done: () => void;
}
export interface ExtensionMessage {
    type: number;
    payload: any;
}
export interface HandshakeMessage {
    protocol: string;
    extensions: number;
    infoHash: Buffer;
    peerId: Buffer;
}
export interface ExtendedHandshakeMessage {
    m: {
        ut_metadata?: number;
        ut_pex?: number;
        [key: string]: number | undefined;
    };
    metadata_size?: number;
    yourip?: Buffer;
    reqq?: number;
    v?: string;
}
export interface ProtocolExtensionConfig {
    enableUtMetadata?: boolean;
    enableUtPex?: boolean;
    enableDht?: boolean;
    enableLtep?: boolean;
    timeout?: number;
    maxRetries?: number;
}
export interface ExtensionState {
    enabled: boolean;
    supported: boolean;
    handshakeReceived: boolean;
    handshakeSent: boolean;
    lastActivity?: number;
    errorCount: number;
}
export interface ExtendedWire {
    ut_metadata?: UtMetadataExtension;
    extended(ext: string | number, obj: any): void;
    on(event: string, listener: (...args: any[]) => void): this;
    emit(event: string, ...args: any[]): boolean;
}
export interface ProtocolWithExtensions extends Protocol {
    ut_metadata?: UtMetadataExtension;
    extended(ext: string | number, obj: any): void;
}
export interface UtMetadataFactory {
    (wire: ExtendedWire, options?: any): UtMetadataExtension;
}
export declare function isWireWithUtMetadata(wire: any): wire is ExtendedWire & {
    ut_metadata: UtMetadataExtension;
};
export declare function isProtocolInstance(obj: any): obj is Protocol;
