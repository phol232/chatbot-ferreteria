import { mergeContact, missingContactFields } from '../../domain/customer.js';

export class UpdateCustomerDetails {
  constructor({ customerRepository }) {
    this.customerRepository = customerRepository;
  }

  async execute({ customerId, currentContact, details }) {
    const contact = mergeContact(currentContact, details);
    await this.customerRepository.updateContact(customerId, contact);
    return { contact, missing: missingContactFields(contact) };
  }
}
