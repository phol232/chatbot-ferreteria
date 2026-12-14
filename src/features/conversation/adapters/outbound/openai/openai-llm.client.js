import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import { ExternalServiceError } from '../../../../../shared/domain/errors.js';

function toInput(items) {
  const input = [];
  for (const item of items) {
    switch (item.type) {
      case 'message':
        input.push({ role: item.role, content: item.content });
        break;
      case 'tool_call':
        input.push({ type: 'function_call', call_id: item.callId, name: item.name, arguments: item.arguments });
        break;
      case 'tool_result':
        input.push({ type: 'function_call_output', call_id: item.callId, output: item.output });
        break;
      case 'openai':
        input.push(...toResponseInputItems([item.item]));
        break;
      default:
        throw new TypeError(`Elemento de conversación no soportado: ${item.type}`);
    }
  }
  return input;
}

export class OpenAILlmClient {
  constructor({ client, model, maxOutputTokens = 4000 }) {
    this.client = client;
    this.model = model;
    this.maxOutputTokens = maxOutputTokens;
  }

  async respond({ instructions, input, tools, toolChoice = 'auto' }) {
    let response;
    try {
      response = await this.client.responses.create({
        model: this.model,
        instructions,
        input: toInput(input),
        tools: tools.map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters, strict: true })),
        tool_choice: toolChoice,
        parallel_tool_calls: true,
        max_output_tokens: this.maxOutputTokens,
        store: false,
        include: ['reasoning.encrypted_content']
      });
    } catch (error) {
      throw new ExternalServiceError('openai', `Falló la solicitud al modelo: ${error.status ?? ''} ${error.code ?? error.name}`.trim(), { cause: error });
    }
    const toolCalls = response.output
      .filter((item) => item.type === 'function_call')
      .map((item) => ({ callId: item.call_id, name: item.name, arguments: item.arguments }));
    return {
      text: response.output_text ?? '',
      toolCalls,
      items: response.output.map((item) => ({ type: 'openai', item })),
      usage: { inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 }
    };
  }
}
