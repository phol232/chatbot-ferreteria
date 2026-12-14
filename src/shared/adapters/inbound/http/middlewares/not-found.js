import { NotFoundError } from '../../../../domain/errors.js';

export function notFound(req) {
  throw new NotFoundError('ruta', `No existe la ruta ${req.method} ${req.path}`);
}
