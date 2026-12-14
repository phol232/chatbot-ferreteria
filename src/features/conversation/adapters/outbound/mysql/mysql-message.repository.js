import { fromJson, toJson } from '../../../../../shared/adapters/outbound/mysql/call-procedure.js';

function toMessage(row) {
  return {
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    role: row.role,
    content: row.content,
    toolName: row.tool_name,
    toolPayload: fromJson(row.tool_payload),
    tokens: row.tokens,
    createdAt: row.created_at
  };
}

export class MysqlMessageRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async append(conversationId, { role, content, toolName = null, toolPayload = null, tokens = null }) {
    const [row] = await this.routines.callOne('sp_message_insert', [conversationId, role, content ?? '', toolName, toJson(toolPayload), tokens]);
    return { id: Number(row.id), conversationId, role, content: content ?? '', toolName, toolPayload, tokens };
  }

  async recent(conversationId, limit) {
    return (await this.routines.callOne('sp_messages_recent', [conversationId, limit])).map(toMessage);
  }

  async listByCustomer(channel, externalId, limit) {
    return (await this.routines.callOne('sp_conversation_messages_by_external', [channel, externalId, limit])).map(toMessage);
  }
}
