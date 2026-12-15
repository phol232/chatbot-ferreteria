const BATCH_LIMIT = 50;
const LEASE_SECONDS = 60;
const MAX_ATTEMPTS = 5;

export class DeliverNotifications {
  constructor({ notificationRepository, channelSender = null, logger }) {
    this.notificationRepository = notificationRepository;
    this.logger = logger;
    this.senders = channelSender ? { messenger: ({ recipient, body }) => channelSender.sendText(recipient, body) } : {};
  }

  async execute() {
    const channels = Object.keys(this.senders);
    let sent = 0;
    if (channels.length === 0) return sent;
    for (let index = 0; index < BATCH_LIMIT; index += 1) {
      const notification = await this.notificationRepository.claim({ channels, leaseSeconds: LEASE_SECONDS });
      if (!notification) break;
      try {
        await this.senders[notification.channel](notification);
        await this.notificationRepository.complete(notification.id);
        sent += 1;
      } catch (error) {
        this.logger.warn({ err: error, notificationId: notification.id, channel: notification.channel, attempt: notification.attempts }, 'no se pudo enviar la notificación');
        await this.notificationRepository.fail(notification.id, { error: error.message, retrySeconds: 30 * 2 ** notification.attempts, maxAttempts: MAX_ATTEMPTS });
      }
    }
    return sent;
  }
}
