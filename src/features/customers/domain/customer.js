import { ValidationError } from '../../../shared/domain/errors.js';

export const PERU_MOBILE = /^9\d{8}$/;
export const CONTACT_FIELDS = Object.freeze(['fullName', 'phone', 'address']);

export function normalizePhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('51')) return digits.slice(2);
  return digits;
}

function clean(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text === '' ? null : text;
}

const validators = {
  fullName: (value) => (value.length >= 3 && value.length <= 150 && /\p{L}{2,}/u.test(value) ? null : 'Ingresa tu nombre completo'),
  phone: (value) => (PERU_MOBILE.test(value) ? null : 'El celular debe tener 9 dígitos y empezar con 9'),
  address: (value) => (value.length >= 5 && value.length <= 255 ? null : 'Ingresa una dirección de entrega válida')
};

export function normalizeContact(partial = {}) {
  const contact = {
    fullName: clean(partial.fullName),
    phone: partial.phone == null || clean(partial.phone) === null ? null : normalizePhone(partial.phone),
    address: clean(partial.address)
  };
  const errors = {};
  for (const field of CONTACT_FIELDS) {
    if (contact[field] !== null) {
      const error = validators[field](contact[field]);
      if (error) errors[field] = error;
    }
  }
  if (Object.keys(errors).length > 0) {
    throw new ValidationError('Los datos de contacto no son válidos', errors);
  }
  return Object.freeze(contact);
}

export function emptyContact() {
  return Object.freeze({ fullName: null, phone: null, address: null });
}

export function mergeContact(current, partial) {
  const incoming = normalizeContact(partial);
  const base = current ?? emptyContact();
  return Object.freeze(Object.fromEntries(CONTACT_FIELDS.map((field) => [field, incoming[field] ?? base[field] ?? null])));
}

export function missingContactFields(contact) {
  return CONTACT_FIELDS.filter((field) => !contact?.[field]);
}

export function createCustomer({ id, channel, externalId, fullName = null, phone = null, address = null }) {
  return Object.freeze({
    id: Number(id),
    channel,
    externalId,
    contact: Object.freeze({ fullName, phone, address })
  });
}
