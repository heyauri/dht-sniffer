declare function encode(data: any, buffer?: any, offset?: any): any;
declare namespace encode {
    var bytes: number;
    var _floatConversionDetected: boolean;
    var _encode: (buffers: any, data: any) => void;
    var buffer: (buffers: any, data: any) => void;
    var string: (buffers: any, data: any) => void;
    var number: (buffers: any, data: any) => any;
    var dict: (buffers: any, data: any) => void;
    var dictMap: (buffers: any, data: any) => void;
    var list: (buffers: any, data: any) => void;
    var listSet: (buffers: any, data: any) => void;
}
export default encode;
