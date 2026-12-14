export class HandleMessengerEvent {
  constructor({ processedEventRepository, processIncomingMessage, channelSender, logger }) {
    this.processedEventRepository = processedEventRepository;
    this.processIncomingMessage = processIncomingMessage;
    this.channelSender = channelSender;
    this.logger = logger;
  }

  async execute({ eventId, senderId, kind, text, requestId = null }) {
    if (!(await this.processedEventRepository.markProcessed(eventId))) {
      this.logger.info({ eventId, requestId }, 'evento de Messenger duplicado, se omite');
      return { duplicate: true };
    }
    await this.#typing(senderId, requestId);
    const { reply } = await this.processIncomingMessage.execute({ channel: 'messenger', externalId: senderId, text, kind, requestId });
    await this.channelSender.sendText(senderId, reply);
    return { duplicate: false, reply };
  }

  async #typing(senderId, requestId) {
    try {
      await this.channelSender.sendTyping(senderId, true);
    } catch (error) {
      this.logger.warn({ err: error, requestId }, 'no se pudo mostrar el indicador de escritura');
    }
  }
}
