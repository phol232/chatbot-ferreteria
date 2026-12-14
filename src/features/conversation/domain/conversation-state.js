import { OrderDraft } from '../../orders/domain/order.js';
import { emptyContact, mergeContact, missingContactFields, CONTACT_FIELDS } from '../../customers/domain/customer.js';

export class ConversationState {
  constructor({ draft = OrderDraft.empty(), contact = emptyContact(), lastOrderCode = null } = {}) {
    this.draft = draft;
    this.contact = Object.freeze({ ...emptyContact(), ...contact });
    this.lastOrderCode = lastOrderCode;
    Object.freeze(this);
  }

  static empty() {
    return new ConversationState();
  }

  static fromJSON(json) {
    const source = typeof json === 'string' ? JSON.parse(json) : (json ?? {});
    const contact = Object.fromEntries(CONTACT_FIELDS.map((field) => [field, source.contact?.[field] ?? null]));
    return new ConversationState({
      draft: OrderDraft.fromJSON(source.draft),
      contact,
      lastOrderCode: source.lastOrderCode ?? null
    });
  }

  withDraft(draft) {
    return new ConversationState({ ...this, draft });
  }

  withContact(partial) {
    return new ConversationState({ ...this, contact: mergeContact(this.contact, partial) });
  }

  withOrderPlaced(code) {
    return new ConversationState({ ...this, draft: OrderDraft.empty(), lastOrderCode: code });
  }

  missingContactFields() {
    return missingContactFields(this.contact);
  }

  toJSON() {
    return { draft: this.draft.toJSON(), contact: { ...this.contact }, lastOrderCode: this.lastOrderCode };
  }
}
