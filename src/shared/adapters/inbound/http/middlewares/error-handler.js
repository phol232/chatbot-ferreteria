import { AppError } from '../../../../domain/errors.js';

const BODY_ERRORS = Object.freeze({
  'entity.parse.failed': { status: 400, code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es un JSON válido' },
  'entity.too.large': { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'La solicitud es demasiado grande' }
});

function describe(error) {
  if (BODY_ERRORS[error?.type]) return BODY_ERRORS[error.type];
  if (error instanceof AppError && error.expose) {
    return { status: error.status, code: error.code, message: error.message, details: error.details };
  }
  if (error instanceof AppError) {
    return { status: error.status, code: error.code, message: 'Un servicio externo no respondió. Inténtalo nuevamente en unos minutos.' };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'Ocurrió un error interno' };
}

export function errorHandler(logger) {
  return (error, req, res, next) => {
    const { status, code, message, details } = describe(error);
    if (status >= 500) {
      logger.error({ err: error, requestId: req.id }, 'error al atender la solicitud');
    }
    if (res.headersSent) return next(error);
    res.status(status).json({ error: { code, message, ...(details === undefined ? {} : { details }), requestId: req.id } });
  };
}
