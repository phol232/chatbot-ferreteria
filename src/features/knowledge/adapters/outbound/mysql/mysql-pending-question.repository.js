function toPendingQuestion(row) {
  return {
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    customerId: Number(row.customer_id),
    ...(row.channel === undefined ? {} : { channel: row.channel, externalId: row.external_id }),
    question: row.question,
    status: row.status,
    answer: row.answer ?? null,
    createdAt: row.created_at,
    answeredAt: row.answered_at ?? null
  };
}

export class MysqlPendingQuestionRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async add(conversationId, question) {
    const [row] = await this.routines.callOne('sp_pending_question_insert', [conversationId, question.trim()]);
    return toPendingQuestion(row);
  }

  async list({ status = null, limit = 50 } = {}) {
    return (await this.routines.callOne('sp_pending_questions_list', [status, limit])).map(toPendingQuestion);
  }
}
