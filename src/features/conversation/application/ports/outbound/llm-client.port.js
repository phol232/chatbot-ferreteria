import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const LlmClientPort = definePort('LlmClientPort', ['respond']);
