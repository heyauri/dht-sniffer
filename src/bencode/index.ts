// "bencode": "^4.0.0", 
import encode from './encode'
import decode from './decode'
import byteLength from './encoding-length'
/**
 * Determines the amount of bytes
 * needed to encode the given value
 * @param  {Object|Array|Uint8Array|String|Number|Boolean} value
 * @return {Number} byteCount
 */
const encodingLength = byteLength

// 同时提供具名导出，避免 `import * as bencode` 编译后拿不到方法
export { encode, decode, byteLength, encodingLength }
export default { encode, decode, byteLength, encodingLength }
