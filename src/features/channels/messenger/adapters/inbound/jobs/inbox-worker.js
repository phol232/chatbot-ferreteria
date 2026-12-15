export class InboxWorker {
  #loops = new Set();
  #timer = null;
  #stopped = false;

  constructor({ repository, handler, logger, concurrency = 5, leaseSeconds = 120, maxAttempts = 5, retrySeconds = 10, pollMs = 5000 }) {
    this.repository = repository;
    this.handler = handler;
    this.logger = logger;
    this.concurrency = concurrency;
    this.leaseSeconds = leaseSeconds;
    this.maxAttempts = maxAttempts;
    this.retrySeconds = retrySeconds;
    this.pollMs = pollMs;
  }

  kick() {
    while (!this.#stopped && this.#loops.size < this.concurrency) {
      const loop = this.#consume()
        .catch((error) => this.logger.error({ err: error }, 'falló la lectura de la bandeja de entrada'))
        .finally(() => this.#loops.delete(loop));
      this.#loops.add(loop);
    }
  }

  start() {
    this.#timer = setInterval(() => this.kick(), this.pollMs);
    this.#timer.unref();
    this.kick();
  }

  async drain() {
    while (this.#loops.size > 0) {
      await Promise.all(this.#loops);
    }
  }

  async stop() {
    this.#stopped = true;
    clearInterval(this.#timer);
    await this.drain();
  }

  async #consume() {
    while (!this.#stopped) {
      const event = await this.repository.claim({ leaseSeconds: this.leaseSeconds });
      if (!event) return;
      try {
        await this.handler.execute(event);
        await this.repository.complete(event.id);
      } catch (error) {
        this.logger.error({ err: error, eventId: event.eventId, attempt: event.attempts }, 'falló el procesamiento de un evento de Messenger');
        await this.repository.fail(event.id, { error: error.message, retrySeconds: this.retrySeconds * event.attempts, maxAttempts: this.maxAttempts });
      }
    }
  }
}
