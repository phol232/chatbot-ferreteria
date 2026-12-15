import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createGetMyOrdersTool({ listCustomerOrders }) {
  return defineTool({
    name: 'get_my_orders',
    description: 'Devuelve los últimos pedidos registrados de este cliente (código, estado, total, fecha y productos). Úsala cuando pregunte por su pedido, su código, cómo va o qué pidió antes.',
    input: z.object({}),
    async execute(_args, context) {
      return { orders: await listCustomerOrders.execute({ customerId: context.customer.id }) };
    }
  });
}
