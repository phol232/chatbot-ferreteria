import { NotFoundError } from '../../../../shared/domain/errors.js';
import { returnResolvedNotifications } from '../return-notifications.js';

export class RequestReturn {
  constructor({ returnRepository, logger, windowDays }) {
    this.returnRepository = returnRepository;
    this.logger = logger;
    this.windowDays = windowDays;
  }

  async execute({ customerId, orderCode, items = [], reason }) {
    const request = await this.returnRepository.request({ customerId, orderCode, items, reason, windowDays: this.windowDays });
    this.logger.info({ returnCode: request.code, orderCode, customerId }, 'devolución solicitada');
    return request;
  }
}

export class ListReturns {
  constructor({ returnRepository }) {
    this.returnRepository = returnRepository;
  }

  async execute({ status = null, limit = 50 } = {}) {
    return this.returnRepository.list({ status, limit });
  }
}

export class ResolveReturn {
  constructor({ returnRepository, logger }) {
    this.returnRepository = returnRepository;
    this.logger = logger;
  }

  async execute({ code, approved, note = null, restock = false }) {
    const request = await this.returnRepository.findByCode(code);
    if (!request) throw new NotFoundError('la devolución');
    const result = await this.returnRepository.resolve({ code, approved, note, restock, notifications: returnResolvedNotifications(request, { approved, note }) });
    this.logger.info({ returnCode: code, approved, restock }, 'devolución resuelta');
    return result;
  }
}
