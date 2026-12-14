import { ConversationState } from '../../../domain/conversation-state.js';
import { ConcurrencyError } from '../../../../../shared/domain/errors.js';
import { fromJson, toJson } from '../../../../../shared/adapters/outbound/mysql/call-procedure.js';

export class MysqlConversationRepository {
  constructor(routines, { lockPool }) {
    this.routines = routines;
    this.lockPool = lockPool;
  }

  async getOrCreate(customerId) {
    const [row] = await this.routines.callOne('sp_conversation_get_or_create', [customerId]);
    return { id: Number(row.id), customerId: Number(row.customer_id), state: ConversationState.fromJSON(fromJson(row.state)) };
  }

  async saveState(conversationId, state) {
    await this.routines.call('sp_conversation_set_state', [conversationId, toJson(state.toJSON())]);
  }

  async withLock(conversationId, work, { timeoutSeconds = 30 } = {}) {
    return this.routines.withConnection(async (connection) => {
      const { locked } = await this.routines.fn({ locked: { name: 'fn_conversation_lock', params: [conversationId, timeoutSeconds] } }, connection);
      if (locked !== 1) throw new ConcurrencyError();
      try {
        return await work();
      } finally {
        await this.routines.fn({ released: { name: 'fn_conversation_unlock', params: [conversationId] } }, connection);
      }
    }, this.lockPool);
  }
}
