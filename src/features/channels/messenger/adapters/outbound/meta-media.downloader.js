import { ExternalServiceError } from '../../../../../shared/domain/errors.js';

const ALLOWED_HOSTS = ['fbcdn.net', 'fbsbx.com', 'facebook.com'];

function isAllowed(url) {
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && ALLOWED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

export class MetaMediaDownloader {
  constructor({ maxBytes, fetchImpl = fetch }) {
    this.maxBytes = maxBytes;
    this.fetch = fetchImpl;
  }

  async downloadBase64(url) {
    if (!isAllowed(url)) throw new ExternalServiceError('meta-media', 'La dirección del adjunto no es de Meta');
    const response = await this.fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new ExternalServiceError('meta-media', `La descarga del adjunto respondió ${response.status}`);
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      chunks.push(chunk);
      if (size > this.maxBytes) break;
    }
    return Buffer.concat(chunks).toString('base64');
  }
}
