import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const ChannelSenderPort = definePort('ChannelSenderPort', ['sendText', 'sendTyping']);
