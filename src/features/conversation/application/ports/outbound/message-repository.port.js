import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const MessageRepositoryPort = definePort('MessageRepositoryPort', ['append', 'recent', 'listByCustomer']);
