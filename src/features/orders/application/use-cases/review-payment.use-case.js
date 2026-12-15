import { NotFoundError } from '../../../../shared/domain/errors.js';
import { paymentReviewNotifications } from '../order-notifications.js';

export class ReviewPayment {
  constructor({ orderRepository, logger }) {
    this.orderRepository = orderRepository;
    this.logger = logger;
  }

  async execute({ code, approved, reason = null }) {
    const order = await this.orderRepository.findByCode(code);
    if (!order) throw new NotFoundError('el pedido');
    const result = await this.orderRepository.reviewPayment({ code, approved, reason, notifications: paymentReviewNotifications(order, { approved, reason }) });
    this.logger.info({ orderCode: code, approved }, 'pago revisado');
    return result;
  }
}
