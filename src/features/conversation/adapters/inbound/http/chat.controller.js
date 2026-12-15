import { MESSAGE_KINDS } from '../../../domain/message-kind.js';

export function createChatController({ processIncomingMessage, getConversationHistory }) {
  return {
    async chat(req, res) {
      const { userId, message = '', imageBase64 = null } = req.validated.body;
      const result = await processIncomingMessage.execute({ channel: 'api', externalId: userId, text: message, kind: imageBase64 ? MESSAGE_KINDS.IMAGE : MESSAGE_KINDS.TEXT, imageBase64, requestId: req.id });
      res.json({ reply: result.reply, conversationId: result.conversationId, toolsUsed: result.toolsUsed ?? [] });
    },

    async history(req, res) {
      const { userId } = req.validated.params;
      const { channel, limit } = req.validated.query;
      res.json({ messages: await getConversationHistory.execute({ channel, externalId: userId, limit }) });
    }
  };
}
