import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';
import { OrderDraft } from '../../../../orders/domain/order.js';

export function createClearOrderTool() {
  return defineTool({
    name: 'clear_order',
    description: 'Vacía el pedido en curso (todavía no registrado). Úsala cuando el cliente ya no quiera nada de lo que estaba armando o quiera empezar de cero. No cancela pedidos ya registrados.',
    input: z.object({}),
    async execute(_args, context) {
      const hadItems = !context.state.draft.isEmpty;
      context.state = context.state.withDraft(OrderDraft.empty());
      return { cleared: hadItems };
    }
  });
}
