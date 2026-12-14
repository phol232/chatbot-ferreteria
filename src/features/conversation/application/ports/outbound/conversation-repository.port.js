import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const ConversationRepositoryPort = definePort('ConversationRepositoryPort', ['getOrCreate', 'saveState', 'withLock']);
