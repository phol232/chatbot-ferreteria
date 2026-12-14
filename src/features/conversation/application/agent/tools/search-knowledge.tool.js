import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createSearchKnowledgeTool({ searchKnowledge }) {
  return defineTool({
    name: 'search_knowledge',
    description: 'Busca en la base de conocimiento de la ferretería (preguntas frecuentes sobre productos, servicios, entrega, pagos, pedidos y horarios, y descripciones de los productos del catálogo). Úsala antes de responder cualquier pregunta sobre la ferretería. No devuelve precios ni stock.',
    input: z.object({
      query: z.string().min(2).max(300).describe('La consulta del cliente reformulada como pregunta completa y autocontenida, en español.')
    }),
    async execute({ query }) {
      return searchKnowledge.execute({ query });
    }
  });
}
