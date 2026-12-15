import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createListCatalogTool({ listCatalog }) {
  return defineTool({
    name: 'list_catalog',
    description: 'Devuelve TODOS los productos que vende la ferretería, con precio y si hay stock. Úsala cuando el cliente pida ver los productos, el catálogo o la lista de precios, pregunte qué venden o qué tienen para una tarea (por ejemplo, para pintar).',
    input: z.object({}),
    async execute() {
      return { products: await listCatalog.execute() };
    }
  });
}
