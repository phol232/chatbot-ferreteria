export class Poller {
  #timer = null;
  #running = null;

  constructor({ name, task, intervalMs, logger }) {
    this.name = name;
    this.task = task;
    this.intervalMs = intervalMs;
    this.logger = logger;
  }

  run() {
    this.#running ??= Promise.resolve()
      .then(() => this.task())
      .catch((error) => this.logger.error({ err: error, job: this.name }, 'falló la tarea periódica'))
      .finally(() => {
        this.#running = null;
      });
    return this.#running;
  }

  start() {
    this.#timer = setInterval(() => this.run(), this.intervalMs);
    this.#timer.unref();
    this.run();
  }

  async stop() {
    clearInterval(this.#timer);
    await this.#running;
  }
}
