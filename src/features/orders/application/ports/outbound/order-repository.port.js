import { definePort } from '../../../../../shared/application/ports/define-port.js';

export const OrderRepositoryPort = definePort('OrderRepositoryPort', ['create', 'findByCode', 'listByCustomer', 'cancel', 'markDelivered', 'expireUnpaid', 'submitPaymentProof', 'latestPaymentProof', 'reviewPayment']);
