import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const ProcessIncomingMessagePort = definePort('ProcessIncomingMessagePort', ['execute']);
