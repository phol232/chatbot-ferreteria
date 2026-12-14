import { createHash, timingSafeEqual } from 'node:crypto';
import { UnauthorizedError } from '../../../../domain/errors.js';

const digest = (value) => createHash('sha256').update(value).digest();

export function requireApiKey(apiKey) {
  const expected = digest(apiKey);
  return (req, _res, next) => {
    const received = req.get('x-api-key');
    if (!received || !timingSafeEqual(digest(received), expected)) {
      throw new UnauthorizedError('Falta la clave de API o no es válida (cabecera x-api-key)');
    }
    next();
  };
}
