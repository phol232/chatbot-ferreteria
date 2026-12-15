import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createCreateOrderTool({ createOrder }) {
  return defineTool({
    name: 'create_order',
    description: 'Aparta los productos del pedido en curso y pasa al pago. El pedido NO queda registrado hasta que el cliente envíe la captura del pago. Solo debe llamarse después de mostrar el resumen final (productos, total, nombre, celular y dirección) y de que el cliente lo confirme explícitamente. Devuelve el total, cómo pagar y cuándo será atendido.',
    input: z.object({
      confirmed_by_customer: z.boolean().describe('true solo si el cliente confirmó explícitamente el resumen final en su último mensaje.')
    }),
    async execute({ confirmed_by_customer: confirmedByCustomer }, context) {
      const result = await createOrder.execute({
        customerId: context.customer.id,
        conversationId: context.conversation.id,
        draftId: context.state.draftId,
        contact: context.state.contact,
        draft: context.state.draft,
        confirmedByCustomer
      });
      context.state = context.state.withOrderPlaced(result.order.code);
      context.placedOrder = result;
      return { order: result.summary, payment: result.payment, attention: result.attention };
    }
  });
}
