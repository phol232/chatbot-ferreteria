export class MysqlNotificationRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async enqueue({ channel, recipient, subject, body }) {
    await this.routines.call('sp_notification_enqueue', [channel, recipient, subject, body]);
  }

  async claim({ channels, leaseSeconds }) {
    const [row] = await this.routines.callOne('sp_notification_claim', [channels.join(','), leaseSeconds]);
    return row ? { id: row.id, channel: row.channel, recipient: row.recipient, subject: row.subject, body: row.body, attempts: row.attempts } : null;
  }

  async complete(id) {
    await this.routines.call('sp_notification_complete', [id]);
  }

  async fail(id, { error, retrySeconds, maxAttempts }) {
    await this.routines.call('sp_notification_fail', [id, String(error).slice(0, 500), retrySeconds, maxAttempts]);
  }
}
