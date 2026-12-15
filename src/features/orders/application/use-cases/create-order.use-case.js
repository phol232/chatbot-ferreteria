import { DomainError } from '../../../../shared/domain/errors.js';
import { formatPen } from '../../../../shared/domain/money.js';
import { describeOpening } from '../../../../shared/application/local-datetime.js';
import { missingContactFields } from '../../../customers/domain/customer.js';

export class CreateOrder {
  constructor({ orderRepository, businessCalendar, clock, logger, paymentInstructions }) {
    this.orderRepository = orderRepository;
    this.businessCalendar = businessCalendar;
    this.clock = clock;
    this.logger = logger;
    this.paymentInstructions = paymentInstructions;
  }

  async execute({ customerId, conversationId, draftId, contact, draft, confirmedByCustomer }) {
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
    const order = await this.orderRepository.create({
      customerId,
      conversationId,
      draftId,
      contact,
      items: draft.toOrderItems(),
      expectedTotalCents: draft.totalCents
    });
    const { isOpen, nextOpening } = await this.businessCalendar.status(this.clock.businessLocal().dateTime);
    const opening = isOpen ? '' : describeOpening(nextOpening);
    this.logger.info({ orderCode: order.code, customerId, totalCents: order.totalCents }, 'productos apartados, a la espera del pago');
    return {
      order,
      summary: {
        total: formatPen(order.totalCents),
        items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, unit: item.unit, subtotal: formatPen(item.subtotalCents) }))
      },
      payment: { status: 'en proceso: el pedido se registra al recibir la foto de la captura de pago', instructions: this.paymentInstructions },
      attention: isOpen
        ? { isOpen: true, message: 'La tienda está abierta; al recibir tu captura prepararemos tu pedido hoy.' }
        : { isOpen: false, nextOpening, message: `La tienda está cerrada; tu pedido se preparará ${opening}${opening.endsWith('.') ? '' : '.'}` }
    };
  }
}
