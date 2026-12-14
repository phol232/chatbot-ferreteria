import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';
import { summarizeDraft } from '../../../../orders/application/use-cases/prepare-order.use-case.js';

export function createSetOrderItemsTool({ prepareOrder }) {
  return defineTool({
    name: 'set_order_items',
    description: 'Define la lista COMPLETA de productos del pedido en curso (reemplaza la anterior, así que incluye siempre los que ya estaban y el cliente no ha cancelado). Verifica el stock y devuelve el resumen con subtotales y total calculados por el sistema. Úsala cuando el cliente ya decidió qué productos y cantidades quiere, y cada vez que cambie algo del pedido.',
    input: z.object({
      items: z.array(z.object({
        product_id: z.number().int().min(1).describe('El productId devuelto por check_product_availability.'),
        quantity: z.number().int().min(1).max(500)
      })).min(1).max(20)
    }),
    async execute({ items }, context) {
      const draft = await prepareOrder.execute({
        draft: context.state.draft,
        items: items.map((item) => ({ productId: item.product_id, quantity: item.quantity }))
      });
      context.state = context.state.withDraft(draft);
      return { order: summarizeDraft(draft), missingCustomerFields: context.state.missingContactFields() };
    }
  });
}
