export interface ValidationError {
    path: string;
    message: string;
    value: unknown;
    expected?: string;
    received?: string;
}
