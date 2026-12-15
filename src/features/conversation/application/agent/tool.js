import { z } from '../../../../shared/application/validation.js';

const KEPT_KEYWORDS = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'description', 'anyOf', 'minimum', 'maximum', 'minItems', 'maxItems', 'pattern']);

function strict(node) {
  if (Array.isArray(node)) return node.map(strict);
  if (node === null || typeof node !== 'object') return node;
  const result = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'properties') {
      result.properties = Object.fromEntries(Object.entries(value).map(([name, schema]) => [name, strict(schema)]));
    } else if (KEPT_KEYWORDS.has(key)) {
      result[key] = strict(value);
    }
  }
  if (node.type === 'object' && result.required === undefined) result.required = [];
  if (node.exclusiveMinimum !== undefined && result.minimum === undefined) {
    result.minimum = node.type === 'integer' ? node.exclusiveMinimum + 1 : node.exclusiveMinimum;
  }
  if (result.maximum !== undefined && result.maximum >= Number.MAX_SAFE_INTEGER) delete result.maximum;
  return result;
}

export function toStrictJsonSchema(schema) {
  return strict(z.toJSONSchema(schema));
}

export function defineTool({ name, description, input, execute }) {
  return Object.freeze({
    name,
    description,
    input,
    parameters: toStrictJsonSchema(input),
    execute
  });
}
