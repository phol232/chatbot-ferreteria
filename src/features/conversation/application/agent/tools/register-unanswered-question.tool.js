import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export const REGISTER_UNANSWERED_QUESTION = 'register_unanswered_question';

export function createRegisterUnansweredQuestionTool({ registerUnansweredQuestion }) {
  return defineTool({
    name: REGISTER_UNANSWERED_QUESTION,
    description: 'Registra una consulta del cliente que no se pudo responder con la base de conocimiento, para que un asesor la revise y le responda. Llámala siempre que uses la frase de que no cuentas con la información.',
    input: z.object({
      question: z.string().min(3).max(500).describe('La consulta del cliente, autocontenida.')
    }),
    async execute({ question }, context) {
      const pending = await registerUnansweredQuestion.execute({ conversationId: context.conversation.id, question });
      return { registered: true, pendingQuestionId: pending.id };
    }
  });
}
