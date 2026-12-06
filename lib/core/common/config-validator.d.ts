export declare class ConfigValidationError extends Error {
    readonly field?: string;
    readonly value?: any;
    readonly expected?: string;
    constructor(message: string, field?: string, value?: any, expected?: string);
}
export interface ValidationRule {
    field: string;
    required?: boolean;
    type?: 'string' | 'number' | 'boolean' | 'object' | 'array';
    min?: number;
    max?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: RegExp;
    enum?: any[];
    custom?: (value: any) => boolean | string;
    message?: string;
}
export declare class ConfigValidator {
    private rules;
    private errors;
    constructor();
    addRule(configType: string, rule: ValidationRule): void;
    addRules(configType: string, rules: ValidationRule[]): void;
    validate(configType: string, config: any): boolean;
    private validateRule;
    private validateType;
    getErrors(): ConfigValidationError[];
    getFirstError(): ConfigValidationError | null;
    clearErrors(): void;
    removeRules(configType: string): void;
    getConfigTypes(): string[];
    validateOrThrow(configType: string, config: any): void;
}
export declare class ValidationRules {
    static getDHTManagerRules(): ValidationRule[];
    static getMetadataManagerRules(): ValidationRule[];
    static getCacheManagerRules(): ValidationRule[];
    static getBaseManagerRules(): ValidationRule[];
}
export declare function createConfigValidator(): ConfigValidator;
