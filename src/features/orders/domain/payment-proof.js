import { createHash } from 'node:crypto';
import { DomainError } from '../../../shared/domain/errors.js';

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const SIGNATURES = [
  { mimeType: 'image/jpeg', matches: (bytes) => bytes.subarray(0, 3).toString('hex') === 'ffd8ff' },
  { mimeType: 'image/png', matches: (bytes) => bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' },
  { mimeType: 'image/webp', matches: (bytes) => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP' }
];

export function createPaymentProof(base64) {
  const clean = String(base64 ?? '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
    throw new DomainError('INVALID_PROOF', 'La captura no es una foto válida');
  }
  const bytes = Buffer.from(clean, 'base64');
  if (bytes.length > MAX_PROOF_BYTES) {
    throw new DomainError('PROOF_TOO_LARGE', 'La captura supera el máximo de 5 MB');
  }
  const signature = SIGNATURES.find((candidate) => candidate.matches(bytes));
  if (!signature) {
    throw new DomainError('INVALID_PROOF', 'La captura debe ser una foto en formato JPG, PNG o WEBP; no se aceptan PDF ni otros archivos');
  }
  return Object.freeze({ mimeType: signature.mimeType, base64: clean, sha256: createHash('sha256').update(bytes).digest('hex') });
}
