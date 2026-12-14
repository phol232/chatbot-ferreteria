import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const PendingQuestionRepositoryPort = definePort('PendingQuestionRepositoryPort', ['add', 'list']);
