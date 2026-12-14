export class MysqlProcessedEventRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async markProcessed(mid) {
    const [row] = await this.routines.callOne('sp_event_mark_processed', [mid]);
    return Number(row.inserted) === 1;
  }
}
