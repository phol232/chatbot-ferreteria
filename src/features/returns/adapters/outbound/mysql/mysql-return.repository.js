import { fromJson, toJson } from '../../../../../shared/adapters/outbound/mysql/call-procedure.js';

function toReturn(row) {
  return {
    code: row.code,
    orderCode: row.order_code,
    reason: row.reason,
    status: row.status,
    note: row.resolution_note,
    restocked: row.restocked === 1,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    channel: row.channel,
    externalId: row.external_id,
    items: (fromJson(row.items) ?? []).sort((a, b) => a.productId - b.productId)
  };
}

export class MysqlReturnRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async request({ customerId, orderCode, items, reason, windowDays }) {
    const payload = items.length === 0 ? null : toJson(items.map(({ productId, quantity }) => ({ product_id: productId, quantity })));
    const [row] = await this.routines.callOne('sp_return_request', [customerId, orderCode, payload, reason, windowDays]);
    return { code: row.code, status: row.status };
  }

  async list({ status = null, limit = 50 } = {}) {
    return (await this.routines.callOne('sp_returns_list', [status, null, limit])).map(toReturn);
  }

  async findByCode(code) {
    const [row] = await this.routines.callOne('sp_returns_list', [null, code, 1]);
    return row ? toReturn(row) : null;
  }

  async resolve({ code, approved, note, restock, notifications }) {
    const [row] = await this.routines.callOne('sp_return_resolve', [code, approved ? 1 : 0, note, restock ? 1 : 0, toJson(notifications)]);
    return { code: row.code, status: row.status };
  }
}
