import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const FaqRepositoryPort = definePort('FaqRepositoryPort', ['listActive', 'search']);
