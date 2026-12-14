function toFaq(row) {
  return Object.freeze({ id: Number(row.id), category: row.category, question: row.question, answer: row.answer, contentHash: row.content_hash ?? null });
}

export class MysqlFaqRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async listActive() {
    return (await this.routines.callOne('sp_faqs_list')).map(toFaq);
  }

  async search(query, limit = 3) {
    return (await this.routines.callOne('sp_faqs_search', [query, limit])).map((row) => ({ ...toFaq(row), score: Number(row.score) }));
  }
}
