import { NotFoundError } from '../../../../shared/domain/errors.js';

export class CancelOrder {
  constructor({ orderRepository, logger }) {
    this.orderRepository = orderRepository;
    this.logger = logger;
  }

  async execute({ code, customerId = null }) {
    const result = await this.orderRepository.cancel({ code, customerId });
    this.logger.info({ orderCode: code, byCustomer: customerId !== null }, 'pedido cancelado');
    return result;
  }
}

export class DeliverOrder {
  constructor({ orderRepository }) {
    this.orderRepository = orderRepository;
  }

  async execute({ code }) {
    return this.orderRepository.markDelivered(code);
  }
}

export class GetPaymentProof {
  constructor({ orderRepository }) {
    this.orderRepository = orderRepository;
  }

  async execute({ code }) {
    const proof = await this.orderRepository.latestPaymentProof(code);
    if (!proof) throw new NotFoundError('la captura de pago');
    return proof;
  }
}

export class ExpireUnpaidOrders {
  constructor({ orderRepository, logger, expiryHours }) {
    this.orderRepository = orderRepository;
    this.logger = logger;
    this.expiryHours = expiryHours;
  }

  async execute() {
    const expired = await this.orderRepository.expireUnpaid(this.expiryHours);
    if (expired > 0) this.logger.info({ expired }, 'pedidos sin pago cancelados y stock repuesto');
    return expired;
  }
}
