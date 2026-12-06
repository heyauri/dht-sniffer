import encode from './encode';
import decode from './decode';
import byteLength from './encoding-length';
declare const encodingLength: typeof byteLength;
export { encode, decode, byteLength, encodingLength };
declare const _default: {
    encode: typeof encode;
    decode: typeof decode;
    byteLength: typeof byteLength;
    encodingLength: typeof byteLength;
};
export default _default;
