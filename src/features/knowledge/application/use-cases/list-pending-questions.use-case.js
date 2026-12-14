export class ListPendingQuestions {
  constructor({ pendingQuestionRepository }) {
    this.pendingQuestionRepository = pendingQuestionRepository;
  }

  async execute({ status, limit }) {
    const rows = await this.pendingQuestionRepository.list({ status, limit });
    return rows.map(({ id, channel, externalId, question, status: current, answer, createdAt }) => ({ id, channel, userId: externalId, question, status: current, answer, createdAt }));
  }
}
