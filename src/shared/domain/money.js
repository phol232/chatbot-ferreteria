export function toCents(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`Monto inválido: ${value}`);
    return Math.round(value * 100);
  }
  const text = String(value).trim();
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new TypeError(`Monto inválido: ${value}`);
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '0').padEnd(2, '0'));
  return match[1] ? -cents : cents;
}

export function fromCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function formatPen(cents) {
  return `S/ ${fromCents(cents)}`;
}

export function multiply(cents, quantity) {
  return cents * quantity;
}

export function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
