import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createCreateOrderTool({ createOrder }) {
  return defineTool({
    name: 'create_order',
    description: 'Registra el pedido en curso con los datos de contacto guardados. Solo debe llamarse después de mostrar el resumen final (productos, total, nombre, celular y dirección) y de que el cliente lo confirme explícitamente. Devuelve el código del pedido y cuándo será atendido.',
    input: z.object({
      confirmed_by_customer: z.boolean().describe('true solo si el cliente confirmó explícitamente el resumen final en su último mensaje.')
    }),
    async execute({ confirmed_by_customer: confirmedByCustomer }, context) {
      const result = await createOrder.execute({
        customerId: context.customer.id,
        contact: context.state.contact,
        draft: context.state.draft,
        confirmedByCustomer
      });
      context.state = context.state.withOrderPlaced(result.order.code);
      return { order: result.summary, attention: result.attention };
    }
  });
}
