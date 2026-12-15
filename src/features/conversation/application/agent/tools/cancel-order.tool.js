import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createCancelOrderTool({ cancelOrder }) {
  return defineTool({
    name: 'cancel_order',
    description: 'Cancela un pedido YA registrado de este cliente que todavía está pendiente de pago. Úsala solo después de que el cliente confirme qué código quiere cancelar. Si el pedido ya tiene pago enviado o confirmado, devuelve un error.',
    input: z.object({
      order_code: z.string().max(20).describe('Código del pedido, por ejemplo PED-261214-1A2B.')
    }),
    async execute({ order_code: code }, context) {
      return cancelOrder.execute({ code, customerId: context.customer.id });
    }
  });
}
