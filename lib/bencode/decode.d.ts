declare function decode(data: any, start?: any, end?: any, encoding?: any): any;
declare namespace decode {
    var bytes: number;
    var position: number;
    var data: any;
    var encoding: any;
    var next: () => any;
    var find: (chr: any) => number;
    var dictionary: () => {};
    var list: () => any[];
    var integer: () => number;
    var buffer: () => any;
}
export default decode;
