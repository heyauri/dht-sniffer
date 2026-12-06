export interface ValidationResult {
    isValid: boolean;
    errors: string[];
    warnings?: string[];
}
export declare abstract class BaseValidator<T> {
    abstract validate(config: T): ValidationResult;
    protected validateNumber(value: number | undefined, min: number, max: number, field: string, required?: boolean): void;
    protected validateString(value: string | undefined, field: string, required?: boolean, minLength?: number, maxLength?: number): void;
    protected validateBoolean(value: boolean | undefined, field: string, required?: boolean): void;
    protected validateArray(value: any[] | undefined, field: string, required?: boolean, minLength?: number, maxLength?: number): void;
    protected validateObject(value: object | undefined, field: string, required?: boolean): void;
    protected validateIPAddress(value: string | undefined, field: string, required?: boolean): void;
    protected validatePort(value: number | undefined, field: string, required?: boolean): void;
    protected validateInterval(value: number | undefined, field: string, required?: boolean, min?: number): void;
}
export declare class DHTConfigValidator extends BaseValidator<any> {
    validate(config: any): ValidationResult;
}
export declare class CacheConfigValidator extends BaseValidator<any> {
    validate(config: any): ValidationResult;
}
export declare class MetadataConfigValidator extends BaseValidator<any> {
    validate(config: any): ValidationResult;
}
export declare class PeerConfigValidator extends BaseValidator<any> {
    validate(config: any): ValidationResult;
}
export declare class ErrorConfigValidator extends BaseValidator<any> {
    validate(config: any): ValidationResult;
}
export declare class ConfigValidatorManager {
    private validators;
    constructor();
    registerValidator(name: string, validator: BaseValidator<any>): void;
    validate(type: string, config: any): ValidationResult;
    validateAll(configs: Record<string, any>): Record<string, ValidationResult>;
}
export declare const globalConfigValidator: ConfigValidatorManager;
