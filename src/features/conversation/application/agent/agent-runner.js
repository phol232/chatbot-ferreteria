import { AppError } from '../../../../shared/domain/errors.js';

function toolError(error) {
  if (error instanceof AppError && error.expose) {
    return { ok: false, error: { code: error.code, message: error.message, details: error.details ?? null } };
  }
  return { ok: false, error: { code: 'TOOL_FAILED', message: 'La herramienta falló de forma inesperada. Discúlpate brevemente y ofrece intentarlo de nuevo.' } };
}

function parseArguments(raw) {
  try {
    return { ok: true, value: typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw ?? {}) };
  } catch {
    return { ok: false };
  }
}

export class AgentRunner {
  constructor({ llmClient, tools, maxIterations = 5, logger }) {
    this.llmClient = llmClient;
    this.tools = new Map(tools.map((tool) => [tool.name, tool]));
    this.definitions = tools.map(({ name, description, parameters }) => ({ name, description, parameters }));
    this.maxIterations = maxIterations;
    this.logger = logger;
  }

  async run({ instructions, history, userMessage, context }) {
    const input = [...history, { type: 'message', role: 'user', content: userMessage }];
    const toolEvents = [];
    const usage = { inputTokens: 0, outputTokens: 0 };
    const timings = { modelMs: 0, toolsMs: 0, modelCalls: 0, tools: [] };

    for (let iteration = 0; iteration <= this.maxIterations; iteration += 1) {
      const lastChance = iteration === this.maxIterations;
      const modelStarted = performance.now();
      const response = await this.llmClient.respond({
        instructions: typeof instructions === 'function' ? instructions(context) : instructions,
        input,
        tools: this.definitions,
        toolChoice: lastChance ? 'none' : 'auto'
      });
      timings.modelMs += Math.round(performance.now() - modelStarted);
      timings.modelCalls += 1;
      usage.inputTokens += response.usage?.inputTokens ?? 0;
      usage.outputTokens += response.usage?.outputTokens ?? 0;
      input.push(...response.items);

      if (response.toolCalls.length === 0 || lastChance) {
        return { text: (response.text ?? '').trim(), toolEvents, usage, timings, iterations: iteration + 1 };
      }

      for (const call of response.toolCalls) {
        const toolStarted = performance.now();
        const result = await this.#execute(call, context);
        const toolMs = Math.round(performance.now() - toolStarted);
        timings.toolsMs += toolMs;
        timings.tools.push({ name: call.name, ms: toolMs });
        toolEvents.push({ name: call.name, arguments: result.arguments, result: result.output, ok: result.output.ok !== false });
        input.push({ type: 'tool_result', callId: call.callId, output: JSON.stringify(result.output) });
      }
    }
    throw new Error('El ciclo del agente terminó sin una respuesta');
  }

  async #execute(call, context) {
    const tool = this.tools.get(call.name);
    if (!tool) {
      return { arguments: call.arguments, output: { ok: false, error: { code: 'UNKNOWN_TOOL', message: `La herramienta ${call.name} no existe` } } };
    }
    const parsed = parseArguments(call.arguments);
    if (!parsed.ok) {
      return { arguments: call.arguments, output: { ok: false, error: { code: 'INVALID_JSON', message: 'Los argumentos deben ser un JSON válido' } } };
    }
    const validation = tool.input.safeParse(parsed.value);
    if (!validation.success) {
      return {
        arguments: parsed.value,
        output: { ok: false, error: { code: 'INVALID_ARGUMENTS', message: 'Los argumentos no son válidos', details: validation.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })) } }
      };
    }
    try {
      const output = await tool.execute(validation.data, context);
      return { arguments: validation.data, output: { ok: true, ...output } };
    } catch (error) {
      this.logger.warn({ err: error, tool: call.name }, 'falló la ejecución de la herramienta');
      return { arguments: validation.data, output: toolError(error) };
    }
  }
}
