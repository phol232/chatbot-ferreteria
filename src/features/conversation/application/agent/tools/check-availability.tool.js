import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createCheckAvailabilityTool({ checkAvailability }) {
  return defineTool({
    name: 'check_product_availability',
    description: 'Identifica en el catálogo los productos que menciona el cliente y devuelve precio y stock en tiempo real desde la base de datos. Úsala siempre que el cliente pregunte por precio, stock o disponibilidad, o quiera pedir productos. status: available, insufficient_stock, out_of_stock o not_in_catalog.',
    input: z.object({
      items: z.array(z.object({
        query: z.string().min(2).max(150).describe('Nombre estándar del producto en español. Traduce los nombres coloquiales: "wincha" es cinta métrica, "varilla de media" es fierro corrugado de 1/2", "foco ahorrador" es foco LED. No cambies un producto por otro distinto.'),
        quantity: z.number().int().min(1).max(500).describe('Cantidad pedida. Usa 1 si el cliente solo pregunta por precio o disponibilidad.')
      })).min(1).max(20)
    }),
    async execute({ items }) {
      return { items: await checkAvailability.execute(items) };
    }
  });
}
