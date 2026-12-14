import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const CustomerRepositoryPort = definePort('CustomerRepositoryPort', ['upsertByChannel', 'updateContact', 'isFirstContact']);
