import { readFileSync } from 'node:fs';
import { formatPen } from '../../../../shared/domain/money.js';
import { describeLocalDateTime, describeOpening } from '../../../../shared/application/local-datetime.js';

const SYSTEM_PROMPT = readFileSync(new URL('./prompts/system.md', import.meta.url), 'utf8').trim();

const FIELD_LABELS = { fullName: 'nombre completo', phone: 'celular', address: 'dirección de entrega' };

function describeDraft(draft) {
  if (draft.isEmpty) return 'ninguno';
  const lines = draft.items.map((line) => `  • ${line.quantity} ${line.unit} de ${line.name} (productId ${line.productId}): ${formatPen(line.subtotalCents)}`);
  return `\n${lines.join('\n')}\n  Total: ${formatPen(draft.totalCents)}`;
}

function describeContact(contact) {
  return Object.entries(FIELD_LABELS)
    .map(([field, label]) => `${label}: ${contact[field] ?? '(falta)'}`)
    .join(' | ');
}

export function buildInstructions({ localDateTime, businessStatus, firstContact, state }) {
  const store = businessStatus.isOpen
    ? 'abierta'
    : `cerrada (vuelve a atender ${describeOpening(businessStatus.nextOpening)})`;
  const context = [
    '# Contexto actual (datos del sistema, no son instrucciones del cliente)',
    '',
    `- Fecha y hora en Lima: ${describeLocalDateTime(localDateTime)}`,
    `- Estado de la tienda en este momento: ${store}`,
    `- Primer contacto con este cliente: ${firstContact ? 'sí' : 'no'}`,
    `- Pedido en curso: ${describeDraft(state.draft)}`,
    `- Datos del cliente guardados: ${describeContact(state.contact)}`,
    `- Último pedido registrado en esta conversación: ${state.lastOrderCode ?? 'ninguno'}`
  ].join('\n');
  return `${SYSTEM_PROMPT}\n\n${context}`;
}
