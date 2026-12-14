import { toLocalString } from './call-procedure.js';

export class MysqlBusinessCalendar {
  constructor(routines) {
    this.routines = routines;
  }

  async status(localDateTime) {
    const row = await this.routines.fn({
      open: { name: 'fn_is_business_open', params: [localDateTime] },
      next: { name: 'fn_next_business_opening', params: [localDateTime] }
    });
    return { isOpen: row.open === 1, nextOpening: toLocalString(row.next) };
  }
}
