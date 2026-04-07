export class AppError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function createValidationError(details) {
  return new AppError('Validation failed', 400, details);
}

export function isAppError(error) {
  return error instanceof AppError;
}
