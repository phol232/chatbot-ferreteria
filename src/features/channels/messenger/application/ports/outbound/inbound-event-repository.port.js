import { definePort } from '../../../../../../shared/application/ports/define-port.js';

export const InboundEventRepositoryPort = definePort('InboundEventRepositoryPort', ['enqueue', 'claim', 'saveReply', 'complete', 'fail']);
