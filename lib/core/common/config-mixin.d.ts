import { BaseManagerConfig } from '../base-manager';
import { ValidationRule } from './config-validator';
import { EventListenerEventEmitter } from './event-listener-mixin';
export interface ConfigValidationMixin {
    validateConfig(config: BaseManagerConfig): void;
    getConfigDefaults(): BaseManagerConfig;
    mergeWithDefaults(config: BaseManagerConfig): BaseManagerConfig;
}
export declare class ConfigValidationEventEmitter extends EventListenerEventEmitter implements ConfigValidationMixin {
    getConfigDefaults(): BaseManagerConfig;
    mergeWithDefaults(config: BaseManagerConfig): BaseManagerConfig;
    validateConfig(config: BaseManagerConfig): void;
}
export declare const cacheConfigValidationRules: ValidationRule[];
export declare const dhtConfigValidationRules: ValidationRule[];
export declare const peerConfigValidationRules: ValidationRule[];
