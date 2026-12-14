import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toCents, fromCents, formatPen } from '../../src/shared/domain/money.js';

describe('money', () => {
  it('converts decimal strings and numbers to cents without float errors', () => {
    assert.equal(toCents('28.50'), 2850);
    assert.equal(toCents('7.9'), 790);
    assert.equal(toCents('189'), 18900);
    assert.equal(toCents(9.9), 990);
    assert.equal(toCents(0.1 + 0.2), 30);
  });

  it('formats cents as soles', () => {
    assert.equal(fromCents(6490), '64.90');
    assert.equal(fromCents(5), '0.05');
    assert.equal(formatPen(18900), 'S/ 189.00');
  });

  it('rejects invalid amounts', () => {
    assert.throws(() => toCents('12,50'), TypeError);
    assert.throws(() => toCents(Number.NaN), TypeError);
  });
});
