export class EventDispatcher {
  #tails = new Map();

  constructor({ handler, logger }) {
    this.handler = handler;
    this.logger = logger;
  }

  dispatch(event) {
    const previous = this.#tails.get(event.senderId) ?? Promise.resolve();
    const next = previous
      .then(() => this.handler.execute(event))
      .catch((error) => this.logger.error({ err: error, eventId: event.eventId, requestId: event.requestId }, 'falló el procesamiento de un evento de Messenger'))
      .finally(() => {
        if (this.#tails.get(event.senderId) === next) this.#tails.delete(event.senderId);
      });
    this.#tails.set(event.senderId, next);
    return next;
  }

  async drain() {
    while (this.#tails.size > 0) {
      await Promise.all(this.#tails.values());
    }
  }
}
