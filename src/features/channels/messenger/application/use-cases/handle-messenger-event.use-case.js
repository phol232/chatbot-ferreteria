import { MESSAGE_KINDS } from '../../../../conversation/domain/message-kind.js';

export class HandleMessengerEvent {
  constructor({ inboundEventRepository, processIncomingMessage, channelSender, mediaDownloader, logger }) {
    this.inboundEventRepository = inboundEventRepository;
    this.processIncomingMessage = processIncomingMessage;
    this.channelSender = channelSender;
    this.mediaDownloader = mediaDownloader;
    this.logger = logger;
  }

  async execute({ id, eventId, senderId, kind, text, attachmentUrl = null, reply = null }) {
    const started = performance.now();
    let answer = reply;
    if (!answer) {
      await this.#typing(senderId, eventId);
      const imageBase64 = kind === MESSAGE_KINDS.IMAGE ? await this.mediaDownloader.downloadBase64(attachmentUrl) : null;
      ({ reply: answer } = await this.processIncomingMessage.execute({ channel: 'messenger', externalId: senderId, text, kind, imageBase64, requestId: eventId }));
      await this.inboundEventRepository.saveReply(id, answer);
    }
    const sendStarted = performance.now();
    await this.channelSender.sendText(senderId, answer);
    this.logger.info({ eventId, totalMs: Math.round(performance.now() - started), sendMs: Math.round(performance.now() - sendStarted) }, 'respuesta enviada a Messenger');
    return { reply: answer };
  }

  async #typing(senderId, eventId) {
    try {
      await this.channelSender.sendTyping(senderId, true);
    } catch (error) {
      this.logger.warn({ err: error, eventId }, 'no se pudo mostrar el indicador de escritura');
    }
  }
}
