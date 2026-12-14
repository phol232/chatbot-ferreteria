import { ValidationError } from '../../../../shared/domain/errors.js';

export class RegisterUnansweredQuestion {
  constructor({ pendingQuestionRepository, logger }) {
    this.pendingQuestionRepository = pendingQuestionRepository;
    this.logger = logger;
  }

  async execute({ conversationId, question }) {
    const text = String(question ?? '').trim().slice(0, 1000);
    if (!text) throw new ValidationError('La consulta es obligatoria');
    const pending = await this.pendingQuestionRepository.add(conversationId, text);
    this.logger.info({ pendingQuestionId: pending.id, conversationId }, 'consulta sin respuesta registrada');
    return pending;
  }
}
