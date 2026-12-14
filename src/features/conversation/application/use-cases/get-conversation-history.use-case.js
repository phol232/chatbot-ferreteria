export class GetConversationHistory {
  constructor({ messageRepository }) {
    this.messageRepository = messageRepository;
  }

  async execute({ channel, externalId, limit }) {
    const messages = await this.messageRepository.listByCustomer(channel, externalId, limit);
    return messages.map(({ role, content, toolName, createdAt }) => ({ role, content, toolName: toolName ?? null, createdAt }));
  }
}
