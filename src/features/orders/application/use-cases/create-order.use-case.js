import { DomainError } from '../../../../shared/domain/errors.js';
import { formatPen } from '../../../../shared/domain/money.js';
import { describeOpening } from '../../../../shared/application/local-datetime.js';
import { missingContactFields } from '../../../customers/domain/customer.js';

export class CreateOrder {
  constructor({ orderRepository, businessCalendar, clock, logger }) {
    this.orderRepository = orderRepository;
    this.businessCalendar = businessCalendar;
    this.clock = clock;
    this.logger = logger;
  }

  async execute({ customerId, contact, draft, confirmedByCustomer }) {
    if (confirmedByCustomer !== true) {
      throw new DomainError('CONFIRMATION_REQUIRED', 'El cliente debe confirmar explícitamente el resumen final antes de registrar el pedido');
    }
    if (draft.isEmpty) {
      throw new DomainError('EMPTY_ORDER', 'El pedido no tiene productos');
    }
    const missing = missingContactFields(contact);
    if (missing.length > 0) {
      throw new DomainError('MISSING_CUSTOMER_DETAILS', 'Faltan datos de contacto del cliente', { missing });
    }
    const order = await this.orderRepository.create({ customerId, contact, items: draft.toOrderItems() });
    const { isOpen, nextOpening } = await this.businessCalendar.status(this.clock.businessLocal().dateTime);
    this.logger.info({ orderCode: order.code, customerId, totalCents: order.totalCents }, 'pedido registrado');
    return {
      order,
      summary: {
        code: order.code,
        total: formatPen(order.totalCents),
        items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, unit: item.unit, subtotal: formatPen(item.subtotalCents) }))
      },
      attention: isOpen
        ? { isOpen: true, message: 'La tienda está abierta; el pedido se atenderá hoy.' }
        : { isOpen: false, nextOpening, message: `La tienda está cerrada; el pedido se atenderá ${describeOpening(nextOpening)}.` }
    };
  }
}
