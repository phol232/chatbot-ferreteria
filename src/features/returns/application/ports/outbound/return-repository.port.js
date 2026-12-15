import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const ReturnRepositoryPort = definePort('ReturnRepositoryPort', ['request', 'list', 'findByCode', 'resolve']);
