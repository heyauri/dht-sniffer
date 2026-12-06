import { ErrorType, ErrorSeverity, ErrorContext, RecoveryStrategy, AppError, NetworkError, DHTError, MetadataError, CacheError, ValidationError, SystemError, ErrorHandler, ErrorStats, ErrorReport } from '../types/error';
import { ErrorHandlerImpl } from './error-handler-impl';
export { ErrorType, ErrorSeverity, ErrorContext, RecoveryStrategy, AppError, NetworkError, DHTError, MetadataError, CacheError, ValidationError, SystemError, ErrorHandler, ErrorStats, ErrorReport };
export { ErrorHandlerImpl };
export { ErrorHandlerImpl as DefaultErrorHandler };
export declare const globalErrorHandler: ErrorHandlerImpl;
