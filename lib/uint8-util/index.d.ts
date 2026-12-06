export declare const arr2text: (data: any, enc?: any) => string;
export declare const text2arr: (str: any) => Uint8Array<ArrayBuffer>;
export declare const arr2base: (data: any) => string;
export declare const base2arr: (str: any) => Uint8Array<ArrayBuffer>;
export declare const hex2bin: (hex: any) => string;
export declare const bin2hex: (bin: any) => string;
export declare const hash: (data: any, format?: any, algo?: string) => Promise<string | Uint8Array<ArrayBufferLike>>;
export declare const randomBytes: (size: any) => Uint8Array<ArrayBuffer>;
export * from './util.js';
