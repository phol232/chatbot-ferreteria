import { createMysqlPool } from '../../src/shared/adapters/outbound/mysql/pool.js';
import { MysqlRoutines } from '../../src/shared/adapters/outbound/mysql/call-procedure.js';
import { MysqlProductRepository } from '../../src/features/catalog/adapters/outbound/mysql/mysql-product.repository.js';
import { MysqlOrderRepository } from '../../src/features/orders/adapters/outbound/mysql/mysql-order.repository.js';
import { MysqlCustomerRepository } from '../../src/features/customers/adapters/outbound/mysql/mysql-customer.repository.js';
import { MysqlConversationRepository } from '../../src/features/conversation/adapters/outbound/mysql/mysql-conversation.repository.js';
import { MysqlMessageRepository } from '../../src/features/conversation/adapters/outbound/mysql/mysql-message.repository.js';
import { MysqlFaqRepository } from '../../src/features/knowledge/adapters/outbound/mysql/mysql-faq.repository.js';
import { MysqlPendingQuestionRepository } from '../../src/features/knowledge/adapters/outbound/mysql/mysql-pending-question.repository.js';
import { MysqlInboundEventRepository } from '../../src/features/channels/messenger/adapters/outbound/mysql/mysql-inbound-event.repository.js';
import { MysqlReturnRepository } from '../../src/features/returns/adapters/outbound/mysql/mysql-return.repository.js';
import { MysqlNotificationRepository } from '../../src/features/notifications/adapters/outbound/mysql/mysql-notification.repository.js';
import { MysqlBusinessCalendar } from '../../src/shared/adapters/outbound/mysql/mysql-business-calendar.js';
import { resetDatabase } from './mysql.js';

export async function createMysqlWorld({ reset = true, poolSize } = {}) {
  const config = reset ? await resetDatabase() : (await import('./mysql.js')).testConfig().mysql;
  const settings = { ...config, poolSize: poolSize ?? config.poolSize };
  const pool = createMysqlPool(settings);
  const lockPool = createMysqlPool(settings);
  const routines = new MysqlRoutines(pool);
  const products = new MysqlProductRepository(routines);
  return {
    pool,
    routines,
    products,
    orders: new MysqlOrderRepository(routines, { productRepository: products }),
    customers: new MysqlCustomerRepository(routines),
    conversations: new MysqlConversationRepository(routines, { lockPool }),
    messages: new MysqlMessageRepository(routines),
    inboundEvents: new MysqlInboundEventRepository(routines),
    returns: new MysqlReturnRepository(routines),
    notifications: new MysqlNotificationRepository(routines),
    pendingQuestions: new MysqlPendingQuestionRepository(routines),
    faqs: new MysqlFaqRepository(routines),
    calendar: new MysqlBusinessCalendar(routines),
    async close() {
      await Promise.all([pool.end(), lockPool.end()]);
    }
  };
}
