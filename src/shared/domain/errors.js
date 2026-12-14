export class AppError extends Error {
  constructor(code, message, { status = 500, details, cause, expose = status < 500 } = {}) {
    super(message, { cause });
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.details = details;
    this.expose = expose;
  }
}

export class ValidationError extends AppError {
  constructor(message, details, options = {}) {
    super('VALIDATION_ERROR', message, { status: 400, details, ...options });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'No autorizado') {
    super('UNAUTHORIZED', message, { status: 401 });
  }
}

export class NotFoundError extends AppError {
  constructor(resource, message = `No se encontró ${resource}`) {
    super('NOT_FOUND', message, { status: 404, details: { resource } });
  }
}

export class DomainError extends AppError {
  constructor(code, message, details, options = {}) {
    super(code, message, { status: 422, details, ...options });
  }
}

export class InsufficientStockError extends DomainError {
  constructor(lines = []) {
    super('INSUFFICIENT_STOCK', 'No hay stock suficiente para algunos productos', { lines }, { status: 409 });
  }
}

export class ConcurrencyError extends AppError {
  constructor(message = 'El recurso está ocupado, inténtalo nuevamente') {
    super('BUSY', message, { status: 409 });
  }
}

export class ExternalServiceError extends AppError {
  constructor(service, message, options = {}) {
    super('EXTERNAL_SERVICE_ERROR', message, { status: 502, details: { service }, expose: false, ...options });
  }
}
