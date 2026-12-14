export class RegisterContact {
  constructor({ customerRepository, conversationRepository }) {
    this.customerRepository = customerRepository;
    this.conversationRepository = conversationRepository;
  }

  async execute({ channel, externalId }) {
    const customer = await this.customerRepository.upsertByChannel(channel, externalId);
    const conversation = await this.conversationRepository.getOrCreate(customer.id);
    return { customer, conversation };
  }
}
