import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, normalizeContact, mergeContact, missingContactFields } from '../../src/features/customers/domain/customer.js';
import { ValidationError } from '../../src/shared/domain/errors.js';

describe('customer contact', () => {
  it('normalizes Peruvian mobile numbers', () => {
    assert.equal(normalizePhone('987 654 321'), '987654321');
    assert.equal(normalizePhone('+51 987-654-321'), '987654321');
    assert.equal(normalizePhone('51987654321'), '987654321');
  });

  it('validates the fields that are provided', () => {
    assert.deepEqual(normalizeContact({ fullName: '  Ana   Pérez ', phone: '+51987654321' }), { fullName: 'Ana Pérez', phone: '987654321', address: null });
    assert.throws(() => normalizeContact({ phone: '012345678' }), (error) => error instanceof ValidationError && 'phone' in error.details);
    assert.throws(() => normalizeContact({ fullName: '1' }), (error) => 'fullName' in error.details);
    assert.throws(() => normalizeContact({ address: 'x' }), (error) => 'address' in error.details);
  });

  it('merges partial updates and reports what is missing', () => {
    const first = mergeContact(null, { fullName: 'Ana Pérez' });
    const second = mergeContact(first, { phone: '987654321' });
    assert.deepEqual(missingContactFields(second), ['address']);
    assert.deepEqual(missingContactFields(mergeContact(second, { address: 'Av. Lima 123' })), []);
  });
});
