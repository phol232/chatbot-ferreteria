import { createCustomer } from '../../../domain/customer.js';

function toCustomer(row) {
  return createCustomer({ id: row.id, channel: row.channel, externalId: row.external_id, fullName: row.full_name, phone: row.phone, address: row.address });
}

export class MysqlCustomerRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async upsertByChannel(channel, externalId) {
    const [row] = await this.routines.callOne('sp_customer_upsert', [channel, externalId]);
    return toCustomer(row);
  }

  async updateContact(customerId, contact) {
    const [row] = await this.routines.callOne('sp_customer_update_contact', [customerId, contact.fullName ?? null, contact.phone ?? null, contact.address ?? null]);
    return toCustomer(row);
  }

  async isFirstContact(customerId) {
    const { first } = await this.routines.fn({ first: { name: 'fn_is_first_contact', params: [customerId] } });
    return first === 1;
  }
}
