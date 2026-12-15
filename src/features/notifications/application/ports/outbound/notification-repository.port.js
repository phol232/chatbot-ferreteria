import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const NotificationRepositoryPort = definePort('NotificationRepositoryPort', ['enqueue', 'claim', 'complete', 'fail']);
