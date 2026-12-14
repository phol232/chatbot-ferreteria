import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const VectorStorePort = definePort('VectorStorePort', ['ensureCollection', 'upsert', 'search', 'listPoints', 'delete']);
