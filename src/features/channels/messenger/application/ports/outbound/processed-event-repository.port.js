import { definePort } from '../../../../../../shared/application/ports/define-port.js';

export const ProcessedEventRepositoryPort = definePort('ProcessedEventRepositoryPort', ['markProcessed']);
