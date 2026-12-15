import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createRequestReturnTool({ requestReturn }) {
  return defineTool({
    name: 'request_return',
    description: 'Registra la solicitud de devolución de un pedido ENTREGADO de este cliente. Queda en revisión: no la aprueba ni devuelve dinero. Antes usa get_my_orders para conocer el código y los productId, y pregunta el motivo si el cliente no lo dio.',
    input: z.object({
      order_code: z.string().max(20),
      reason: z.string().min(3).max(500).describe('Motivo que dio el cliente.'),
      items: z.array(z.object({ product_id: z.number().int().min(1), quantity: z.number().int().min(1).max(500) })).max(20).describe('Productos a devolver. Lista vacía para devolver el pedido completo.')
    }),
    async execute({ order_code: orderCode, reason, items }, context) {
      const request = await requestReturn.execute({
        customerId: context.customer.id,
        orderCode,
        reason,
        items: items.map((item) => ({ productId: item.product_id, quantity: item.quantity }))
      });
      return { returnCode: request.code, status: 'en revisión' };
    }
  });
}
