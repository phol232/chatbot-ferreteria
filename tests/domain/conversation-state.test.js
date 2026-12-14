import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConversationState } from '../../src/features/conversation/domain/conversation-state.js';

const cement = { productId: 1, sku: 'CEM-PORT-I-42', name: 'Cemento', unit: 'bolsa', unitPriceCents: 2850, quantity: 2 };

describe('ConversationState', () => {
  it('starts empty and lists every missing contact field', () => {
    const state = ConversationState.empty();
    assert.equal(state.draft.isEmpty, true);
    assert.deepEqual(state.missingContactFields(), ['fullName', 'phone', 'address']);
  });

  it('evolves immutably and clears the draft once the order is placed', () => {
    const empty = ConversationState.empty();
    const withDraft = empty.withDraft(empty.draft.addItem(cement)).withContact({ fullName: 'Ana Pérez', phone: '987654321' });
    const placed = withDraft.withOrderPlaced('PED-261214-ABCD');
    assert.equal(empty.draft.isEmpty, true);
    assert.equal(withDraft.draft.totalCents, 5700);
    assert.equal(placed.draft.isEmpty, true);
    assert.equal(placed.lastOrderCode, 'PED-261214-ABCD');
    assert.equal(placed.contact.fullName, 'Ana Pérez');
  });

  it('round trips through JSON and tolerates missing fields', () => {
    const state = ConversationState.empty().withDraft(ConversationState.empty().draft.addItem(cement)).withContact({ address: 'Av. Lima 123' });
    const restored = ConversationState.fromJSON(JSON.stringify(state));
    assert.equal(restored.draft.totalCents, 5700);
    assert.equal(restored.contact.address, 'Av. Lima 123');
    assert.equal(ConversationState.fromJSON({}).draft.isEmpty, true);
    assert.equal(ConversationState.fromJSON(null).lastOrderCode, null);
  });
});
