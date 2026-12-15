export class MysqlInboundEventRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async enqueue({ eventId, senderId, kind, text = '', attachmentUrl = null }) {
    const [row] = await this.routines.callOne('sp_inbound_enqueue', [eventId, senderId, kind, text.slice(0, 2000), attachmentUrl]);
    return row.inserted === 1;
  }

  async claim({ leaseSeconds }) {
    const [row] = await this.routines.callOne('sp_inbound_claim', [leaseSeconds]);
    return row ? { id: row.id, eventId: row.mid, senderId: row.sender_id, kind: row.kind, text: row.text, attachmentUrl: row.attachment_url, reply: row.reply, attempts: row.attempts } : null;
  }

  async saveReply(id, reply) {
    await this.routines.call('sp_inbound_save_reply', [id, reply]);
  }

  async complete(id) {
    await this.routines.call('sp_inbound_complete', [id]);
  }

  async fail(id, { error, retrySeconds, maxAttempts }) {
    await this.routines.call('sp_inbound_fail', [id, String(error).slice(0, 500), retrySeconds, maxAttempts]);
  }
}
