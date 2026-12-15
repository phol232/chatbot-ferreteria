import { createHash } from 'node:crypto';
import { productKnowledgeText } from '../../catalog/domain/product.js';

export const KNOWLEDGE_TYPES = Object.freeze({ FAQ: 'faq', PRODUCT: 'product' });

export function knowledgePointId(type, sourceId) {
  const hex = createHash('sha256').update(`ferreteria-knowledge:${type}:${sourceId}`).digest('hex');
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function faqDocument(faq) {
  return {
    id: knowledgePointId(KNOWLEDGE_TYPES.FAQ, faq.id),
    text: `Pregunta: ${faq.question}\nRespuesta: ${faq.answer}`,
    payload: { type: KNOWLEDGE_TYPES.FAQ, sourceId: faq.id, contentHash: faq.contentHash, category: faq.category, question: faq.question, answer: faq.answer }
  };
}

export function productDocument(product) {
  return {
    id: knowledgePointId(KNOWLEDGE_TYPES.PRODUCT, product.id),
    text: productKnowledgeText(product),
    payload: { type: KNOWLEDGE_TYPES.PRODUCT, sourceId: product.id, contentHash: product.contentHash, sku: product.sku, name: product.name, description: product.description, unit: product.unit }
  };
}
