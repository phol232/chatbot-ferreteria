import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const ProductRepositoryPort = definePort('ProductRepositoryPort', ['listActive', 'checkAvailability', 'search']);
