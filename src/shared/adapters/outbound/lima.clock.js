import { toLocalDateTime } from '../../application/local-datetime.js';

export class SystemClock {
  constructor({ timeZone = 'America/Lima' } = {}) {
    this.timeZone = timeZone;
  }

  now() {
    return new Date();
  }

  businessLocal(date = this.now()) {
    const dateTime = toLocalDateTime(date, this.timeZone);
    return { dateTime, date: dateTime.slice(0, 10), time: dateTime.slice(11, 16) };
  }
}
