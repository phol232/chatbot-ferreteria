import { createPaymentProof } from '../../domain/payment-proof.js';

export class SubmitPaymentProof {
  constructor({ orderRepository, logger }) {
    this.orderRepository = orderRepository;
    this.logger = logger;
  }

  async execute({ customerId, imageBase64, orderCode = null }) {
    const proof = createPaymentProof(imageBase64);
    const awaiting = (await this.orderRepository.listByCustomer(customerId, 10))
      .find((order) => order.status === 'pending_payment' && (orderCode === null || order.code === orderCode));
    const submitted = await this.orderRepository.submitPaymentProof({ customerId, orderCode: awaiting?.code ?? orderCode, proof });
    this.logger.info({ orderCode: submitted.code, customerId }, 'captura de pago recibida, pedido registrado');
    return await this.orderRepository.findByCode(submitted.code);
  }
}
